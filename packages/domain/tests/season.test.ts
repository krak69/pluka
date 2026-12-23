import type {
  NutritionSettingsRecord,
  ParticipantRaceRecord,
  PostRaceReviewRecord,
  RaceRecord,
} from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  DomainError,
  getSeason,
  setPreparationReady,
  type SeasonContext,
  type SeasonRace,
} from '../src/index.js';
import {
  createFakeEntitlementRepositories,
  entitlementBaseState,
  grantEntitlement,
} from './fixtures/entitlement-repositories.js';
import {
  participationBaseState,
  RUNNER_A,
  RUNNER_B,
  seedParticipation,
} from './fixtures/participation-repositories.js';

/**
 * Ma saison — 00_PRODUCT_SPEC §11 ; 04_ENTITLEMENTS §50 ; décisions du
 * 2026-12-04. Nous sommes le 4 décembre 2026.
 */

const NOW = new Date('2026-12-04T10:00:00.000Z');

function race(id: string, name: string, start: string): RaceRecord {
  return {
    id,
    editionId: 'edition',
    name,
    slug: name,
    distanceKm: 42,
    elevationGainM: 2000,
    elevationLossM: 2000,
    startDatetime: start,
    cutoffDatetime: null,
    timezone: 'Europe/Paris',
    startLocationName: null,
    finishLocationName: null,
    status: 'published',
    publicVisibility: 'public',
  };
}

const RACES = new Map(
  [
    race('r-mars', 'Cabornis', '2026-03-23T06:00:00Z'),
    race('r-juin', 'Saint-Jacques', '2026-06-14T04:00:00Z'),
    race('r-dec', 'Saintélyon', '2026-12-05T23:00:00Z'),
    race('r-2027', 'Wild 70', '2027-09-11T05:00:00Z'),
    race('r-today', 'Trail du jour', '2026-12-04T07:00:00Z'),
  ].map((record) => [record.id, record]),
);

function review(participantRaceId: string, patch: Partial<PostRaceReviewRecord> = {}) {
  return {
    id: `review-${participantRaceId}`,
    participantRaceId,
    resultStatus: 'finisher',
    actualDurationSeconds: 18720,
    overallFeeling: null,
    planAccuracy: null,
    nutritionFeedback: null,
    assistanceFeedback: null,
    equipmentFeedback: null,
    repeatSameText: null,
    changeText: null,
    privateNote: 'Jamais dans Ma saison',
    helpedMost: [],
    plukaFeedback: null,
    updatedAt: '2026-06-14T20:00:00.000Z',
    ...patch,
  } satisfies PostRaceReviewRecord;
}

function setup(options: { plus?: boolean; userId?: string } = {}) {
  const participation = participationBaseState();
  const seed = (raceId: string, patch: Partial<ParticipantRaceRecord> = {}) =>
    seedParticipation(participation, { userId: RUNNER_A, raceId, status: 'active', ...patch });
  const mars = seed('r-mars', { status: 'finished' });
  const juin = seed('r-juin', { status: 'dnf' });
  const dec = seed('r-dec', { preparationState: 'ready' });
  const wild = seed('r-2027');
  const today = seed('r-today');
  seed('r-2027', { status: 'archived' });
  seedParticipation(participation, { userId: RUNNER_B, raceId: 'r-mars', status: 'finished' });

  const state = entitlementBaseState(participation);
  if (options.plus === true) grantEntitlement(state, { kind: 'plus', userId: RUNNER_A });

  const plans = new Set([juin.id, dec.id, today.id]);
  const strategies = new Map([
    [juin.id, { enabled: true, carbsGPerHour: 70, hydrationMlPerHour: 500, sodiumMgPerHour: 600 }],
    [mars.id, { enabled: false, carbsGPerHour: 60, hydrationMlPerHour: 400, sodiumMgPerHour: 400 }],
  ]);
  const reviews = [
    review(mars.id, { repeatSameText: 'Bâtons indispensables sur la montée finale' }),
    review(juin.id, {
      resultStatus: 'dnf',
      actualDurationSeconds: 30000,
      changeText: 'Manger plus après 8 h',
      repeatSameText: 'Le départ prudent',
    }),
  ];
  const writes: string[] = [];
  const userId = options.userId ?? RUNNER_A;

  const context = {
    repositories: {
      ...createFakeEntitlementRepositories(state),
      participantRaces: {
        listForUser: async (user: string) =>
          participation.participants
            .filter((row) => row.userId === user)
            .map((row) => ({ participantRaceId: row.id, raceId: row.raceId, status: row.status })),
        findById: async (id: string) =>
          participation.participants.find((row) => row.id === id) ?? null,
      },
      races: { findById: async (id: string) => RACES.get(id) ?? null },
      racePlans: {
        findActive: async (id: string) =>
          plans.has(id) ? { id: `plan-${id}`, targetDurationSeconds: 18000 } : null,
      },
      nutrition: {
        findLatest: async (id: string) =>
          (strategies.get(id) as NutritionSettingsRecord | undefined) ?? null,
      },
      postRaceReviews: {
        listForParticipantRaces: async (ids: readonly string[]) =>
          reviews.filter((row) => ids.includes(row.participantRaceId)),
      },
      season: {
        setPreparationReady: async (id: string, ready: boolean) => {
          writes.push(`${id}:${String(ready)}`);
        },
      },
    },
    actor: { userId },
    now: () => NOW,
  } as unknown as SeasonContext;

  return { context, writes, ids: { mars, juin, dec, wild, today } };
}

function byName(races: readonly SeasonRace[], name: string): SeasonRace {
  const found = races.find((race) => race.name === name);
  if (found === undefined) throw new Error(name);
  return found;
}

describe('Ma saison — les années', () => {
  it('par année civile, la plus récente en haut ; dans l’année, par date', async () => {
    const { context } = setup();
    const view = await getSeason(context);
    expect(view.years.map((year) => year.year)).toEqual([2027, 2026]);
    expect(view.years[1]?.races.map((race) => race.name)).toEqual([
      'Cabornis',
      'Saint-Jacques',
      'Trail du jour',
      'Saintélyon',
    ]);
  });

  it('une participation retirée, ou celle d’un autre, n’y est pas', async () => {
    const { context } = setup();
    const view = await getSeason(context);
    expect(view.years.flatMap((year) => year.races)).toHaveLength(5);
  });

  it('le bandeau compte les courses closes, en préparation et à préparer', async () => {
    const { context } = setup();
    const [y2027, y2026] = (await getSeason(context)).years;
    expect(y2026?.counts).toEqual({ total: 4, closed: 2, preparing: 2, toPrepare: 0 });
    expect(y2027?.counts).toEqual({ total: 1, closed: 0, preparing: 0, toPrepare: 1 });
  });
});

describe('Ma saison — l’état de chaque course', () => {
  it('déclarée prête, avec un Plan, sans Plan, ou close', async () => {
    const { context } = setup();
    const races = (await getSeason(context)).years.flatMap((year) => year.races);
    expect(byName(races, 'Saintélyon')).toMatchObject({ state: 'ready', raceDayReached: false });
    expect(byName(races, 'Trail du jour')).toMatchObject({
      state: 'preparing',
      raceDayReached: true,
      targetDurationSeconds: 18000,
    });
    expect(byName(races, 'Wild 70')).toMatchObject({ state: 'to_prepare', hasPlan: false });
    expect(byName(races, 'Cabornis')).toMatchObject({
      state: 'finished',
      result: { status: 'finisher', durationSeconds: 18720 },
    });
    expect(byName(races, 'Saint-Jacques')).toMatchObject({
      state: 'dnf',
      result: { status: 'dnf', durationSeconds: 30000 },
    });
  });
});

describe('Ma saison — la mémoire (season.memory, Pass Saison)', () => {
  it('avec le Pass Saison : ce qu’il changerait, sinon ce qu’il referait, et ses cibles Nutrition', async () => {
    const { context } = setup({ plus: true });
    const view = await getSeason(context);
    const races = view.years.flatMap((year) => year.races);
    expect(view.memoryOpen).toBe(true);
    expect(byName(races, 'Saint-Jacques').memory).toEqual({
      note: { kind: 'change', text: 'Manger plus après 8 h' },
      nutrition: { carbsGPerHour: 70, hydrationMlPerHour: 500, sodiumMgPerHour: 600 },
    });
    // Une stratégie désactivée n'est pas une stratégie retenue.
    expect(byName(races, 'Cabornis').memory).toEqual({
      note: { kind: 'repeat', text: 'Bâtons indispensables sur la montée finale' },
      nutrition: null,
    });
    expect(byName(races, 'Saintélyon').memory).toBeNull();
    expect(JSON.stringify(view)).not.toContain('Jamais dans Ma saison');
  });

  it('sans Pass Saison : verrouillée là où il y a un bilan, rien ailleurs', async () => {
    const { context } = setup();
    const view = await getSeason(context);
    const races = view.years.flatMap((year) => year.races);
    expect(view.memoryOpen).toBe(false);
    expect(byName(races, 'Saint-Jacques').memory).toBe('locked');
    expect(byName(races, 'Trail du jour').memory).toBeNull();
    expect(JSON.stringify(view)).not.toContain('Manger plus');
  });
});

describe('« Je suis prêt »', () => {
  it('le coureur le déclare, ou revient dessus', async () => {
    const { context, writes, ids } = setup();
    await setPreparationReady(context, { participantRaceId: ids.wild.id, ready: true });
    await setPreparationReady(context, { participantRaceId: ids.dec.id, ready: false });
    expect(writes).toEqual([`${ids.wild.id}:true`, `${ids.dec.id}:false`]);
  });

  it('pas sur une course close, ni sur celle d’un autre', async () => {
    const own = setup();
    await expect(
      setPreparationReady(own.context, { participantRaceId: own.ids.mars.id, ready: true }),
    ).rejects.toMatchObject({ code: 'invalid_state' });
    const other = setup({ userId: RUNNER_B });
    const error = await setPreparationReady(other.context, {
      participantRaceId: other.ids.wild.id,
      ready: true,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('not_found');
    expect([...own.writes, ...other.writes]).toEqual([]);
  });
});
