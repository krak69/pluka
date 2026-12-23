import type {
  MyProductRecord,
  MyProductsRepository,
  NutritionConditionRecord,
  NutritionRepository,
  NutritionSettingsRecord,
  RaceWaypointRepository,
  StrategyTemplateRecord,
  StrategyTemplateRepository,
} from '@pluka/db';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  EntitlementError,
  applyStrategyTemplate,
  generateRacePlan,
  duplicateStrategyTemplate,
  getStrategyApplication,
  getStrategyEditor,
  saveStrategyTemplate,
  keepStrategyTemplate,
  listStrategyTemplates,
  removeStrategyTemplate,
  renameStrategyTemplate,
  type PlanContext,
  type StrategyTemplateContext,
} from '../src/index.js';
import {
  createFakeEntitlementRepositories,
  entitlementBaseState,
  grantEntitlement,
  type EntitlementState,
} from './fixtures/entitlement-repositories.js';
import {
  participationBaseState,
  PUBLIC_RACE,
  RUNNER_A,
  RUNNER_B,
  seedParticipation,
} from './fixtures/participation-repositories.js';
import {
  activePlan,
  createFakePlanRepositories,
  planBaseState,
  type PlanState,
} from './fixtures/plan-repositories.js';

/**
 * « Mes stratégies » — 04_ENTITLEMENTS §49 ; NUTRITION_ENGINE §71 ; décisions
 * produit du 2026-12-04. Parcours de la fixture Plan : 10 km, un
 * ravitaillement au km 5.
 */

const NOW = new Date('2026-03-01T10:00:00.000Z');
const GEL = '0f000000-0000-4000-8000-000000000001';
const DRINK = '0f000000-0000-4000-8000-000000000002';
const GONE = '0f000000-0000-4000-8000-0000000000ff';
const WAYPOINT = '0e000000-0000-4000-8000-000000000001';

let entitlements: EntitlementState;
let plan: PlanState;
let own: string;
let other: string;
let stored: (NutritionSettingsRecord & { participantRaceId: string })[];
let conditions: NutritionConditionRecord[];
let templates: (StrategyTemplateRecord & { userId: string })[];

const PRODUCTS: MyProductRecord[] = [GEL, DRINK].map((id, index) => ({
  id,
  catalogueProductId: null,
  brand: index === 0 ? 'Test' : null,
  name: index === 0 ? 'Gel 25' : 'Boisson',
  category: index === 0 ? 'gel' : 'drink',
  servingLabel: null,
  carbsG: 25,
  sodiumMg: 50,
  caffeineMg: 0,
  hydrationMl: index === 0 ? 0 : 500,
  imageUrl: null,
})) as MyProductRecord[];

function settingsRecord(participantRaceId: string): NutritionSettingsRecord & {
  participantRaceId: string;
} {
  return {
    participantRaceId,
    id: `nutrition-${participantRaceId}`,
    racePlanId: activePlan(plan).record.id,
    onActivePlan: true,
    carbsGPerHour: 60,
    hydrationMlPerHour: 500,
    sodiumMgPerHour: 400,
    caffeineTotalMg: null,
    waterSharePercent: 50,
    density: 'auto',
    aidBuffer: true,
    placementMode: 'smart',
    intervalMinutes: null,
    confirmedAt: NOW.toISOString(),
    enabled: true,
    selectedProductIds: [GEL],
    flaskCount: 2,
    flaskCapacityMl: 500,
    bladderMl: null,
    noRefillWaypointIds: [WAYPOINT],
    reservePercent: 10,
    supplyChoices: { [WAYPOINT]: 'bag' },
    aidDrinkWaypointIds: [WAYPOINT],
    caffeineSpread: 'auto',
  };
}

function update(participantRaceId: string, patch: Partial<NutritionSettingsRecord>): void {
  stored = stored.map((entry) =>
    entry.participantRaceId === participantRaceId ? { ...entry, ...patch } : entry,
  );
}

function fakeNutrition(): NutritionRepository {
  return {
    findLatest: async (participantRaceId: string) =>
      stored.find((entry) => entry.participantRaceId === participantRaceId) ?? null,
    save: async (participantRaceId: string, settings: Partial<NutritionSettingsRecord>) => {
      if (!stored.some((entry) => entry.participantRaceId === participantRaceId)) {
        stored.push({ ...settingsRecord(participantRaceId), selectedProductIds: [] });
      }
      const { carbsGPerHour, hydrationMlPerHour, sodiumMgPerHour, caffeineTotalMg } = settings;
      update(participantRaceId, {
        carbsGPerHour,
        hydrationMlPerHour,
        sodiumMgPerHour,
        caffeineTotalMg,
        waterSharePercent: settings.waterSharePercent,
        density: settings.density,
        aidBuffer: settings.aidBuffer,
        placementMode: settings.placementMode,
        intervalMinutes: settings.intervalMinutes,
        enabled: true,
      } as Partial<NutritionSettingsRecord>);
    },
    setProducts: async (participantRaceId: string, ids: readonly string[]) =>
      update(participantRaceId, { selectedProductIds: [...ids] }),
    setContainers: async (participantRaceId: string, containers: object) =>
      update(participantRaceId, containers),
    setReserve: async (participantRaceId: string, reservePercent: number) =>
      update(participantRaceId, { reservePercent }),
    listConditions: async () => conditions,
    saveConditions: async (
      participantRaceId: string,
      next: readonly NutritionConditionRecord[],
      caffeineSpread: NutritionSettingsRecord['caffeineSpread'],
    ) => {
      conditions = [...next];
      update(participantRaceId, { caffeineSpread });
    },
    listCustomMilestones: async () => [],
  } as unknown as NutritionRepository;
}

function fakeTemplates(userId: string): StrategyTemplateRepository {
  return {
    list: async (owner) => templates.filter((row) => row.userId === owner),
    // Comme la RLS (0005) : la stratégie d'un autre est introuvable.
    findById: async (id) => templates.find((row) => row.id === id && row.userId === userId) ?? null,
    create: async (owner, name, payload) => {
      const id = `5a5a5a5a-0000-4000-8000-${String(templates.length + 1).padStart(12, '0')}`;
      templates.push({
        id,
        userId: owner,
        name,
        payload,
        createdAt: NOW.toISOString(),
        updatedAt: NOW.toISOString(),
      });
      return id;
    },
    rename: async (id, name) => {
      templates = templates.map((row) =>
        row.id === id && row.userId === userId ? { ...row, name } : row,
      );
    },
    update: async (id, name, payload) => {
      templates = templates.map((row) =>
        row.id === id && row.userId === userId ? { ...row, name, payload } : row,
      );
    },
    remove: async (id) => {
      templates = templates.filter((row) => !(row.id === id && row.userId === userId));
    },
  };
}

function context(userId: string = RUNNER_A): StrategyTemplateContext & PlanContext {
  return {
    repositories: {
      ...createFakePlanRepositories(plan),
      ...createFakeEntitlementRepositories(entitlements),
      nutrition: fakeNutrition(),
      strategyTemplates: fakeTemplates(userId),
      bags: { listBags: async () => [] },
      aidStations: { listByRace: async () => [] },
      aidNotes: { listByParticipation: async () => [], set: async () => undefined },
      assistance: {
        listAssistants: async () => [],
        listAssignments: async () => [],
        listItems: async () => [],
      },
      myProducts: { list: async () => PRODUCTS } as unknown as MyProductsRepository,
      waypoints: {
        listByRace: async (raceId: string) =>
          plan.waypoints
            .filter((waypoint) => waypoint.raceId === raceId)
            .map((waypoint) => ({ ...waypoint, dropBagAllowed: false, assistanceAllowed: false })),
      } as unknown as RaceWaypointRepository,
    },
    actor: { userId },
    now: () => NOW,
  } as StrategyTemplateContext & PlanContext;
}

function plus(userId: string = RUNNER_A): void {
  grantEntitlement(entitlements, { kind: 'plus', userId });
}

/** Une stratégie gardée d'une course passée : 75 g/h, gel et un produit retiré depuis. */
function seedTemplate(payload: unknown = undefined): string {
  const id = `5a5a5a5a-0000-4000-8000-0000000000${String(templates.length + 10)}`;
  templates.push({
    id,
    userId: RUNNER_A,
    name: 'Ultra 8-15 h',
    createdAt: NOW.toISOString(),
    updatedAt: NOW.toISOString(),
    payload: payload ?? {
      version: 1,
      source: null,
      targets: {
        carbsGPerHour: 75,
        hydrationMlPerHour: 550,
        sodiumMgPerHour: 500,
        caffeineTotalMg: 200,
      },
      settings: {
        waterSharePercent: 40,
        density: 'frequent',
        aidBuffer: false,
        placementMode: 'smart',
        intervalMinutes: null,
        reservePercent: 20,
        caffeineSpread: 'late',
      },
      productIds: [GEL, GONE],
      containers: { flaskCount: 1, flaskCapacityMl: 600, bladderMl: 1500 },
      conditions: [
        {
          type: 'hot',
          enabled: true,
          carbsGPerHour: null,
          hydrationMlPerHour: 750,
          sodiumMgPerHour: null,
        },
      ],
    },
  });
  return id;
}

beforeEach(async () => {
  const participation = participationBaseState();
  own = seedParticipation(participation, { userId: RUNNER_A, raceId: PUBLIC_RACE }).id;
  other = seedParticipation(participation, { userId: RUNNER_B, raceId: PUBLIC_RACE }).id;
  entitlements = entitlementBaseState(participation);
  plan = planBaseState(participation, PUBLIC_RACE);
  stored = [];
  conditions = [];
  templates = [];
  await generateRacePlan(context(), { participantRaceId: own, targetDurationSeconds: 3 * 3600 });
});

describe('garder une stratégie — Pass Saison (04 §49)', () => {
  it('sans Pass Saison, refusé', async () => {
    stored.push(settingsRecord(own));
    await expect(
      keepStrategyTemplate(context(), { participantRaceId: own, name: 'Ma course' }),
    ).rejects.toBeInstanceOf(EntitlementError);
    expect(templates).toEqual([]);
  });

  it('une copie des réglages portables, sans ce qui dépend des ravitaillements ni des plages', async () => {
    plus();
    stored.push(settingsRecord(own));
    conditions = [
      {
        type: 'night',
        enabled: true,
        carbsGPerHour: null,
        hydrationMlPerHour: null,
        sodiumMgPerHour: null,
        ranges: [{ startElapsedSeconds: 3600, endElapsedSeconds: 7200 }],
      },
    ];
    const id = await keepStrategyTemplate(context(), {
      participantRaceId: own,
      name: '  Ma course  ',
    });
    const kept = templates.find((row) => row.id === id);
    expect(kept?.name).toBe('Ma course');
    expect(kept?.payload).toMatchObject({
      version: 1,
      targets: {
        carbsGPerHour: 60,
        hydrationMlPerHour: 500,
        sodiumMgPerHour: 400,
        caffeineTotalMg: null,
      },
      settings: { reservePercent: 10, caffeineSpread: 'auto' },
      productIds: [GEL],
      containers: { flaskCount: 2, flaskCapacityMl: 500, bladderMl: null },
      conditions: [{ type: 'night', enabled: true }],
    });
    const unnamed = await keepStrategyTemplate(context(), { participantRaceId: own, name: '' });
    expect(templates.find((row) => row.id === unnamed)?.name).toBe(
      (kept?.payload as { source: { raceName: string } }).source.raceName,
    );
    const text = JSON.stringify(kept?.payload);
    expect(text).not.toContain(WAYPOINT);
    expect(text).not.toContain('ranges');
  });

  it('pas sans Nutrition activée, ni depuis la course d’un autre', async () => {
    plus();
    await expect(
      keepStrategyTemplate(context(), { participantRaceId: own, name: 'Vide' }),
    ).rejects.toMatchObject({ code: 'invalid_state' });
    stored.push(settingsRecord(other));
    await expect(
      keepStrategyTemplate(context(), { participantRaceId: other, name: 'Pas à moi' }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(templates).toEqual([]);
  });
});

describe('Mes stratégies', () => {
  it('se lisent sans Pass Saison, sans pouvoir s’appliquer ; un produit retiré est compté', async () => {
    seedTemplate();
    const library = await listStrategyTemplates(context());
    expect(library.canReuse).toBe(false);
    expect(library.strategies).toHaveLength(1);
    expect(library.strategies[0]?.products).toEqual([{ id: GEL, name: 'Test Gel 25' }]);
    expect(library.strategies[0]?.missingProductCount).toBe(1);
  });

  it('un payload qui ne se lit plus reste visible, pour être retiré', async () => {
    seedTemplate({ version: 1, n_importe: 'quoi' });
    const [strategy] = (await listStrategyTemplates(context())).strategies;
    expect(strategy?.content).toBeNull();
  });

  it('renommer demande le Pass Saison ; retirer est toujours permis', async () => {
    const id = seedTemplate();
    await expect(
      renameStrategyTemplate(context(), { templateId: id, name: 'Nuit' }),
    ).rejects.toBeInstanceOf(EntitlementError);
    plus();
    await renameStrategyTemplate(context(), { templateId: id, name: 'Nuit et froid' });
    expect(templates[0]?.name).toBe('Nuit et froid');

    await expect(
      removeStrategyTemplate(context(RUNNER_B), { templateId: id }),
    ).rejects.toMatchObject({ code: 'not_found' });
    await removeStrategyTemplate(context(), { templateId: id });
    expect(templates).toEqual([]);
  });
});

describe('appliquer à une course — avant / après, puis confirmation', () => {
  it('propose ses courses actives avec un Plan, et compare', async () => {
    plus();
    stored.push(settingsRecord(own));
    const id = seedTemplate();
    const application = await getStrategyApplication(context(), {
      templateId: id,
      participantRaceId: own,
    });
    expect(application.courses.map((course) => course.participantRaceId)).toEqual([own]);
    expect(application.selected?.current).toMatchObject({ carbsGPerHour: 60, reservePercent: 10 });
    expect(application.selected?.next).toMatchObject({
      carbsGPerHour: 75,
      reservePercent: 20,
      productCount: 1,
      conditions: ['hot'],
    });
    // La course n'a aucune plage chaude : la condition ne s'appliquera nulle part.
    expect(application.selected?.conditionsToPlace).toEqual(['hot']);
  });

  it('une condition déjà placée sur la course n’est pas à placer', async () => {
    plus();
    stored.push(settingsRecord(own));
    conditions = [
      {
        type: 'hot',
        enabled: false,
        carbsGPerHour: null,
        hydrationMlPerHour: null,
        sodiumMgPerHour: null,
        ranges: [{ startElapsedSeconds: 1800, endElapsedSeconds: 5400 }],
      },
    ];
    const id = seedTemplate();
    const application = await getStrategyApplication(context(), {
      templateId: id,
      participantRaceId: own,
    });
    expect(application.selected?.conditionsToPlace).toEqual([]);
  });

  it('remplace les réglages portables ; les choix aux ravitaillements et les plages restent', async () => {
    plus();
    stored.push(settingsRecord(own));
    const range = { startElapsedSeconds: 1800, endElapsedSeconds: 5400 };
    conditions = [
      {
        type: 'hot',
        enabled: false,
        carbsGPerHour: null,
        hydrationMlPerHour: null,
        sodiumMgPerHour: null,
        ranges: [range],
      },
    ];
    const id = seedTemplate();
    await applyStrategyTemplate(context(), { templateId: id, participantRaceId: own });

    const after = stored.find((entry) => entry.participantRaceId === own);
    expect(after).toMatchObject({
      carbsGPerHour: 75,
      hydrationMlPerHour: 550,
      sodiumMgPerHour: 500,
      caffeineTotalMg: 200,
      density: 'frequent',
      reservePercent: 20,
      caffeineSpread: 'late',
      selectedProductIds: [GEL],
      flaskCount: 1,
      bladderMl: 1500,
      noRefillWaypointIds: [WAYPOINT],
      supplyChoices: { [WAYPOINT]: 'bag' },
      aidDrinkWaypointIds: [WAYPOINT],
    });
    expect(conditions).toEqual([
      {
        type: 'hot',
        enabled: true,
        carbsGPerHour: null,
        hydrationMlPerHour: 750,
        sodiumMgPerHour: null,
        ranges: [range],
      },
    ]);
  });

  it('active la Nutrition d’une course qui n’en avait pas', async () => {
    plus();
    const id = seedTemplate();
    await applyStrategyTemplate(context(), { templateId: id, participantRaceId: own });
    expect(stored.find((entry) => entry.participantRaceId === own)).toMatchObject({
      enabled: true,
      carbsGPerHour: 75,
    });
  });

  it('sans Pass Saison, ni sur la course d’un autre : rien ne change', async () => {
    stored.push(settingsRecord(own));
    const id = seedTemplate();
    await expect(
      applyStrategyTemplate(context(), { templateId: id, participantRaceId: own }),
    ).rejects.toBeInstanceOf(EntitlementError);
    plus();
    await expect(
      applyStrategyTemplate(context(), { templateId: id, participantRaceId: other }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(stored.find((entry) => entry.participantRaceId === own)?.carbsGPerHour).toBe(60);
  });
});

describe('créer, dupliquer, modifier (décisions du 2026-12-05)', () => {
  const EDIT = {
    templateId: null,
    name: '  Chaleur  ',
    targets: {
      carbsGPerHour: 70,
      hydrationMlPerHour: 700,
      sodiumMgPerHour: 600,
      caffeineTotalMg: null,
    },
    settings: {
      waterSharePercent: 50,
      density: 'auto',
      aidBuffer: true,
      placementMode: 'smart',
      intervalMinutes: 30,
      reservePercent: 10,
      caffeineSpread: 'auto',
    },
    productIds: [GEL, GEL],
    containers: { flaskCount: 2, flaskCapacityMl: 500, bladderMl: null },
    conditions: [
      {
        type: 'hot',
        enabled: true,
        carbsGPerHour: null,
        hydrationMlPerHour: 800,
        sodiumMgPerHour: null,
      },
    ],
  };

  it('créer part de la dernière course qui a une Nutrition, sinon de cibles vides', async () => {
    plus();
    const blank = await getStrategyEditor(context());
    expect(blank.templateId).toBeNull();
    expect(blank.startedFrom).toBeNull();
    expect(blank.content.targets.carbsGPerHour).toBeNull();
    expect(blank.conditionProposals).toBeNull();

    stored.push(settingsRecord(own));
    const fromCourse = await getStrategyEditor(context());
    expect(fromCourse.startedFrom).not.toBeNull();
    expect(fromCourse.content.targets.carbsGPerHour).toBe(60);
    expect(fromCourse.conditionProposals?.hot).toBeDefined();
    expect(fromCourse.canEdit).toBe(true);
  });

  it('enregistre une nouvelle stratégie, sans course d’origine, produits sans doublon', async () => {
    plus();
    const id = await saveStrategyTemplate(context(), EDIT);
    const saved = templates.find((row) => row.id === id);
    expect(saved?.name).toBe('Chaleur');
    expect(saved?.payload).toMatchObject({
      version: 1,
      source: null,
      productIds: [GEL],
      settings: { intervalMinutes: null },
      conditions: [{ type: 'hot', hydrationMlPerHour: 800 }],
    });
  });

  it('modifie une stratégie gardée et garde sa course d’origine ; aucune course ne change', async () => {
    plus();
    const id = seedTemplate();
    const before = JSON.stringify(stored);
    const source = (templates[0]?.payload as { source: unknown }).source;
    await saveStrategyTemplate(context(), { ...EDIT, templateId: id, name: 'Ultra modifiée' });
    expect(templates[0]?.name).toBe('Ultra modifiée');
    expect(templates[0]?.payload).toMatchObject({ source, targets: { carbsGPerHour: 70 } });
    expect(JSON.stringify(stored)).toBe(before);
  });

  it('un produit hors de « Mes produits nutrition » est refusé', async () => {
    plus();
    await expect(
      saveStrategyTemplate(context(), { ...EDIT, productIds: [GONE] }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('dupliquer crée « <nom> (copie) » avec le même contenu', async () => {
    plus();
    const id = seedTemplate();
    const copy = await duplicateStrategyTemplate(context(), { templateId: id });
    const row = templates.find((entry) => entry.id === copy);
    expect(row?.name).toBe('Ultra 8-15 h (copie)');
    expect(row?.payload).toEqual(templates.find((entry) => entry.id === id)?.payload);
  });

  it('sans Pass Saison, ni créer, ni dupliquer, ni modifier', async () => {
    const id = seedTemplate();
    expect((await getStrategyEditor(context(), { templateId: id })).canEdit).toBe(false);
    await expect(saveStrategyTemplate(context(), EDIT)).rejects.toBeInstanceOf(EntitlementError);
    await expect(duplicateStrategyTemplate(context(), { templateId: id })).rejects.toBeInstanceOf(
      EntitlementError,
    );
    expect(templates).toHaveLength(1);
  });

  it('pas la stratégie d’un autre', async () => {
    plus(RUNNER_B);
    const id = seedTemplate();
    await expect(
      saveStrategyTemplate(context(RUNNER_B), { ...EDIT, templateId: id }),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      duplicateStrategyTemplate(context(RUNNER_B), { templateId: id }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});
