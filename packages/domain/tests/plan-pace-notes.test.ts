import { beforeEach, describe, expect, it } from 'vitest';

import {
  generateRacePlan,
  getPlanPaceNotes,
  updatePlanStop,
  type PlanContext,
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
  type ParticipationState,
} from './fixtures/participation-repositories.js';
import {
  createFakePlanRepositories,
  planBaseState,
  SEG1,
  WP1,
  type PlanState,
} from './fixtures/plan-repositories.js';

/**
 * PaceNotes d'une course — 00_PRODUCT_SPEC §19.2, 04_ENTITLEMENTS §42.2,
 * PLAN_ENGINE §64.1.
 *
 * Le parcours P01 : dix kilomètres plats en deux sections de 5 km, 1756 s puis
 * 1844 s pour un objectif d'une heure. Chaque section n'a qu'un micro-segment :
 * ses kilomètres se partagent sa durée à parts égales, 351,2 s puis 368,8 s,
 * et le temps écoulé s'arrondit à la seconde où chaque kilomètre s'arrête.
 */

const NOW = new Date('2026-03-01T10:00:00.000Z');
const TARGET = 3600;
const D0 = 1756;

let participation: ParticipationState;
let entitlements: EntitlementState;
let plan: PlanState;
let ownParticipation: string;

function contextFor(userId: string): PlanContext {
  return {
    repositories: {
      ...createFakePlanRepositories(plan),
      ...createFakeEntitlementRepositories(entitlements),
    },
    actor: { userId },
    now: () => NOW,
  };
}

beforeEach(async () => {
  participation = participationBaseState();
  ownParticipation = seedParticipation(participation, {
    userId: RUNNER_A,
    raceId: PUBLIC_RACE,
  }).id;
  seedParticipation(participation, { userId: RUNNER_B, raceId: PUBLIC_RACE });

  entitlements = entitlementBaseState(participation);
  plan = planBaseState(participation, PUBLIC_RACE);

  await generateRacePlan(contextFor(RUNNER_A), {
    participantRaceId: ownParticipation,
    targetDurationSeconds: TARGET,
  });
});

function withRacePass(): void {
  grantEntitlement(entitlements, {
    kind: 'race_pass',
    userId: RUNNER_A,
    participantRaceId: ownParticipation,
  });
}

/** Les PaceNotes prêtes du coureur A ; un autre état fait échouer le test. */
async function readyPaceNotes() {
  const paceNotes = await getPlanPaceNotes(contextFor(RUNNER_A), {
    participantRaceId: ownParticipation,
  });
  if (paceNotes?.state !== 'ready')
    throw new Error(`PaceNotes non prêtes : ${String(paceNotes?.state)}`);
  return paceNotes;
}

describe('getPlanPaceNotes', () => {
  it('relit le Plan kilomètre par kilomètre, à la seconde du point de passage', async () => {
    withRacePass();

    const paceNotes = await readyPaceNotes();

    expect(paceNotes?.locked).toBe(false);
    expect(paceNotes?.totalKm).toBe(10);
    expect(paceNotes?.notes.map((note) => note.elapsedAtEndSeconds)).toEqual([
      351, 702, 1054, 1405, 1756, 2125, 2494, 2862, 3231, 3600,
    ]);
    // Le km 5 finit au Col du Test, à l'heure de passage du Plan.
    expect(paceNotes?.notes[4]?.elapsedAtEndSeconds).toBe(D0);
    expect(paceNotes?.notes.map((note) => note.paceSecondsPerKm)).toEqual([
      351, 351, 352, 351, 351, 369, 369, 368, 369, 369,
    ]);
  });

  it('compte l’arrêt au ravito dans le kilomètre où l’on repart, jamais dans l’allure', async () => {
    withRacePass();
    await updatePlanStop(contextFor(RUNNER_A), {
      participantRaceId: ownParticipation,
      raceWaypointId: WP1,
      durationSeconds: 600,
      mode: 'preserve_manual_changes',
    });

    const paceNotes = await readyPaceNotes();
    const [km5, km6] = [paceNotes?.notes[4], paceNotes?.notes[5]];

    expect(km5?.elapsedAtEndSeconds).toBe(D0);
    expect(km5?.stopSeconds).toBe(0);
    expect(km6?.stopSeconds).toBe(600);
    expect(km6?.elapsedAtEndSeconds).toBe(D0 + 600 + 369);
    expect(km6?.paceSecondsPerKm).toBe(369);
    expect(paceNotes?.notes.at(-1)?.elapsedAtEndSeconds).toBe(TARGET + 600);
  });

  it('ne rend que le premier kilomètre sans plan.edit (§42.2)', async () => {
    const paceNotes = await readyPaceNotes();

    expect(paceNotes?.locked).toBe(true);
    expect(paceNotes?.totalKm).toBe(10);
    expect(paceNotes?.notes.map((note) => note.index)).toEqual([1]);
    expect(paceNotes?.notes[0]?.elapsedAtEndSeconds).toBe(351);
  });

  it('rend introuvable la participation d’un autre coureur, même avec un droit', async () => {
    withRacePass();

    await expect(
      getPlanPaceNotes(contextFor(RUNNER_B), { participantRaceId: ownParticipation }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('dit que le parcours a changé de sections depuis le calcul du Plan', async () => {
    withRacePass();
    plan.segments = plan.segments.map((segment) =>
      segment.id === SEG1 ? { ...segment, id: 'ffff0000-0000-4000-8000-000000000099' } : segment,
    );
    plan.microSegments = plan.microSegments.map((micro) =>
      micro.raceSegmentId === SEG1
        ? { ...micro, raceSegmentId: 'ffff0000-0000-4000-8000-000000000099' }
        : micro,
    );

    await expect(
      getPlanPaceNotes(contextFor(RUNNER_A), { participantRaceId: ownParticipation }),
    ).resolves.toEqual({ state: 'course_changed' });
  });

  it('se tait sans relief prétraité', async () => {
    withRacePass();
    plan.courseGeometryId = null;

    await expect(
      getPlanPaceNotes(contextFor(RUNNER_A), { participantRaceId: ownParticipation }),
    ).resolves.toBeNull();
  });
});
