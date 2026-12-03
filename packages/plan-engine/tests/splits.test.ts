import { describe, expect, it } from 'vitest';

import {
  calculatePlan,
  distanceSplits,
  fatigueFactor,
  PLAN_ENGINE_V1,
  type PlanCalculationResult,
  type PlanStopInput,
} from '../src/index.js';
import { buildCourse, durationOf, planInput, type SegmentSpec } from './fixtures/course.js';

/**
 * Découpage par distance — PaceNotes, docs/engines/PLAN_ENGINE.md §64.1.
 *
 * Le découpage relit le Plan, il ne le recalcule pas : les attentes sont les
 * durées des sections que le moteur a rendues, partagées au prorata de la
 * distance quand une section n'a qu'un micro-segment.
 */

const config = PLAN_ENGINE_V1;

function splitsOf(
  specs: readonly SegmentSpec[],
  targetDurationSeconds: number,
  stops: readonly PlanStopInput[] = [],
) {
  const course = buildCourse(specs);
  const result: PlanCalculationResult = calculatePlan(
    planInput({ specs, targetDurationSeconds, stops }),
  );
  expect(result.status).toBe('ok');
  const splits = distanceSplits({
    microSegments: course.microSegments,
    raceSegments: course.raceSegments,
    planSegments: result.planSegments,
    planWaypoints: result.planWaypoints,
    stepMeters: 1000,
    engineConfig: config,
  });
  return { result, splits };
}

describe('PaceNotes : découpage au kilomètre (§64.1)', () => {
  it('rend une tranche par kilomètre, la dernière partielle, et finit à l’arrivée du Plan', () => {
    const { result, splits } = splitsOf([{ distanceMeters: 2500, grade: 0 }], 1500);

    expect(splits.map((split) => split.distanceMeters)).toEqual([1000, 1000, 500]);
    // Une section, un micro-segment plat : la durée se partage à la distance.
    expect(splits.map((split) => split.movingSeconds)).toEqual([600, 600, 300]);
    expect(splits.map((split) => split.paceSecondsPerKm)).toEqual([600, 600, 600]);
    expect(splits.at(-1)?.elapsedAtEndSeconds).toBe(result.finishElapsedSeconds);
  });

  it('tombe à la seconde sur l’heure de passage d’un point', () => {
    const specs: readonly SegmentSpec[] = [
      { distanceMeters: 5000, grade: 0 },
      { distanceMeters: 5000, grade: 0 },
    ];
    const { result, splits } = splitsOf(specs, 3600);
    const firstSection = durationOf(result, 'seg0');

    expect(splits).toHaveLength(10);
    // La fatigue rend la seconde moitié plus lente (§13) : le km 5 finit au point du milieu.
    expect(splits[4]?.elapsedAtEndSeconds).toBe(firstSection);
    expect(splits.reduce((sum, split) => sum + split.movingSeconds, 0)).toBe(3600);
    expect(splits[9]?.paceSecondsPerKm).toBeGreaterThan(splits[0]?.paceSecondsPerKm ?? 0);
  });

  it('partage un micro-segment à cheval sur deux kilomètres', () => {
    const specs: readonly SegmentSpec[] = [
      { distanceMeters: 1500, grade: 0 },
      { distanceMeters: 1500, grade: 0 },
    ];
    const { result, splits } = splitsOf(specs, 1800);
    const first = durationOf(result, 'seg0');
    const second = durationOf(result, 'seg1');

    // Le km 2 prend le dernier tiers de la première section et le premier tiers de la seconde.
    expect(splits[1]?.movingSeconds).toBeCloseTo(first / 3 + second / 3, 0);
    expect(splits[0]?.elapsedAtEndSeconds).toBe(Math.round(first * (2 / 3)));
  });

  it('ralentit le kilomètre qui monte, et lui donne son D+', () => {
    const specs: readonly SegmentSpec[] = [
      { distanceMeters: 1000, grade: 0 },
      { distanceMeters: 1000, grade: 0.1 },
    ];
    const { splits } = splitsOf(specs, 1800);
    // +10 % pèse 1,6 (§11) ; la fatigue vaut 1 + 0,10 × p² au milieu de chaque km (§13).
    const expectedRatio = (1.6 * fatigueFactor(0.75, config)) / fatigueFactor(0.25, config);

    expect(splits[0]?.elevationGainMeters).toBe(0);
    expect(splits[1]?.elevationGainMeters).toBe(100);
    expect((splits[1]?.paceSecondsPerKm ?? 0) / (splits[0]?.paceSecondsPerKm ?? 1)).toBeCloseTo(
      expectedRatio,
      2,
    );
  });

  it('compte un arrêt dans le kilomètre où l’on repart, jamais dans l’allure', () => {
    const specs: readonly SegmentSpec[] = [
      { distanceMeters: 2000, grade: 0 },
      { distanceMeters: 2000, grade: 0 },
    ];
    const stops: readonly PlanStopInput[] = [
      { waypointId: 'wp1', durationSeconds: 300, origin: 'manual' },
    ];
    const { result, splits } = splitsOf(specs, 2700, stops);
    const arrival = result.planWaypoints.find((point) => point.raceWaypointId === 'wp1');

    expect(splits[1]?.elapsedAtEndSeconds).toBe(arrival?.plannedElapsedSeconds);
    expect(splits[1]?.stopSeconds).toBe(0);
    expect(splits[2]?.stopSeconds).toBe(300);
    expect(splits[2]?.paceSecondsPerKm).toBe(splits[2]?.movingSeconds);
    expect(splits.at(-1)?.elapsedAtEndSeconds).toBe(result.finishElapsedSeconds);
    expect(splits.reduce((sum, split) => sum + split.movingSeconds, 0)).toBe(2400);
  });

  it('est déterministe et refuse une tranche nulle', () => {
    const specs: readonly SegmentSpec[] = [{ distanceMeters: 3200, grade: 0.05 }];
    expect(splitsOf(specs, 2000).splits).toEqual(splitsOf(specs, 2000).splits);

    const course = buildCourse(specs);
    expect(() =>
      distanceSplits({
        microSegments: course.microSegments,
        raceSegments: course.raceSegments,
        planSegments: [],
        planWaypoints: [],
        stepMeters: 0,
        engineConfig: config,
      }),
    ).toThrow(RangeError);
  });
});
