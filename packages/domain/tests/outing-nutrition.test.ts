import {
  DbError,
  type MyProductRecord,
  type NutritionSettingsRecord,
  type OutingNutritionRecord,
  type OutingNutritionRepository,
} from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  addOutingPoint,
  createOuting,
  disableOutingNutrition,
  EntitlementError,
  getMyOuting,
  getOutingNutrition,
  saveOutingNutrition,
  searchOutingNutritionCatalogue,
  type OutingContext,
  type OutingNutritionContext,
} from '../src/index.js';
import {
  createFakeEntitlementRepositories,
  entitlementBaseState,
  grantEntitlement,
} from './fixtures/entitlement-repositories.js';
import { fakeOutings, gpx, OUTING_TEST_NOW } from './fixtures/outing-repositories.js';
import {
  createFakeParticipationRepositories,
  participationBaseState,
  RUNNER_A,
  RUNNER_B,
  seedParticipation,
} from './fixtures/participation-repositories.js';

/**
 * Nutrition d'une sortie — 00_PRODUCT_SPEC §19.3 ; NUTRITION_ENGINE §5, §8,
 * §70, N33, N35 ; migration 0121 ; décisions du 2026-12-03.
 *
 * La trace de test : 10 km plein nord, 5 km de montée puis 5 km de descente,
 * deux heures visées.
 */

const NOW = OUTING_TEST_NOW;

const GEL: MyProductRecord = {
  id: 'cccccccc-0000-4000-8000-000000000001',
  catalogueProductId: null,
  brand: null,
  name: 'Gel 25',
  category: 'gel',
  servingLabel: null,
  carbsG: 25,
  sodiumMg: 50,
  caffeineMg: 0,
  hydrationMl: 0,
  imageUrl: null,
};

const DRINK: MyProductRecord = {
  id: 'cccccccc-0000-4000-8000-000000000002',
  catalogueProductId: null,
  brand: null,
  name: 'Boisson 30',
  category: 'drink',
  servingLabel: null,
  carbsG: 30,
  sodiumMg: 300,
  caffeineMg: 0,
  hydrationMl: 500,
  imageUrl: null,
};

const GOALS = {
  carbsGPerHour: 60,
  hydrationMlPerHour: 500,
  sodiumMgPerHour: 500,
  caffeineTotalMg: null,
  waterSharePercent: 50,
  productIds: [GEL.id, DRINK.id],
  containers: { flaskCount: 2, flaskCapacityMl: 500, bladderMl: null },
};

/** La stratégie de la course liée, telle que `findLatest` la rend. */
function raceStrategy(): NutritionSettingsRecord {
  return {
    id: 'dddddddd-0000-4000-8000-000000000001',
    racePlanId: 'dddddddd-0000-4000-8000-000000000002',
    onActivePlan: true,
    carbsGPerHour: 80,
    hydrationMlPerHour: 600,
    sodiumMgPerHour: 700,
    caffeineTotalMg: 200,
    waterSharePercent: 100,
    density: 'auto',
    aidBuffer: true,
    placementMode: 'smart',
    intervalMinutes: null,
    confirmedAt: NOW.toISOString(),
    enabled: true,
    selectedProductIds: [GEL.id],
    flaskCount: 1,
    flaskCapacityMl: 600,
    bladderMl: 1500,
    noRefillWaypointIds: [],
    reservePercent: 10,
    supplyChoices: {},
    aidDrinkWaypointIds: [],
    caffeineSpread: 'auto',
  };
}

let idSequence = 0;
function newId(): string {
  idSequence += 1;
  return `abababab-0000-4000-8000-${String(900 + idSequence).padStart(12, '0')}`;
}

/** Le stockage de 0121 : une stratégie par sortie, sous la RLS du propriétaire. */
function fakeOutingNutrition(
  outings: ReturnType<typeof fakeOutings>,
): OutingNutritionRepository & { readonly stored: Map<string, OutingNutritionRecord> } {
  const stored = new Map<string, OutingNutritionRecord>();
  const visible = async (outingId: string) =>
    (await outings.repository.findById(outingId)) !== null;

  return {
    stored,
    findByOuting: async (outingId) =>
      (await visible(outingId)) ? (stored.get(outingId) ?? null) : null,
    save: async (outingId, settings) => {
      if (!(await visible(outingId))) {
        throw new DbError({ code: 'permission_denied', operation: 'save', message: 'x' });
      }
      stored.set(outingId, {
        id: stored.get(outingId)?.id ?? newId(),
        outingId,
        carbsGPerHour: settings.carbsGPerHour,
        hydrationMlPerHour: settings.hydrationMlPerHour,
        sodiumMgPerHour: settings.sodiumMgPerHour,
        caffeineTotalMg: settings.caffeineTotalMg,
        waterSharePercent: settings.waterSharePercent,
        enabled: true,
        selectedProductIds: [...settings.productIds],
        flaskCount: settings.flaskCount,
        flaskCapacityMl: settings.flaskCapacityMl,
        bladderMl: settings.bladderMl,
      });
    },
    disable: async (outingId) => {
      const current = stored.get(outingId);
      if ((await visible(outingId)) && current !== undefined) {
        stored.set(outingId, { ...current, enabled: false });
      }
    },
  };
}

function setup(options: { userId?: string; raceNutrition?: NutritionSettingsRecord } = {}) {
  const userId = options.userId ?? RUNNER_A;
  const participation = participationBaseState();
  const race = seedParticipation(participation, { userId: RUNNER_A, status: 'active' });
  const state = entitlementBaseState(participation);
  const outings = fakeOutings(state, userId);
  const outingNutrition = fakeOutingNutrition(outings);
  const raceNutrition = new Map<string, NutritionSettingsRecord>(
    options.raceNutrition === undefined ? [] : [[race.id, options.raceNutrition]],
  );
  const catalogueSearches: string[] = [];

  const outingContext: OutingContext = {
    repositories: {
      ...createFakeParticipationRepositories(participation, userId),
      ...createFakeEntitlementRepositories(state),
      outings: outings.repository,
    },
    actor: { userId },
    now: () => NOW,
  };
  const context: OutingNutritionContext = {
    repositories: {
      ...createFakeEntitlementRepositories(state),
      outings: outings.repository,
      outingNutrition,
      nutrition: { findLatest: async (id) => raceNutrition.get(id) ?? null },
      myProducts: {
        list: async (owner) => (owner === RUNNER_A ? [GEL, DRINK] : []),
        searchCatalogue: async (query) => {
          catalogueSearches.push(query);
          return [];
        },
        addFromCatalogue: async () => newId(),
        createCustom: async () => newId(),
        setHydration: async () => undefined,
      },
    },
    actor: { userId },
    now: () => NOW,
  };

  return {
    context,
    outingContext,
    state,
    race,
    outings,
    outingNutrition,
    raceNutrition,
    catalogueSearches,
  };
}

/** Une sortie personnelle de deux heures, avec le Pass Saison. */
async function plusOuting() {
  const env = setup();
  grantEntitlement(env.state, { kind: 'plus', userId: RUNNER_A });
  const { outingId } = await createOuting(env.outingContext, {
    outingId: newId(),
    gpx: gpx(),
    name: 'Reco du col',
    plannedDurationMinutes: 120,
    plannedDate: null,
    startTime: null,
    linkedParticipantRaceId: null,
  });
  return { ...env, outingId };
}

async function entitlementCode(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    return error instanceof EntitlementError ? error.code : `autre:${String(error)}`;
  }
}

describe('Nutrition d’une sortie — réglages', () => {
  it('n’est pas activée par défaut, et part de cibles vides', async () => {
    const { context, outingId } = await plusOuting();

    const view = await getOutingNutrition(context, { outingId });

    expect(view.state).toBe('off');
    expect(view.goalsFrom).toBe('none');
    expect(view.goals.carbsGPerHour).toBeNull();
    expect(view.goals.flaskCount).toBe(2);
    expect(view.canEdit).toBe(true);
    expect(view.products.map((product) => product.id)).toEqual([GEL.id, DRINK.id]);
  });

  it('se calcule sur la sortie, en temps écoulé sans heure de départ (N33)', async () => {
    const { context, outingId } = await plusOuting();

    await saveOutingNutrition(context, { outingId, ...GOALS });
    const view = await getOutingNutrition(context, { outingId });

    expect(view.state).toBe('ready');
    expect(view.goalsFrom).toBe('outing');
    expect(view.startAt).toBeNull();
    const result = view.result;
    if (result === null) throw new Error('stratégie non calculée');
    // Deux heures à 60 g/h, 500 ml/h, 500 mg/h.
    expect(result.totals.carbsG).toBeCloseTo(120, 5);
    expect(result.totals.hydrationMl).toBeCloseTo(1000, 5);
    expect(result.milestones.at(-1)).toMatchObject({ kind: 'finish', elapsedSeconds: 7200 });
    expect(
      result.milestones.filter((milestone) => milestone.kind === 'intake').length,
    ).toBeGreaterThan(0);
    expect(result.allocation?.items).toBeDefined();
  });

  it('tout part du départ : ni réserve, ni sac, ni Assistance', async () => {
    const { context, outingId } = await plusOuting();

    await saveOutingNutrition(context, { outingId, ...GOALS });
    const preparation = (await getOutingNutrition(context, { outingId })).preparation;

    expect(preparation?.reservePercent).toBe(0);
    expect(preparation?.products.length).toBeGreaterThan(0);
    for (const product of preparation?.products ?? []) {
      expect(product).toMatchObject({ reserve: 0, bag: 0, assistance: 0, unassigned: 0 });
      expect(product.start).toBe(product.total);
    }
  });

  it('remplit les flasques aux points d’eau, à l’heure de passage du Plan de la sortie', async () => {
    const { context, outingContext, outingId } = await plusOuting();
    await addOutingPoint(outingContext, {
      outingId,
      name: 'Fontaine',
      pointType: 'water',
      distanceKm: 5,
    });
    await addOutingPoint(outingContext, {
      outingId,
      name: 'Belvédère',
      pointType: 'other',
      distanceKm: 7,
    });
    const fontaine = (await getMyOuting(outingContext, { outingId })).points.find(
      (point) => point.name === 'Fontaine',
    );

    await saveOutingNutrition(context, { outingId, ...GOALS });
    const result = (await getOutingNutrition(context, { outingId })).result;

    const aid = result?.milestones.find((milestone) => milestone.kind === 'aid');
    expect(aid).toMatchObject({ name: 'Fontaine', pointId: fontaine?.id });
    expect(aid?.elapsedSeconds).toBe(fontaine?.plannedElapsedSeconds);
    // Le départ, puis la fontaine ; un point « autre » n'est pas un point d'eau.
    expect(result?.flasks?.stops.map((stop) => stop.name)).toEqual(['Départ', 'Fontaine']);
    expect(result?.sections.map((section) => section.toName)).toEqual(['Fontaine', 'Arrivée']);
  });

  it('rend le même calcul à entrée égale', async () => {
    const { context, outingId } = await plusOuting();
    await saveOutingNutrition(context, { outingId, ...GOALS });

    const first = await getOutingNutrition(context, { outingId });
    const second = await getOutingNutrition(context, { outingId });

    expect(second.result?.inputHash).toBe(first.result?.inputHash);
    expect(second.result?.milestones).toEqual(first.result?.milestones);
  });

  it('refuse une saisie absurde, sans rien enregistrer', async () => {
    const { context, outingId, outingNutrition } = await plusOuting();

    await expect(
      saveOutingNutrition(context, { outingId, ...GOALS, carbsGPerHour: -10 }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(outingNutrition.stored.size).toBe(0);
  });

  it('désactiver garde les réglages, pour une réactivation', async () => {
    const { context, outingId } = await plusOuting();
    await saveOutingNutrition(context, { outingId, ...GOALS });

    await disableOutingNutrition(context, { outingId });
    const view = await getOutingNutrition(context, { outingId });

    expect(view.state).toBe('off');
    expect(view.goalsFrom).toBe('outing');
    expect(view.goals.carbsGPerHour).toBe(60);
  });
});

describe('Nutrition d’une sortie — course liée (§70, N35)', () => {
  async function linkedOuting(raceNutrition?: NutritionSettingsRecord) {
    const env = setup(raceNutrition === undefined ? {} : { raceNutrition });
    const pass = grantEntitlement(env.state, {
      kind: 'race_pass',
      userId: RUNNER_A,
      participantRaceId: env.race.id,
    });
    const { outingId } = await createOuting(env.outingContext, {
      outingId: newId(),
      gpx: gpx(),
      name: 'Test de ma stratégie',
      plannedDurationMinutes: 120,
      plannedDate: null,
      startTime: null,
      linkedParticipantRaceId: env.race.id,
    });
    return { ...env, outingId, pass };
  }

  it('reprend les réglages de la course quand la sortie n’en a pas', async () => {
    const { context, outingId } = await linkedOuting(raceStrategy());

    const view = await getOutingNutrition(context, { outingId });

    expect(view.goalsFrom).toBe('race');
    expect(view.goals).toEqual({
      carbsGPerHour: 80,
      hydrationMlPerHour: 600,
      sodiumMgPerHour: 700,
      caffeineTotalMg: 200,
      waterSharePercent: 100,
      flaskCount: 1,
      flaskCapacityMl: 600,
      bladderMl: 1500,
      productIds: [GEL.id],
    });
    // Rien n'est enregistré tant que le coureur n'a pas validé.
    expect(view.state).toBe('off');
  });

  it('une fois réglée, la sortie a ses propres réglages ; la course ne change pas', async () => {
    const { context, outingId, race, raceNutrition } = await linkedOuting(raceStrategy());

    await saveOutingNutrition(context, { outingId, ...GOALS });
    const view = await getOutingNutrition(context, { outingId });

    expect(view.goalsFrom).toBe('outing');
    expect(view.goals.carbsGPerHour).toBe(60);
    expect(raceNutrition.get(race.id)).toEqual(raceStrategy());
  });

  it('se règle avec le Race Pass de la course ; un droit expiré la laisse lisible', async () => {
    const { context, outingId, pass } = await linkedOuting();
    expect((await getOutingNutrition(context, { outingId })).canEdit).toBe(true);
    await saveOutingNutrition(context, { outingId, ...GOALS });

    Object.assign(pass, { status: 'expired', endsAt: '2026-04-01T00:00:00.000Z' });

    const view = await getOutingNutrition(context, { outingId });
    expect(view.canEdit).toBe(false);
    expect(view.state).toBe('ready');
    expect(await entitlementCode(saveOutingNutrition(context, { outingId, ...GOALS }))).toBe(
      'ENTITLEMENT_EXPIRED',
    );
    expect(
      await entitlementCode(searchOutingNutritionCatalogue(context, { outingId, query: 'gel' })),
    ).toBe('ENTITLEMENT_EXPIRED');
    // Désactiver reste permis : on ne retient pas un coureur.
    await disableOutingNutrition(context, { outingId });
    expect((await getOutingNutrition(context, { outingId })).state).toBe('off');
  });
});

describe('Nutrition d’une sortie — la sortie d’un autre', () => {
  it('est introuvable, en lecture comme en écriture (03 §120)', async () => {
    const { outingId, outings, state } = await plusOuting();
    const other = setup({ userId: RUNNER_B });
    grantEntitlement(state, { kind: 'plus', userId: RUNNER_B });
    const context: OutingNutritionContext = {
      ...other.context,
      repositories: {
        ...other.context.repositories,
        // Le stockage de A, vu par la session de B : la RLS n'en rend rien.
        outings: { ...outings.repository, findById: async () => null },
      },
    };

    await expect(getOutingNutrition(context, { outingId })).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(saveOutingNutrition(context, { outingId, ...GOALS })).rejects.toMatchObject({
      code: 'not_found',
    });
    await expect(disableOutingNutrition(context, { outingId })).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('ses produits se cherchent avec le droit de la sortie', async () => {
    const { context, outingId, catalogueSearches } = await plusOuting();

    await searchOutingNutritionCatalogue(context, { outingId, query: 'gel' });

    expect(catalogueSearches).toEqual(['gel']);
  });
});
