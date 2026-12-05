import { describe, expect, it } from 'vitest';

import {
  RACE_INTELLIGENCE_BETA_1,
  calculateRaceIntelligence,
  empiricalQuantile,
  providerPercentiles,
} from '../src/index.js';
import { buildModel, mappedTimeline } from '../src/model.js';
import { buildInput, participantId, planFor, WAVE_1, WAVE_2 } from './fixtures/race.js';

/** RACE_INTELLIGENCE §18 à §21, §30 à §41 — RI04 à RI10, RI41, RI42. */

const config = RACE_INTELLIGENCE_BETA_1;

function readyPoints(model: ReturnType<typeof buildModel>) {
  return model.waypoints.filter((waypoint) => waypoint.type !== 'start');
}

describe('providers', () => {
  it('RI04 — ITRA seul : rang dans la cohorte ITRA', () => {
    const model = buildModel(buildInput({ participants: 40, itra: (index) => 800 - index }));
    expect(model.primaryProvider).toBe('itra');
    expect(model.secondaryProvider).toBeNull();
    expect(model.percentiles.get(participantId(0))).toBe(1);
    expect(model.percentiles.get(participantId(39))).toBe(0);
  });

  it('RI05 — UTMB seul : rang dans la cohorte UTMB', () => {
    const model = buildModel(buildInput({ participants: 40, utmb: (index) => 700 - index }));
    expect(model.primaryProvider).toBe('utmb');
    expect(model.percentiles.get(participantId(0))).toBe(1);
  });

  it('RI06 — ITRA et UTMB : jamais moyennés, primaire déterministe, compté une fois', () => {
    const input = buildInput({
      participants: 40,
      withPlan: () => false,
      itra: (index) => (index < 30 ? 800 - index : null),
      utmb: (index) => 900 - 2 * index,
    });
    const model = buildModel(input);
    expect(model.primaryProvider).toBe('itra');
    expect(model.secondaryProvider).toBe('utmb');
    // Avec ITRA : rang ITRA ; sans : rang UTMB, jamais une moyenne.
    expect(model.signals.get(participantId(0))?.provider).toBe('itra');
    expect(model.signals.get(participantId(35))?.provider).toBe('utmb');
    expect(model.percentiles.get(participantId(0))).toBe(1);
    const result = calculateRaceIntelligence(input);
    expect(result.coverage.performanceCount).toBe(40);
    expect(new Set(result.members.map((member) => member.participantRaceId)).size).toBe(40);
  });

  it('RI07 — ex æquo : même rang moyen', () => {
    const percentiles = providerPercentiles(
      new Map([
        ['a', 500],
        ['b', 600],
        ['c', 600],
        ['d', 700],
      ]),
      'higher_is_better',
    );
    expect(percentiles.get('b')).toBe(percentiles.get('c'));
    expect(percentiles.get('b')).toBeCloseTo(0.5, 10);
    expect(percentiles.get('d')).toBe(1);
    expect(percentiles.get('a')).toBe(0);
  });

  it('une cohorte de provider trop petite ne classe personne', () => {
    const model = buildModel(
      buildInput({ participants: 40, itra: (index) => (index < 5 ? 700 : null) }),
    );
    expect(model.primaryProvider).toBeNull();
    expect(model.issues.map((issue) => issue.code)).toContain('RI_PERFORMANCE_COHORT_INSUFFICIENT');
  });

  it('un signal invalide est écarté et signalé', () => {
    const model = buildModel(
      buildInput({ participants: 20, itra: (index) => (index === 0 ? -3 : 600 + index) }),
    );
    expect(model.validSignalsByProvider.get('itra')?.size).toBe(19);
    expect(model.issues.map((issue) => issue.code)).toContain('RI_PERFORMANCE_SIGNAL_INVALID');
  });
});

describe('mapping ordinal', () => {
  // 60 Plans (indices pairs), allures de 6 h à 12 h ; 60 sans Plan avec un ITRA.
  const input = buildInput({
    participants: 120,
    withPlan: (index) => index % 2 === 0,
    wave: () => WAVE_1,
    itra: (index) => (index % 2 === 1 ? 900 - index : null),
  });
  const model = buildModel(input);
  const points = readyPoints(model);

  it('RI08 — performance forte : écoulé dans les quantiles rapides', () => {
    const best = model.participants.find((participant) => participant.id === participantId(1));
    const worst = model.participants.find((participant) => participant.id === participantId(119));
    const fast = mappedTimeline(model, best!, points, config);
    const slow = mappedTimeline(model, worst!, points, config);
    const finish = model.raceCohort.values.get('wp-finish')!.arrival;
    expect(fast!.get('wp-finish')!.arrival).toBeLessThan(empiricalQuantile(finish, 0.1));
    expect(slow!.get('wp-finish')!.arrival).toBeGreaterThan(empiricalQuantile(finish, 0.9));
  });

  it('RI09 — winsorisation : le meilleur est borné au quantile 2 %, pas à la première ancre', () => {
    const best = model.participants.find((participant) => participant.id === participantId(1));
    const timeline = mappedTimeline(model, best!, points, config);
    const finish = model.raceCohort.values.get('wp-finish')!.arrival;
    expect(timeline!.get('wp-finish')!.arrival).toBeCloseTo(empiricalQuantile(finish, 0.02), 6);
    expect(timeline!.get('wp-finish')!.arrival).toBeGreaterThan(finish[0]!);
  });

  it('RI10 — même percentile, deux vagues : même écoulé, heures décalées par la vague', () => {
    const twoWaves = buildInput({
      participants: 4,
      withPlan: () => false,
    });
    const anchors = Array.from({ length: 40 }, (_, index) => planFor(100 + index, 6 + index / 8));
    const waved = buildModel({
      ...twoWaves,
      participants: [
        ...anchors.map((anchor) => ({
          participantRaceId: anchor.participantRaceId,
          startWaveId: WAVE_1,
          effectiveStartDatetime: '2027-06-12T05:00:00.000Z',
          status: 'active' as const,
        })),
        {
          participantRaceId: 'x-1',
          startWaveId: WAVE_1,
          effectiveStartDatetime: '2027-06-12T05:00:00.000Z',
          status: 'active',
        },
        {
          participantRaceId: 'x-2',
          startWaveId: WAVE_2,
          effectiveStartDatetime: '2027-06-12T05:30:00.000Z',
          status: 'active',
        },
        ...Array.from({ length: 10 }, (_, index) => ({
          participantRaceId: `itra-only-${String(index)}`,
          startWaveId: WAVE_1,
          effectiveStartDatetime: '2027-06-12T05:00:00.000Z',
          status: 'active' as const,
        })),
      ],
      planAnchors: anchors,
      performanceSignals: [
        { signalId: 's1', participantRaceId: 'x-1', provider: 'itra', value: 650, category: null },
        { signalId: 's2', participantRaceId: 'x-2', provider: 'itra', value: 650, category: null },
        ...Array.from({ length: 10 }, (_, index) => ({
          signalId: `s-${String(index)}`,
          participantRaceId: `itra-only-${String(index)}`,
          provider: 'itra' as const,
          value: 500 + 30 * index,
          category: null,
        })),
      ],
    });
    const first = waved.participants.find((participant) => participant.id === 'x-1')!;
    const second = waved.participants.find((participant) => participant.id === 'x-2')!;
    const points2 = readyPoints(waved);
    const a = mappedTimeline(waved, first, points2, config)!;
    const b = mappedTimeline(waved, second, points2, config)!;
    expect(a.get('wp-cut')!.arrival).toBe(b.get('wp-cut')!.arrival);
    expect(second.startMs - first.startMs).toBe(30 * 60_000);
  });

  it('RI41 — toute trajectoire mappée est strictement croissante', () => {
    for (const participant of model.participants) {
      if (!model.percentiles.has(participant.id)) continue;
      const timeline = mappedTimeline(model, participant, points, config)!;
      const arrivals = points.map((point) => timeline.get(point.id)!.arrival);
      for (let index = 1; index < arrivals.length; index += 1) {
        expect(arrivals[index]!).toBeGreaterThan(arrivals[index - 1]!);
      }
    }
  });

  it('RI42 — cohorte incomplète : repli ou pool générique, jamais une trajectoire incohérente', () => {
    // La moitié des Plans ne couvre pas les Granges.
    const partial = buildInput({
      participants: 120,
      withPlan: (index) => index % 2 === 0,
      wave: () => WAVE_1,
      itra: (index) => (index % 2 === 1 ? 900 - index : null),
    });
    const trimmed = {
      ...partial,
      planAnchors: partial.planAnchors.map((plan, index) =>
        index % 2 === 0
          ? plan
          : {
              ...plan,
              waypoints: plan.waypoints.filter((point) => point.raceWaypointId !== 'wp-cut'),
            },
      ),
    };
    const result = calculateRaceIntelligence(trimmed);
    expect(result.status).toBe('ok');
    const flow = result.waypointFlows.find((entry) => entry.raceWaypointId === 'wp-finish')!;
    const total = flow.buckets.reduce((sum, bucket) => sum + bucket.expectedRaw, 0);
    expect(total).toBeCloseTo(120, 6);
  });

  it('un Plan incohérent n’est pas une ancre', () => {
    const broken = buildInput({ participants: 20, withPlan: () => true });
    const corrupted = {
      ...broken,
      planAnchors: broken.planAnchors.map((plan, index) =>
        index === 0
          ? {
              ...plan,
              waypoints: plan.waypoints.map((point) =>
                point.raceWaypointId === 'wp-cut'
                  ? { ...point, arrivalElapsedSeconds: 10, departureElapsedSeconds: 10 }
                  : point,
              ),
            }
          : plan,
      ),
    };
    expect(buildModel(corrupted).anchors.size).toBe(19);
  });
});
