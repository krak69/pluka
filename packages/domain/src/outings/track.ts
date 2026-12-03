import { haversineMeters, isGpxError, processGpx, toEwktLineStringZ } from '@pluka/gpx';
import {
  calculatePlan,
  distanceSplits,
  PLAN_ENGINE_V1,
  PlanEngineError,
  preprocessCourse,
  type DistanceSplit,
  type PlanEngineConfig,
  type PlanMicroSegment,
} from '@pluka/plan-engine';

/**
 * La trace d'une sortie — 00_PRODUCT_SPEC §19.1, §19.2 ; migration 0120.
 *
 * Tout ce fichier est pur : il reçoit le contenu d'un GPX ou des coordonnées,
 * et rend une trace, un profil, des heures de passage. Aucune horloge, aucun
 * réseau (AGENTS §11).
 *
 * LES HEURES DE PASSAGE
 *
 * Elles viennent du moteur Plan, le même que pour une course : le coureur
 * choisit sa durée, le moteur la répartit selon le relief (AGENTS §15). Sur
 * une sortie, ni barrière, ni arrêt, ni ancre : départ, points, arrivée, une
 * durée. Le moteur ne prédit rien ; il distribue.
 */

/** Taille maximale d'un GPX de sortie. Une sortie longue tient en quelques Mo. */
export const OUTING_GPX_MAX_BYTES = 10 * 1024 * 1024;

/** Sous cette longueur, la trace n'a pas de profil exploitable. */
export const OUTING_TRACK_MIN_METERS = 100;

/**
 * Pas minimal entre deux points conservés. Un enregistrement à la seconde
 * donne des milliers de points espacés de deux mètres : le profil et le moteur
 * n'en ont pas besoin, et la base ne les garde pas.
 */
export const OUTING_TRACK_MIN_SPACING_METERS = 5;

export type OutingTrackProblem = 'unreadable' | 'too_short' | 'no_elevation' | 'too_large';

export class OutingTrackError extends Error {
  readonly problem: OutingTrackProblem;

  constructor(problem: OutingTrackProblem, message: string) {
    super(message);
    this.name = 'OutingTrackError';
    this.problem = problem;
  }
}

export interface OutingTrackPoint {
  readonly latitude: number;
  readonly longitude: number;
  readonly elevationMeters: number;
  /** Abscisse le long de la trace, depuis le départ. */
  readonly distanceMeters: number;
}

export interface OutingProfileSample {
  readonly distanceKm: number;
  readonly elevationMeters: number;
}

export interface PreparedOutingTrack {
  /** Le nom de la trace dans le fichier, pour proposer un nom de sortie. */
  readonly trackName: string | null;
  readonly points: readonly OutingTrackPoint[];
  readonly distanceKm: number;
  readonly elevationGainM: number;
  readonly elevationLossM: number;
  /** `SRID=4326;LINESTRING Z (...)`, la forme que `create_outing` écrit. */
  readonly ewkt: string;
}

/**
 * Comble les altitudes absentes par interpolation le long de la trace.
 *
 * C'est ce que le moteur Plan ferait de toute façon au ré-échantillonnage
 * (« l'altitude est interpolée linéairement entre les deux points
 * encadrants »), et seulement sur une trace que §9 juge exploitable — au plus
 * 5 % d'altitudes absentes. Sans cela, la base garderait un 0 à leur place, et
 * le profil plongerait au niveau de la mer.
 */
function fillElevations(
  points: readonly {
    readonly latitude: number;
    readonly longitude: number;
    readonly elevationMeters: number | null;
    readonly distanceMeters: number;
  }[],
): OutingTrackPoint[] {
  // Pour chaque point, le dernier point connu avant lui et le premier après.
  const before: (number | undefined)[] = [];
  const after: (number | undefined)[] = [];
  let seen: number | undefined;
  for (const [index, point] of points.entries()) {
    if (point.elevationMeters !== null) seen = index;
    before[index] = seen;
  }
  seen = undefined;
  for (let index = points.length - 1; index >= 0; index -= 1) {
    if ((points[index] as { elevationMeters: number | null }).elevationMeters !== null) {
      seen = index;
    }
    after[index] = seen;
  }

  return points.map((point, index) => {
    if (point.elevationMeters !== null) {
      return { ...point, elevationMeters: point.elevationMeters };
    }

    const from = before[index] === undefined ? undefined : points[before[index] as number];
    const to = after[index] === undefined ? undefined : points[after[index] as number];
    const fromElevation = from?.elevationMeters ?? null;
    const toElevation = to?.elevationMeters ?? null;

    let elevation = 0;
    if (fromElevation === null && toElevation !== null) elevation = toElevation;
    else if (toElevation === null && fromElevation !== null) elevation = fromElevation;
    else if (
      from !== undefined &&
      to !== undefined &&
      fromElevation !== null &&
      toElevation !== null
    ) {
      const span = to.distanceMeters - from.distanceMeters;
      const ratio = span === 0 ? 0 : (point.distanceMeters - from.distanceMeters) / span;
      elevation = fromElevation + ratio * (toElevation - fromElevation);
    }

    return { ...point, elevationMeters: elevation };
  });
}

/** Garde un point tous les `OUTING_TRACK_MIN_SPACING_METERS`, et toujours le dernier. */
function decimate(points: readonly OutingTrackPoint[]): OutingTrackPoint[] {
  const kept: OutingTrackPoint[] = [];

  for (const [index, point] of points.entries()) {
    const last = kept[kept.length - 1];
    const isLast = index === points.length - 1;

    if (
      last === undefined ||
      isLast ||
      point.distanceMeters - last.distanceMeters >= OUTING_TRACK_MIN_SPACING_METERS
    ) {
      kept.push(point);
    }
  }

  return kept;
}

/**
 * Lit un GPX de sortie : la trace nettoyée, ses distances et son dénivelé.
 *
 * Lève `OutingTrackError` quand le fichier n'est pas un GPX lisible, quand la
 * trace est trop courte, ou quand ses altitudes manquent : sans relief, il n'y
 * a ni profil ni heures de passage, et PLUKA n'invente pas d'altitude.
 */
export function prepareOutingTrack(source: string): PreparedOutingTrack {
  if (source.length > OUTING_GPX_MAX_BYTES) {
    throw new OutingTrackError('too_large', 'fichier trop volumineux');
  }

  let processed: ReturnType<typeof processGpx>;
  try {
    processed = processGpx(source);
  } catch (error) {
    if (isGpxError(error)) throw new OutingTrackError('unreadable', error.message);
    throw error;
  }

  if (processed.lengthMeters < OUTING_TRACK_MIN_METERS) {
    throw new OutingTrackError('too_short', 'trace trop courte');
  }

  if (!processed.quality.eligibleForReliefModel) {
    throw new OutingTrackError('no_elevation', 'altitudes absentes');
  }

  const points = decimate(fillElevations(processed.points));

  return {
    trackName: processed.trackName,
    points,
    distanceKm: Math.round(processed.lengthMeters / 10) / 100,
    elevationGainM: Math.round(processed.elevationGainMeters),
    elevationLossM: Math.round(processed.elevationLossMeters),
    ewkt: toEwktLineStringZ(points),
  };
}

/**
 * Reconstruit la trace depuis les coordonnées relues en base.
 *
 * Les abscisses sont recalculées puis ramenées à la distance enregistrée à la
 * création : la trace stockée est allégée, et les kilomètres affichés au
 * coureur doivent rester ceux qu'il a vus en l'important.
 */
export function trackFromCoordinates(
  coordinates: readonly (readonly [number, number, number])[],
  distanceKm: number | null,
): OutingTrackPoint[] {
  const raw: OutingTrackPoint[] = [];
  let along = 0;

  for (const [index, [longitude, latitude, elevation]] of coordinates.entries()) {
    const previous = raw[index - 1];
    if (previous !== undefined) {
      along += haversineMeters(
        { latitude: previous.latitude, longitude: previous.longitude },
        { latitude, longitude },
      );
    }
    raw.push({ latitude, longitude, elevationMeters: elevation, distanceMeters: along });
  }

  const target = distanceKm === null ? along : distanceKm * 1000;
  const scale = along === 0 ? 1 : target / along;

  return raw.map((point) => ({ ...point, distanceMeters: point.distanceMeters * scale }));
}

/** La position sur la trace à une abscisse donnée, par interpolation. */
export function positionAt(
  points: readonly OutingTrackPoint[],
  distanceMeters: number,
): OutingTrackPoint {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) {
    throw new RangeError('trace vide');
  }

  if (distanceMeters <= first.distanceMeters) return first;
  if (distanceMeters >= last.distanceMeters) return last;

  let low = 0;
  let high = points.length - 1;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if ((points[middle] as OutingTrackPoint).distanceMeters <= distanceMeters) low = middle;
    else high = middle;
  }

  const from = points[low] as OutingTrackPoint;
  const to = points[high] as OutingTrackPoint;
  const span = to.distanceMeters - from.distanceMeters;
  const ratio = span === 0 ? 0 : (distanceMeters - from.distanceMeters) / span;

  return {
    latitude: from.latitude + ratio * (to.latitude - from.latitude),
    longitude: from.longitude + ratio * (to.longitude - from.longitude),
    elevationMeters: from.elevationMeters + ratio * (to.elevationMeters - from.elevationMeters),
    distanceMeters,
  };
}

/** Le profil, en `count` échantillons régulièrement espacés. */
export function profileSamples(
  points: readonly OutingTrackPoint[],
  count = 160,
): OutingProfileSample[] {
  const last = points[points.length - 1];
  if (last === undefined) return [];

  const steps = Math.max(1, count - 1);

  return Array.from({ length: steps + 1 }, (_, index) => {
    const position = positionAt(points, (last.distanceMeters * index) / steps);
    return {
      distanceKm: Math.round(position.distanceMeters / 10) / 100,
      elevationMeters: Math.round(position.elevationMeters),
    };
  });
}

export interface TimelineStop {
  /** Clé de l'appelant, rendue telle quelle. */
  readonly key: string;
  readonly distanceMeters: number;
}

/** Départ conventionnel : seules les durées écoulées sortent du calcul. */
const NEUTRAL_START = '2000-01-01T00:00:00.000Z';

interface SolvedOuting {
  readonly course: ReturnType<typeof preprocessCourse>;
  readonly raceSegments: readonly {
    readonly id: string;
    readonly sortOrder: number;
    readonly fromWaypointId: string;
    readonly toWaypointId: string;
  }[];
  readonly result: ReturnType<typeof calculatePlan>;
}

/**
 * La durée répartie par le moteur Plan entre les points de la sortie : une
 * section entre deux points, ni arrêt, ni barrière, ni ancre. Nulle quand le
 * moteur ne peut pas répartir la durée sur ce parcours.
 */
function solveOuting(
  points: readonly OutingTrackPoint[],
  stops: readonly TimelineStop[],
  durationSeconds: number,
  config: PlanEngineConfig,
): SolvedOuting | null {
  if (stops.length < 2 || durationSeconds <= 0) return null;

  const waypoints = stops.map((stop, index) => ({
    id: `w${index}`,
    sortOrder: index,
    alongDistanceMeters: stop.distanceMeters,
  }));
  const raceSegments = waypoints.slice(1).map((waypoint, index) => ({
    id: `s${index}`,
    sortOrder: index,
    fromWaypointId: (waypoints[index] as { id: string }).id,
    toWaypointId: waypoint.id,
  }));

  try {
    const course = preprocessCourse({
      points: points.map((point) => ({
        distanceMeters: point.distanceMeters,
        elevationMeters: point.elevationMeters,
      })),
      waypoints,
      raceSegments,
      config,
    });

    const result = calculatePlan({
      race: { id: 'outing', timezone: 'UTC', startAt: NEUTRAL_START },
      course: {
        preprocessingVersion: course.preprocessingVersion,
        microSegments: course.microSegments,
        raceSegments,
        waypoints: waypoints.map(({ id, sortOrder }) => ({ id, sortOrder })),
        cutoffs: [],
      },
      targetDurationSeconds: durationSeconds,
      stops: [],
      segmentOverrides: [],
      anchors: [],
      mode: 'rebalance_to_target',
      engineConfig: config,
    });

    return result.status === 'ok' ? { course, raceSegments, result } : null;
  } catch (error) {
    if (error instanceof PlanEngineError) return null;
    throw error;
  }
}

/** Une section de la sortie, d'un point au suivant : sa durée et son terrain. */
export interface OutingSection {
  readonly fromKey: string;
  readonly toKey: string;
  readonly durationSeconds: number;
  /** Les micro-segments de la section, dans l'ordre du parcours. */
  readonly microSegments: readonly PlanMicroSegment[];
}

export interface OutingSchedule {
  /** Le temps de passage de chaque point, par clé, en secondes depuis le départ. */
  readonly elapsed: ReadonlyMap<string, number>;
  readonly sections: readonly OutingSection[];
}

/**
 * La durée répartie sur la sortie : le temps de passage à chaque point, et
 * la durée et le terrain de chaque section — de quoi placer les prises de la
 * Nutrition là où le terrain s'y prête (NUTRITION_ENGINE §8, §35.9).
 *
 * `stops` va du départ (0) à l'arrivée (fin de trace), dans l'ordre, sans
 * doublon de position. Rend `null` quand le moteur ne peut pas répartir la
 * durée sur ce parcours : l'écran dit alors que les heures manquent, il n'en
 * fabrique pas (AGENTS §38).
 */
export function outingSchedule(
  points: readonly OutingTrackPoint[],
  stops: readonly TimelineStop[],
  durationSeconds: number,
  config: PlanEngineConfig = PLAN_ENGINE_V1,
): OutingSchedule | null {
  const solved = solveOuting(points, stops, durationSeconds, config);
  if (solved === null) return null;

  const byWaypoint = new Map(
    solved.result.planWaypoints.map((waypoint) => [
      waypoint.raceWaypointId,
      waypoint.plannedElapsedSeconds,
    ]),
  );
  const durationOf = new Map(
    solved.result.planSegments.map((segment) => [
      segment.raceSegmentId,
      segment.plannedDurationSeconds,
    ]),
  );

  return {
    elapsed: new Map(
      stops.map((stop, index) => [stop.key, byWaypoint.get(`w${index}`) ?? 0] as const),
    ),
    sections: solved.raceSegments.map((segment, index) => ({
      fromKey: (stops[index] as TimelineStop).key,
      toKey: (stops[index + 1] as TimelineStop).key,
      durationSeconds: durationOf.get(segment.id) ?? 0,
      microSegments: solved.course.microSegments
        .filter((micro) => micro.raceSegmentId === segment.id)
        .sort((left, right) => left.sortOrder - right.sortOrder),
    })),
  };
}

/** Les temps de passage seuls, en secondes depuis le départ ; nuls comme `outingSchedule`. */
export function outingElapsedSeconds(
  points: readonly OutingTrackPoint[],
  stops: readonly TimelineStop[],
  durationSeconds: number,
  config: PlanEngineConfig = PLAN_ENGINE_V1,
): ReadonlyMap<string, number> | null {
  return outingSchedule(points, stops, durationSeconds, config)?.elapsed ?? null;
}

/** Un kilomètre de PaceNotes : son allure et le temps écoulé à sa fin. */
export type OutingPaceNote = DistanceSplit;

/**
 * PaceNotes — l'allure kilomètre par kilomètre (00_PRODUCT_SPEC §19.2).
 *
 * Le même calcul que les heures de passage, avec les mêmes points : la fin
 * d'un kilomètre qui tombe sur un point en a l'heure, à la seconde. Nul quand
 * le moteur ne peut pas répartir la durée.
 */
export function outingPaceNotes(
  points: readonly OutingTrackPoint[],
  stops: readonly TimelineStop[],
  durationSeconds: number,
  config: PlanEngineConfig = PLAN_ENGINE_V1,
): readonly OutingPaceNote[] | null {
  const solved = solveOuting(points, stops, durationSeconds, config);
  if (solved === null) return null;

  return distanceSplits({
    microSegments: solved.course.microSegments,
    raceSegments: solved.raceSegments,
    planSegments: solved.result.planSegments,
    planWaypoints: solved.result.planWaypoints,
    stepMeters: 1000,
    engineConfig: config,
  });
}
