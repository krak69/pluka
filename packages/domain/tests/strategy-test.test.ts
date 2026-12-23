import type { NutritionSettingsRecord } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import { DomainError, getRaceOutingTest, type RaceOutingTestContext } from '../src/index.js';
import {
  createFakeEntitlementRepositories,
  entitlementBaseState,
  grantEntitlement,
} from './fixtures/entitlement-repositories.js';
import {
  createFakeParticipationRepositories,
  FIXED_NOW,
  participationBaseState,
  RUNNER_A,
  RUNNER_B,
  seedParticipation,
} from './fixtures/participation-repositories.js';

/**
 * « Tester ma stratégie » — 00_PRODUCT_SPEC §19.5 ; 04_ENTITLEMENTS §31 ;
 * décisions du 2026-12-03. Ce que la course permet : préparer une sortie test
 * liée, dans la limite de ses deux sorties incluses, ou avec le Pass Saison. La course
 * (« publique ») part le 20 juin 2026 ; nous sommes le 1er mars.
 */

const STRATEGY = {
  enabled: true,
  carbsGPerHour: 75,
  hydrationMlPerHour: 550,
  sodiumMgPerHour: 500,
} as unknown as NutritionSettingsRecord;

function setup(
  options: {
    userId?: string;
    status?: 'active' | 'archived';
    strategy?: NutritionSettingsRecord | null;
    now?: Date;
  } = {},
) {
  const participation = participationBaseState();
  const race = seedParticipation(participation, {
    userId: RUNNER_A,
    status: options.status ?? 'active',
  });
  const state = entitlementBaseState(participation);
  const reads: string[] = [];

  const context: RaceOutingTestContext = {
    repositories: {
      ...createFakeEntitlementRepositories(state),
      ...createFakeParticipationRepositories(participation),
      nutrition: {
        findLatest: async (id) => {
          reads.push(id);
          return options.strategy === undefined ? STRATEGY : options.strategy;
        },
      },
    },
    actor: { userId: options.userId ?? RUNNER_A },
    now: () => options.now ?? FIXED_NOW,
  };

  return {
    context,
    race,
    reads,
    racePass: () =>
      grantEntitlement(state, { kind: 'race_pass', userId: RUNNER_A, participantRaceId: race.id }),
    plus: () => grantEntitlement(state, { kind: 'plus', userId: RUNNER_A }),
    useSlot: (outingId: string) =>
      state.usage.push({
        userId: RUNNER_A,
        entitlementId: state.entitlements[0]?.id ?? 'ent',
        capability: 'outing.create_linked',
        participantRaceId: race.id,
        outingId,
        usageKey: `linked-outing:${outingId}`,
        occurredAt: '2026-02-01T08:00:00.000Z',
      }),
  };
}

describe('Tester ma stratégie — ce que la course permet', () => {
  it('Race Pass : une sortie test se prépare, avec ce qu’il reste des deux incluses', async () => {
    const { context, race, racePass, useSlot } = setup();
    racePass();
    useSlot('outing-1');

    expect(await getRaceOutingTest(context, { participantRaceId: race.id })).toEqual({
      participantRaceId: race.id,
      raceName: 'publique',
      past: false,
      access: 'open',
      quota: { max: 2, used: 1, remaining: 1 },
      targets: { carbsGPerHour: 75, hydrationMlPerHour: 550, sodiumMgPerHour: 500 },
    });
  });

  it('les deux sorties incluses utilisées : plus de sortie test, Pass Saison les rend illimitées', async () => {
    const { context, race, racePass, useSlot } = setup();
    racePass();
    useSlot('outing-1');
    useSlot('outing-2');

    expect(await getRaceOutingTest(context, { participantRaceId: race.id })).toMatchObject({
      access: 'quota_exceeded',
      quota: { max: 2, used: 2, remaining: 0 },
    });
  });

  it('Pass Saison : rien ne se compte', async () => {
    const { context, race, plus } = setup();
    plus();

    expect(await getRaceOutingTest(context, { participantRaceId: race.id })).toMatchObject({
      access: 'open',
      quota: null,
    });
  });

  it('sans droit : fermé, sans rien de plus', async () => {
    const { context, race } = setup();

    expect(await getRaceOutingTest(context, { participantRaceId: race.id })).toMatchObject({
      access: 'locked',
    });
  });

  it('sans stratégie Nutrition active, pas de cibles à rappeler', async () => {
    const off = setup({ strategy: { ...STRATEGY, enabled: false } });
    expect(await getRaceOutingTest(off.context, { participantRaceId: off.race.id })).toMatchObject({
      targets: null,
    });

    const none = setup({ strategy: null });
    expect(
      await getRaceOutingTest(none.context, { participantRaceId: none.race.id }),
    ).toMatchObject({ targets: null });
  });

  it('la course partie, plus rien à tester avant elle', async () => {
    const { context, race, plus } = setup({ now: new Date('2026-06-20T04:00:00Z') });
    plus();

    expect(await getRaceOutingTest(context, { participantRaceId: race.id })).toMatchObject({
      past: true,
    });
  });

  it('la participation d’un autre coureur ne propose rien, et sa stratégie n’est pas lue', async () => {
    const { context, race, reads } = setup({ userId: RUNNER_B });

    expect(await getRaceOutingTest(context, { participantRaceId: race.id })).toBeNull();
    expect(reads).toEqual([]);
  });

  it('une participation archivée ne propose rien', async () => {
    const { context, race } = setup({ status: 'archived' });

    expect(await getRaceOutingTest(context, { participantRaceId: race.id })).toBeNull();
  });

  it('un identifiant mal formé est refusé', async () => {
    const { context } = setup();

    await expect(getRaceOutingTest(context, { participantRaceId: 'pr-1' })).rejects.toBeInstanceOf(
      DomainError,
    );
  });
});
