import type { PlanEngineConfig } from './config.js';
import type {
  PlanMicroSegment,
  PlanRaceSegmentInput,
  PlanSegmentResult,
  PlanWaypointResult,
} from './contracts.js';
import { microSegmentWeight } from './weights.js';

/**
 * Découpage d'un Plan par distance — PaceNotes, docs/engines/PLAN_ENGINE.md §64.1.
 *
 * Le Plan donne à chaque section une durée, répartie sur ses micro-segments au
 * prorata de leur poids (§10) : pente, technicité, fatigue. Ce découpage
 * regroupe ces mêmes durées par tranche de distance — un kilomètre, en
 * général. Il ne recalcule rien et ne change aucun temps :
 *
 * - le temps écoulé est arrondi à la seconde là où chaque tranche s'arrête, et
 *   chaque tranche prend l'écart avec la précédente : une fin de tranche qui
 *   tombe sur un point de passage en a l'heure exacte, et la dernière finit à
 *   l'arrivée du Plan (§16 : secondes entières, aucune dérive) ;
 * - un micro-segment à cheval sur deux tranches se partage au prorata de sa
 *   distance (temps, D+ et D−) ;
 * - un arrêt compte dans la tranche où le coureur repart : le temps écoulé à
 *   la fin d'un kilomètre est l'heure où il l'atteint ; l'arrêt à l'arrivée ne
 *   compte pas ;
 * - l'allure d'une tranche est son temps en mouvement, arrêts exclus.
 *
 * Le relief d'une tranche est celui des micro-segments : celui-là même sur
 * lequel l'allure a été calculée.
 */

export interface DistanceSplitInput {
  readonly microSegments: readonly PlanMicroSegment[];
  readonly raceSegments: readonly PlanRaceSegmentInput[];
  readonly planSegments: readonly Pick<
    PlanSegmentResult,
    'raceSegmentId' | 'plannedDurationSeconds'
  >[];
  readonly planWaypoints: readonly Pick<
    PlanWaypointResult,
    'raceWaypointId' | 'stopDurationSeconds'
  >[];
  /** La longueur d'une tranche : 1000 pour un découpage au kilomètre. */
  readonly stepMeters: number;
  readonly engineConfig: PlanEngineConfig;
}

export interface DistanceSplit {
  /** 1 pour la première tranche. */
  readonly index: number;
  readonly startMeters: number;
  readonly endMeters: number;
  readonly distanceMeters: number;
  readonly elevationGainMeters: number;
  readonly elevationLossMeters: number;
  /** Le temps en mouvement sur la tranche, en secondes entières. */
  readonly movingSeconds: number;
  /** Les arrêts prévus dans la tranche. */
  readonly stopSeconds: number;
  /** Le temps écoulé depuis le départ à la fin de la tranche, arrêts compris. */
  readonly elapsedAtEndSeconds: number;
  /** L'allure en mouvement, en secondes par kilomètre. */
  readonly paceSecondsPerKm: number;
}

/** En deçà, deux abscisses sont la même : les flottants ne créent pas de tranche vide. */
const EPSILON_METERS = 1e-6;

interface Bucket {
  movingExact: number;
  gainExact: number;
  lossExact: number;
  stopSeconds: number;
}

export function distanceSplits(input: DistanceSplitInput): readonly DistanceSplit[] {
  if (!(input.stepMeters > 0)) {
    throw new RangeError('distanceSplits : la longueur d’une tranche doit être positive');
  }

  const segments = [...input.raceSegments].sort((left, right) => left.sortOrder - right.sortOrder);
  const durations = new Map(
    input.planSegments.map((segment) => [segment.raceSegmentId, segment.plannedDurationSeconds]),
  );
  const stops = new Map(
    input.planWaypoints.map((waypoint) => [waypoint.raceWaypointId, waypoint.stopDurationSeconds]),
  );
  const microsBySegment = new Map<string, PlanMicroSegment[]>();
  for (const micro of input.microSegments) {
    const list = microsBySegment.get(micro.raceSegmentId) ?? [];
    list.push(micro);
    microsBySegment.set(micro.raceSegmentId, list);
  }

  const totalMeters = input.microSegments.reduce((sum, micro) => sum + micro.distanceMeters, 0);
  if (totalMeters <= EPSILON_METERS || segments.length === 0) return [];

  const count = Math.max(1, Math.ceil(totalMeters / input.stepMeters - EPSILON_METERS));
  const buckets: Bucket[] = Array.from({ length: count }, () => ({
    movingExact: 0,
    gainExact: 0,
    lossExact: 0,
    stopSeconds: 0,
  }));
  const bucketAt = (meters: number) =>
    Math.min(count - 1, Math.floor((meters + EPSILON_METERS) / input.stepMeters));

  // Un arrêt au départ ou entre deux sections ; celui de l'arrivée ne compte pas.
  const addStop = (waypointId: string, meters: number) => {
    const seconds = stops.get(waypointId) ?? 0;
    if (seconds <= 0 || meters >= totalMeters - EPSILON_METERS) return;
    (buckets[bucketAt(meters)] as Bucket).stopSeconds += seconds;
  };

  let budget = 0;
  let position = 0;

  for (const [index, segment] of segments.entries()) {
    const duration = durations.get(segment.id);
    if (duration === undefined) {
      throw new RangeError(`distanceSplits : la section ${segment.id} n’a pas de durée`);
    }
    budget += duration;

    if (index === 0) addStop(segment.fromWaypointId, 0);

    const micros = [...(microsBySegment.get(segment.id) ?? [])].sort(
      (left, right) => left.sortOrder - right.sortOrder,
    );
    const weights = micros.map((micro) => microSegmentWeight(micro, input.engineConfig).weight);
    const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
    const lengthTotal = micros.reduce((sum, micro) => sum + micro.distanceMeters, 0);

    for (const [microIndex, micro] of micros.entries()) {
      // Un poids nul partout ne laisse que la distance pour répartir la section.
      const share =
        weightTotal > 0
          ? (weights[microIndex] as number) / weightTotal
          : lengthTotal > 0
            ? micro.distanceMeters / lengthTotal
            : 0;
      const seconds = duration * share;
      const start = position;
      const end = position + micro.distanceMeters;

      let cursor = start;
      while (cursor < end - EPSILON_METERS) {
        const bucketIndex = bucketAt(cursor);
        const bucketEnd =
          bucketIndex === count - 1 ? end : Math.min(end, (bucketIndex + 1) * input.stepMeters);
        const fraction = micro.distanceMeters > 0 ? (bucketEnd - cursor) / micro.distanceMeters : 0;
        const bucket = buckets[bucketIndex] as Bucket;
        bucket.movingExact += seconds * fraction;
        bucket.gainExact += micro.elevationGainMeters * fraction;
        bucket.lossExact += micro.elevationLossMeters * fraction;
        cursor = bucketEnd;
      }

      position = end;
    }

    addStop(segment.toWaypointId, position);
  }

  // Arrondir les cumuls, pas les tranches : la somme reste exacte et une
  // frontière de section garde la seconde du Plan.
  const roundCumulative = (pick: (bucket: Bucket) => number, last: number) => {
    let exact = 0;
    let previous = 0;
    return buckets.map((bucket, index) => {
      exact += pick(bucket);
      const rounded = index === count - 1 ? last : Math.max(previous, Math.round(exact));
      const part = rounded - previous;
      previous = rounded;
      return part;
    });
  };

  const moving = roundCumulative((bucket) => bucket.movingExact, budget);
  const gain = roundCumulative(
    (bucket) => bucket.gainExact,
    Math.round(buckets.reduce((sum, bucket) => sum + bucket.gainExact, 0)),
  );
  const loss = roundCumulative(
    (bucket) => bucket.lossExact,
    Math.round(buckets.reduce((sum, bucket) => sum + bucket.lossExact, 0)),
  );

  let elapsed = 0;
  return buckets.map((bucket, index) => {
    const startMeters = index * input.stepMeters;
    const endMeters = index === count - 1 ? totalMeters : (index + 1) * input.stepMeters;
    const distanceMeters = endMeters - startMeters;
    const movingSeconds = moving[index] as number;
    elapsed += movingSeconds + bucket.stopSeconds;

    return {
      index: index + 1,
      startMeters,
      endMeters,
      distanceMeters,
      elevationGainMeters: gain[index] as number,
      elevationLossMeters: loss[index] as number,
      movingSeconds,
      stopSeconds: bucket.stopSeconds,
      elapsedAtEndSeconds: elapsed,
      paceSecondsPerKm: movingSeconds / (distanceMeters / 1000),
    };
  });
}
