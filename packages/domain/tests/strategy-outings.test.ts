import type {
  MyProductRecord,
  OutingNutritionRecord,
  OutingNutritionRepository,
  StrategyTemplateRecord,
  StrategyTemplateRepository,
} from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  applyStrategyToOuting,
  createOuting,
  EntitlementError,
  getStrategyOutingApplication,
  type OutingContext,
  type StrategyOutingContext,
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
 * Tester une stratégie gardée sur une sortie — 00_PRODUCT_SPEC §19.3, §20 ;
 * 04_ENTITLEMENTS §49 ; décisions produit du 2026-12-04. Nous sommes le
 * 1er mai 2026 ; la trace de test fait 10 km.
 */

const GEL = 'cccccccc-0000-4000-8000-000000000001';
const GONE = 'cccccccc-0000-4000-8000-0000000000ff';
const TEMPLATE = '5a5a5a5a-0000-4000-8000-000000000001';

const PRODUCTS = [
  {
    id: GEL,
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
  },
] as MyProductRecord[];

const PAYLOAD = {
  version: 1,
  source: null,
  targets: {
    carbsGPerHour: 75,
    hydrationMlPerHour: 550,
    sodiumMgPerHour: 500,
    caffeineTotalMg: 100,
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
};

let sequence = 0;
function newId(): string {
  sequence += 1;
  return `abababab-0000-4000-8000-${String(900 + sequence).padStart(12, '0')}`;
}

function setup(userId: string = RUNNER_A) {
  const participation = participationBaseState();
  seedParticipation(participation, { userId: RUNNER_A, status: 'active' });
  const state = entitlementBaseState(participation);
  const outings = fakeOutings(state, userId);
  const stored = new Map<string, OutingNutritionRecord>();
  const outingNutrition: OutingNutritionRepository = {
    findByOuting: async (outingId) => stored.get(outingId) ?? null,
    save: async (outingId, settings) => {
      stored.set(outingId, {
        id: newId(),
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
    disable: async () => undefined,
  };
  const templates: (StrategyTemplateRecord & { userId: string })[] = [
    {
      id: TEMPLATE,
      userId: RUNNER_A,
      name: 'Ultra 8-15 h',
      payload: PAYLOAD,
      createdAt: OUTING_TEST_NOW.toISOString(),
      updatedAt: OUTING_TEST_NOW.toISOString(),
    },
  ];
  const strategyTemplates = {
    list: async (owner: string) => templates.filter((row) => row.userId === owner),
    findById: async (id: string) =>
      templates.find((row) => row.id === id && row.userId === userId) ?? null,
  } as unknown as StrategyTemplateRepository;

  const outingContext: OutingContext = {
    repositories: {
      ...createFakeParticipationRepositories(participation, userId),
      ...createFakeEntitlementRepositories(state),
      outings: outings.repository,
    },
    actor: { userId },
    now: () => OUTING_TEST_NOW,
  };
  const context: StrategyOutingContext = {
    repositories: {
      ...createFakeEntitlementRepositories(state),
      outings: outings.repository,
      outingNutrition,
      strategyTemplates,
      nutrition: { findLatest: async () => null },
      myProducts: {
        list: async () => PRODUCTS,
        searchCatalogue: async () => [],
        addFromCatalogue: async () => newId(),
        createCustom: async () => newId(),
        setHydration: async () => undefined,
      },
    },
    actor: { userId },
    now: () => OUTING_TEST_NOW,
  };
  return { context, outingContext, state, stored };
}

async function outing(
  outingContext: OutingContext,
  patch: { name: string; plannedDate?: string | null },
): Promise<string> {
  const { outingId } = await createOuting(outingContext, {
    outingId: newId(),
    gpx: gpx(),
    name: patch.name,
    plannedDurationMinutes: 120,
    plannedDate: patch.plannedDate ?? null,
    startTime: null,
    linkedParticipantRaceId: null,
  });
  return outingId;
}

describe('les sorties où tester une stratégie', () => {
  it('à venir ou sans jour, les datées d’abord ; pas une sortie passée', async () => {
    const env = setup();
    grantEntitlement(env.state, { kind: 'plus', userId: RUNNER_A });
    const ready = await outing(env.outingContext, {
      name: 'Reco du col',
      plannedDate: '2026-05-10',
    });
    const undated = await outing(env.outingContext, { name: 'Sortie longue' });
    await outing(env.outingContext, { name: 'Passée', plannedDate: '2026-04-20' });

    const application = await getStrategyOutingApplication(env.context, { templateId: TEMPLATE });
    expect(application.canReuse).toBe(true);
    expect(application.outings.map((item) => [item.outingId, item.readiness])).toEqual([
      [ready, 'ready'],
      [undated, 'ready'],
    ]);
  });

  it('compare la sortie à la stratégie : cibles, produits encore présents, contenants', async () => {
    const env = setup();
    grantEntitlement(env.state, { kind: 'plus', userId: RUNNER_A });
    const id = await outing(env.outingContext, { name: 'Reco du col' });

    const application = await getStrategyOutingApplication(env.context, {
      templateId: TEMPLATE,
      outingId: id,
    });
    expect(application.selected?.current).toBeNull();
    expect(application.selected?.next).toEqual({
      carbsGPerHour: 75,
      hydrationMlPerHour: 550,
      sodiumMgPerHour: 500,
      caffeineTotalMg: 100,
      productCount: 1,
      flaskCount: 1,
      flaskCapacityMl: 600,
      bladderMl: 1500,
    });
  });
});

describe('appliquer à une sortie — Pass Saison (04 §49)', () => {
  it('les cibles, la part d’eau, les produits encore là et les contenants ; rien d’autre', async () => {
    const env = setup();
    grantEntitlement(env.state, { kind: 'plus', userId: RUNNER_A });
    const id = await outing(env.outingContext, { name: 'Reco du col' });

    await applyStrategyToOuting(env.context, { templateId: TEMPLATE, outingId: id });
    expect(env.stored.get(id)).toMatchObject({
      enabled: true,
      carbsGPerHour: 75,
      hydrationMlPerHour: 550,
      sodiumMgPerHour: 500,
      caffeineTotalMg: 100,
      waterSharePercent: 40,
      selectedProductIds: [GEL],
      flaskCount: 1,
      flaskCapacityMl: 600,
      bladderMl: 1500,
    });
  });

  it('sans Pass Saison, refusé, même avec le droit de modifier la sortie', async () => {
    const env = setup();
    grantEntitlement(env.state, { kind: 'plus', userId: RUNNER_A });
    const id = await outing(env.outingContext, { name: 'Reco du col' });
    env.state.entitlements.length = 0;

    await expect(
      applyStrategyToOuting(env.context, { templateId: TEMPLATE, outingId: id }),
    ).rejects.toBeInstanceOf(EntitlementError);
    expect(env.stored.size).toBe(0);
  });

  it('ni la stratégie, ni la sortie d’un autre', async () => {
    const owner = setup();
    grantEntitlement(owner.state, { kind: 'plus', userId: RUNNER_A });
    const id = await outing(owner.outingContext, { name: 'Reco du col' });

    const other = setup(RUNNER_B);
    grantEntitlement(other.state, { kind: 'plus', userId: RUNNER_B });
    await expect(
      applyStrategyToOuting(other.context, { templateId: TEMPLATE, outingId: id }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(owner.stored.size).toBe(0);
  });
});
