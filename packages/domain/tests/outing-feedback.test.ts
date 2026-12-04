import type {
  NutritionSettingsRecord,
  OutingFeedbackAnswers,
  OutingFeedbackRecord,
  OutingNutritionRecord,
  OutingRecord,
} from '@pluka/db';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  applyOutingFeedbackToRace,
  DomainError,
  EntitlementError,
  getOutingFeedback,
  saveOutingFeedback,
  type OutingFeedbackContext,
} from '../src/index.js';
import {
  createFakeEntitlementRepositories,
  entitlementBaseState,
  grantEntitlement,
} from './fixtures/entitlement-repositories.js';
import {
  createFakeParticipationRepositories,
  participationBaseState,
  RUNNER_A,
  RUNNER_B,
  seedParticipation,
} from './fixtures/participation-repositories.js';

/**
 * Le retour d'une sortie test — 00_PRODUCT_SPEC §19.5 ; NUTRITION_ENGINE §70 ;
 * AC-OUT-07, AC-OUT-08 ; décisions du 2026-12-03. Nous sommes le jeudi
 * 10 septembre 2026 à Paris.
 */

const saved = vi.hoisted(() => ({ commands: [] as unknown[] }));
vi.mock('../src/nutrition/strategy.js', async (original) => ({
  ...(await original<typeof import('../src/nutrition/strategy.js')>()),
  // La course se règle comme à la main ; ce test regarde ce qui lui est envoyé.
  saveNutritionSettings: async (_context: unknown, command: unknown) => {
    saved.commands.push(command);
  },
}));

const NOW = new Date('2026-09-10T10:00:00.000Z');
const OUTING = 'eeeeeeee-0000-4000-8000-000000000021';
const FREE_OUTING = 'eeeeeeee-0000-4000-8000-000000000022';

const RACE_STRATEGY = {
  enabled: true,
  carbsGPerHour: 75,
  hydrationMlPerHour: 550,
  sodiumMgPerHour: 500,
  caffeineTotalMg: 200,
  waterSharePercent: 40,
  density: 'auto',
  aidBuffer: true,
  placementMode: 'smart',
  intervalMinutes: null,
  selectedProductIds: ['gel', 'barre'],
} as unknown as NutritionSettingsRecord;

function outingStrategy(patch: Partial<OutingNutritionRecord> = {}): OutingNutritionRecord {
  return {
    id: 'np-outing',
    outingId: OUTING,
    carbsGPerHour: 75,
    hydrationMlPerHour: 550,
    sodiumMgPerHour: 500,
    caffeineTotalMg: null,
    waterSharePercent: 40,
    enabled: true,
    selectedProductIds: ['gel', 'barre'],
    flaskCount: 2,
    flaskCapacityMl: 500,
    bladderMl: null,
    ...patch,
  };
}

const ANSWERS: OutingFeedbackAnswers = {
  strategyEase: 'easy',
  ateEnough: 'yes',
  drankEnough: 'yes',
  digestion: 'good',
  notes: null,
};

function setup(
  options: {
    userId?: string;
    plannedDate?: string | null;
    raceStrategy?: NutritionSettingsRecord | null;
    tested?: OutingNutritionRecord | null;
    feedback?: Partial<OutingFeedbackRecord> | null;
    rights?: 'race_pass' | 'none';
  } = {},
) {
  const userId = options.userId ?? RUNNER_A;
  const participation = participationBaseState();
  const race = seedParticipation(participation, { userId: RUNNER_A, status: 'active' });
  const state = entitlementBaseState(participation);
  if ((options.rights ?? 'race_pass') === 'race_pass') {
    const entitlement = grantEntitlement(state, {
      kind: 'race_pass',
      userId: RUNNER_A,
      participantRaceId: race.id,
    });
    state.usage.push({
      userId: RUNNER_A,
      entitlementId: entitlement.id,
      capability: 'outing.create_linked',
      participantRaceId: race.id,
      outingId: OUTING,
      usageKey: `linked-outing:${OUTING}`,
      occurredAt: '2026-09-01T08:00:00.000Z',
    });
  }

  const outing = (id: string, linked: string | null): OutingRecord => ({
    id,
    name: 'Test stratégie publique',
    status: 'planned',
    linkedParticipantRaceId: linked,
    plannedDate: options.plannedDate === undefined ? '2026-09-10' : options.plannedDate,
    plannedStartAt: null,
    timezone: 'Europe/Paris',
    plannedDurationSeconds: 14400,
    distanceKm: 30,
    elevationGainM: 1500,
    elevationLossM: 1500,
    manualConditions: { hot: false, cold: false, night: false },
    createdAt: '2026-09-01T08:00:00.000Z',
  });
  const outings = new Map([
    [OUTING, outing(OUTING, race.id)],
    [FREE_OUTING, outing(FREE_OUTING, null)],
  ]);
  let feedback: OutingFeedbackRecord | null =
    options.feedback === undefined || options.feedback === null
      ? null
      : {
          outingId: OUTING,
          ...ANSWERS,
          raceChangesAppliedAt: null,
          updatedAt: '2026-09-10T09:00:00.000Z',
          ...options.feedback,
        };
  const writes: string[] = [];

  const participationRepositories = createFakeParticipationRepositories(participation);
  const context = {
    repositories: {
      ...createFakeEntitlementRepositories(state),
      participantRaces: participationRepositories.participantRaces,
      races: participationRepositories.races,
      // La RLS ne rend ses sorties qu'à A.
      outings: {
        findById: async (id: string) => (userId === RUNNER_A ? (outings.get(id) ?? null) : null),
      },
      outingFeedback: {
        findByOuting: async () => feedback,
        save: async (outingId: string, answers: OutingFeedbackAnswers) => {
          writes.push(`save:${outingId}`);
          feedback = {
            outingId,
            ...answers,
            raceChangesAppliedAt: null,
            updatedAt: NOW.toISOString(),
          };
        },
        markRaceChangesApplied: async (outingId: string, at: string) => {
          writes.push(`applied:${outingId}:${at}`);
        },
      },
      outingNutrition: {
        findByOuting: async () => (options.tested === undefined ? null : options.tested),
      },
      nutrition: {
        findLatest: async () =>
          options.raceStrategy === undefined ? RACE_STRATEGY : options.raceStrategy,
      },
      myProducts: {
        list: async () => [
          { id: 'gel', brand: 'Näak', name: 'Ultra Energy Gel' },
          { id: 'barre', brand: null, name: 'Barre maison' },
          { id: 'compote', brand: null, name: 'Compote' },
        ],
      },
    },
    actor: { userId },
    now: () => NOW,
  } as unknown as OutingFeedbackContext;

  return { context, writes, feedback: () => feedback };
}

beforeEach(() => {
  saved.commands = [];
});

describe('Retour de sortie — quand il se donne', () => {
  it('une sortie libre n’a pas de retour', async () => {
    const { context } = setup();
    expect(await getOutingFeedback(context, { outingId: FREE_OUTING })).toMatchObject({
      status: 'not_linked',
      canRecord: false,
      adjustments: [],
    });
  });

  it('pas avant le jour de la sortie ; le jour venu, ou sans jour, il s’ouvre', async () => {
    const future = setup({ plannedDate: '2026-09-12' });
    expect(await getOutingFeedback(future.context, { outingId: OUTING })).toMatchObject({
      status: 'too_early',
      opensOn: '2026-09-12',
    });
    const today = setup({ plannedDate: '2026-09-10' });
    expect(await getOutingFeedback(today.context, { outingId: OUTING })).toMatchObject({
      status: 'open',
      race: { name: 'publique' },
      canRecord: true,
      feedback: null,
    });
    const undated = setup({ plannedDate: null });
    expect(await getOutingFeedback(undated.context, { outingId: OUTING })).toMatchObject({
      status: 'open',
    });
  });

  it('la sortie d’un autre coureur est introuvable', async () => {
    const { context } = setup({ userId: RUNNER_B });
    await expect(getOutingFeedback(context, { outingId: OUTING })).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});

describe('Retour de sortie — enregistrer', () => {
  it('les réponses du coureur, sa note sans espaces superflus', async () => {
    const { context, feedback } = setup();
    await saveOutingFeedback(context, {
      outingId: OUTING,
      strategyEase: 'hard',
      ateEnough: 'not_enough',
      drankEnough: null,
      digestion: 'difficult',
      notes: '  Un gel de plus en fin de sortie  ',
    });
    expect(feedback()).toMatchObject({
      strategyEase: 'hard',
      ateEnough: 'not_enough',
      drankEnough: null,
      digestion: 'difficult',
      notes: 'Un gel de plus en fin de sortie',
    });
  });

  it('un retour vide, ou des réponses hors des questions, sont refusés', async () => {
    const { context, writes } = setup();
    await expect(
      saveOutingFeedback(context, {
        outingId: OUTING,
        strategyEase: null,
        ateEnough: null,
        drankEnough: null,
        digestion: null,
        notes: '   ',
      }),
    ).rejects.toBeInstanceOf(DomainError);
    await expect(
      saveOutingFeedback(context, { outingId: OUTING, ...ANSWERS, drankEnough: 'too_much' }),
    ).rejects.toBeInstanceOf(DomainError);
    expect(writes).toEqual([]);
  });

  it('ni avant le jour, ni sur une sortie libre', async () => {
    const future = setup({ plannedDate: '2026-09-12' });
    await expect(
      saveOutingFeedback(future.context, { outingId: OUTING, ...ANSWERS }),
    ).rejects.toMatchObject({ code: 'invalid_state' });
    const free = setup();
    await expect(
      saveOutingFeedback(free.context, { outingId: FREE_OUTING, ...ANSWERS }),
    ).rejects.toMatchObject({ code: 'invalid_state' });
    expect([...future.writes, ...free.writes]).toEqual([]);
  });

  it('sans le droit de modifier la sortie, rien n’est écrit', async () => {
    const { context, writes } = setup({ rights: 'none' });
    await expect(
      saveOutingFeedback(context, { outingId: OUTING, ...ANSWERS }),
    ).rejects.toBeInstanceOf(EntitlementError);
    expect(writes).toEqual([]);
  });
});

describe('Retour de sortie — les ajustements proposés à la course', () => {
  it('rien à changer : ni écart sur la sortie, ni « pas assez » ou « trop »', async () => {
    const { context } = setup({ feedback: {}, tested: outingStrategy() });
    expect(await getOutingFeedback(context, { outingId: OUTING })).toMatchObject({
      adjustments: [],
      applyBlocked: null,
    });
  });

  it('ce que la sortie a réglé autrement est proposé tel quel', async () => {
    const { context } = setup({
      feedback: {},
      tested: outingStrategy({
        carbsGPerHour: 85,
        sodiumMgPerHour: 650,
        selectedProductIds: ['gel', 'compote'],
      }),
    });
    expect((await getOutingFeedback(context, { outingId: OUTING })).adjustments).toEqual([
      { kind: 'carbs', source: 'outing', direction: null, current: 75, proposed: 85 },
      { kind: 'sodium', source: 'outing', direction: null, current: 500, proposed: 650 },
      { kind: 'products', source: 'outing', added: ['Compote'], removed: ['Barre maison'] },
    ]);
  });

  it('« pas assez » ou « trop » sans écart : la cible de la course, que le coureur change lui-même', async () => {
    const { context } = setup({
      feedback: { ateEnough: 'too_much', drankEnough: 'not_enough' },
      tested: null,
    });
    expect((await getOutingFeedback(context, { outingId: OUTING })).adjustments).toEqual([
      { kind: 'carbs', source: 'feedback', direction: 'less', current: 75, proposed: 75 },
      { kind: 'hydration', source: 'feedback', direction: 'more', current: 550, proposed: 550 },
    ]);
  });

  it('une Nutrition de sortie désactivée ne propose aucun écart', async () => {
    const { context } = setup({
      feedback: {},
      tested: outingStrategy({ enabled: false, carbsGPerHour: 90 }),
    });
    expect((await getOutingFeedback(context, { outingId: OUTING })).adjustments).toEqual([]);
  });

  it('sans stratégie active sur la course, ou sans le droit de la régler, rien ne s’applique', async () => {
    const none = setup({ feedback: { ateEnough: 'not_enough' }, raceStrategy: null });
    expect(await getOutingFeedback(none.context, { outingId: OUTING })).toMatchObject({
      adjustments: [],
      applyBlocked: 'no_strategy',
    });
    const locked = setup({ feedback: { ateEnough: 'not_enough' }, rights: 'none' });
    expect(await getOutingFeedback(locked.context, { outingId: OUTING })).toMatchObject({
      canRecord: false,
      applyBlocked: 'not_entitled',
    });
  });

  it('une fois appliqués, ils ne sont plus reproposés', async () => {
    const { context } = setup({
      feedback: { ateEnough: 'not_enough', raceChangesAppliedAt: '2026-09-10T09:30:00.000Z' },
    });
    expect((await getOutingFeedback(context, { outingId: OUTING })).adjustments).toEqual([]);
  });
});

describe('Retour de sortie — « Appliquer à la course » (AC-OUT-08)', () => {
  it('seulement ce que le coureur a choisi ; le reste de la stratégie ne bouge pas', async () => {
    const { context, writes } = setup({
      feedback: { ateEnough: 'not_enough' },
      tested: outingStrategy({ selectedProductIds: ['gel', 'compote'] }),
    });

    await applyOutingFeedbackToRace(context, {
      outingId: OUTING,
      carbsGPerHour: 82,
      products: true,
    });

    expect(saved.commands).toEqual([
      {
        participantRaceId: expect.any(String),
        carbsGPerHour: 82,
        hydrationMlPerHour: 550,
        sodiumMgPerHour: 500,
        caffeineTotalMg: 200,
        waterSharePercent: 40,
        density: 'auto',
        aidBuffer: true,
        placementMode: 'smart',
        intervalMinutes: null,
        productIds: ['gel', 'compote'],
      },
    ]);
    expect(writes).toEqual([`applied:${OUTING}:${NOW.toISOString()}`]);
  });

  it('sans ajustement choisi, sans retour ou sans stratégie de course : rien n’est écrit', async () => {
    const empty = setup({ feedback: {} });
    await expect(
      applyOutingFeedbackToRace(empty.context, { outingId: OUTING }),
    ).rejects.toMatchObject({
      code: 'validation',
    });
    const noFeedback = setup({ feedback: null });
    await expect(
      applyOutingFeedbackToRace(noFeedback.context, { outingId: OUTING, carbsGPerHour: 80 }),
    ).rejects.toMatchObject({ code: 'invalid_state' });
    const noStrategy = setup({ feedback: {}, raceStrategy: null });
    await expect(
      applyOutingFeedbackToRace(noStrategy.context, { outingId: OUTING, carbsGPerHour: 80 }),
    ).rejects.toMatchObject({ code: 'invalid_state' });
    expect(saved.commands).toEqual([]);
    expect([...empty.writes, ...noFeedback.writes, ...noStrategy.writes]).toEqual([]);
  });

  it('reprendre les produits d’une sortie qui n’en a pas réglé est refusé', async () => {
    const { context } = setup({ feedback: {}, tested: null });
    await expect(
      applyOutingFeedbackToRace(context, { outingId: OUTING, products: true }),
    ).rejects.toMatchObject({ code: 'invalid_state' });
    expect(saved.commands).toEqual([]);
  });
});
