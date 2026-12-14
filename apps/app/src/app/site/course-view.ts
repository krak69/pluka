import type { AidStationItemRecord, CourseWaypointRecord, RaceCutoffRecord } from '@pluka/db';
import type { CourseProfileSample } from '@pluka/domain';

import { raceTimeLabel } from '@/app/site/format';

/**
 * Le parcours d'une épreuve sur son site : le profil et le tableau des points.
 *
 * Tout est calculé ici, en fonctions pures, pour que la page ne fasse que
 * poser des nombres prêts. Le profil est un dessin : la position d'un repère
 * sur la courbe se lit sur la trace ; aucune altitude n'est affichée si le
 * profil n'est pas ancré sur une altitude officielle (AGENTS §38).
 */

const NBSP = ' ';

function thousands(value: number): string {
  return Math.round(value).toLocaleString('fr-FR').replace(/\s/gu, NBSP);
}

/** « 62 km », « 24,5 km ». */
export function kmLabel(km: number): string {
  return `${km.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}${NBSP}km`;
}

/** « 3 450 m ». */
export function metersLabel(meters: number): string {
  return `${thousands(meters)}${NBSP}m`;
}

/** « 6 h », « 11 h 30 », « 45 min ». */
export function durationLabel(seconds: number): string {
  const minutes = Math.round(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${String(rest)}${NBSP}min`;
  if (rest === 0) return `${String(hours)}${NBSP}h`;
  return `${String(hours)}${NBSP}h${NBSP}${String(rest).padStart(2, '0')}`;
}

/** Le temps écoulé entre le départ et une barrière : « 6 h de course ». */
export function elapsedLabel(startIso: string, cutoffIso: string): string | null {
  const seconds = (new Date(cutoffIso).getTime() - new Date(startIso).getTime()) / 1000;
  return seconds > 0 ? `${durationLabel(seconds)} de course` : null;
}

export type PointKind = 'end' | 'rav' | 'pass';

const AID_TYPES = new Set<CourseWaypointRecord['waypointType']>([
  'aid_station',
  'water',
  'assistance',
]);

export function pointKind(waypoint: Pick<CourseWaypointRecord, 'waypointType'>): PointKind {
  if (waypoint.waypointType === 'start' || waypoint.waypointType === 'finish') return 'end';
  return AID_TYPES.has(waypoint.waypointType) ? 'rav' : 'pass';
}

const AID_TYPE_LABELS: Partial<Record<CourseWaypointRecord['waypointType'], string>> = {
  aid_station: 'Ravitaillement',
  water: 'Point d’eau',
  assistance: 'Zone d’assistance',
};

const TAGS: Partial<Record<CourseWaypointRecord['waypointType'], string>> = {
  start: 'Départ',
  finish: 'Arrivée',
};

export interface PointRow {
  readonly id: string;
  readonly n: number;
  readonly kind: PointKind;
  readonly name: string;
  readonly tag: string | null;
  readonly km: string;
  readonly altitude: string | null;
  /** Ce que propose le point ; `null` quand ce n'est pas un ravitaillement. */
  readonly aid: string | null;
  readonly cutoff: string | null;
  readonly cutoffElapsed: string | null;
  readonly assistance: string | null;
}

/**
 * Les points du parcours, numérotés comme sur le profil. Un ravitaillement
 * dont l'organisation n'a pas détaillé le contenu le dit, sans rien supposer.
 */
export function pointRows(
  waypoints: readonly CourseWaypointRecord[],
  cutoffs: readonly RaceCutoffRecord[],
  aidItems: readonly AidStationItemRecord[],
  race: { readonly startDatetime: string; readonly timezone: string },
): readonly PointRow[] {
  return [...waypoints]
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map((waypoint, index) => {
      const cutoff = cutoffs.find((entry) => entry.raceWaypointId === waypoint.id) ?? null;
      const items = aidItems
        .filter((item) => item.waypointId === waypoint.id)
        .sort((left, right) => left.sortOrder - right.sortOrder)
        .map((item) => item.label);
      const typeLabel = AID_TYPE_LABELS[waypoint.waypointType] ?? null;
      const aid =
        items.length > 0
          ? items.join(', ')
          : typeLabel === null
            ? null
            : `${typeLabel}, contenu à venir`;

      return {
        id: waypoint.id,
        n: index + 1,
        kind: pointKind(waypoint),
        name: waypoint.name,
        tag: TAGS[waypoint.waypointType] ?? null,
        km: kmLabel(waypoint.distanceKm),
        altitude: waypoint.altitudeM === null ? null : metersLabel(waypoint.altitudeM),
        aid,
        cutoff: cutoff === null ? null : raceTimeLabel(cutoff.cutoffDatetime, race.timezone),
        cutoffElapsed:
          cutoff === null ? null : elapsedLabel(race.startDatetime, cutoff.cutoffDatetime),
        assistance: waypoint.assistanceAllowed ? 'Autorisée' : null,
      };
    });
}

/** « 9 points · 5 ravitaillements · 4 barrières horaires ». */
export function pointsSummary(rows: readonly PointRow[]): string {
  const plural = (count: number, one: string, many: string) =>
    `${String(count)} ${count > 1 ? many : one}`;
  const aid = rows.filter((row) => row.aid !== null).length;
  const cutoffs = rows.filter((row) => row.cutoff !== null).length;
  return [
    plural(rows.length, 'point', 'points'),
    ...(aid === 0 ? [] : [plural(aid, 'ravitaillement', 'ravitaillements')]),
    ...(cutoffs === 0 ? [] : [plural(cutoffs, 'barrière horaire', 'barrières horaires')]),
  ].join(' · ');
}

/** Une courbe tracée par chaque échantillon, et sa surface fermée sur la base. */
export interface ProfilePaths {
  readonly line: string;
  readonly fill: string;
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}

export function profilePaths(
  samples: readonly CourseProfileSample[],
  width: number,
  height: number,
  low: number,
  high: number,
): ProfilePaths {
  const total = samples.at(-1)?.distanceKm ?? 0;
  if (samples.length < 2 || total <= 0 || high <= low) return { line: '', fill: '' };

  const points = samples.map(
    (sample) =>
      `${String(round((sample.distanceKm / total) * width))} ${String(
        round((1 - (sample.elevationMeters - low) / (high - low)) * height),
      )}`,
  );
  const line = `M${points.join(' L')}`;
  return { line, fill: `${line} L${String(width)} ${String(height)} L0 ${String(height)} Z` };
}

/** La petite courbe d'une carte d'épreuve : sa forme seule, sans axe. */
export function sparkPaths(samples: readonly CourseProfileSample[]): ProfilePaths {
  const altitudes = samples.map((sample) => sample.elevationMeters);
  const low = Math.min(...altitudes);
  const high = Math.max(...altitudes);
  const span = Math.max(high - low, 1);
  return profilePaths(samples, 200, 52, low - span * 0.25, high + span * 0.12);
}

function altitudeAt(samples: readonly CourseProfileSample[], km: number): number {
  const after = samples.findIndex((sample) => sample.distanceKm >= km);
  if (after <= 0)
    return (samples[after === 0 ? 0 : samples.length - 1] as CourseProfileSample).elevationMeters;
  const left = samples[after - 1] as CourseProfileSample;
  const right = samples[after] as CourseProfileSample;
  const ratio = (km - left.distanceKm) / Math.max(right.distanceKm - left.distanceKm, 1e-9);
  return left.elevationMeters + ratio * (right.elevationMeters - left.elevationMeters);
}

function percent(ratio: number): string {
  return `${String(Math.round(Math.min(Math.max(ratio, 0), 1) * 10000) / 100)}%`;
}

export interface ProfileChart {
  readonly paths: ProfilePaths;
  /** Lignes de niveau, avec leur libellé quand le profil est ancré. */
  readonly grid: readonly {
    readonly y: number;
    readonly top: string;
    readonly label: string | null;
  }[];
  readonly ticks: readonly {
    readonly left: string;
    readonly label: string;
    readonly first: boolean;
  }[];
  readonly marks: readonly {
    readonly n: number;
    readonly kind: PointKind;
    readonly left: string;
    readonly top: string;
    readonly x: number;
    readonly y: number;
  }[];
  /** Les barrières en cours de route ; celle de l'arrivée est le temps limite. */
  readonly bars: readonly {
    readonly key: string;
    readonly time: string;
    readonly left: string;
    readonly x: number;
    readonly y: number;
    readonly low: boolean;
  }[];
  readonly minAltitude: number;
  readonly maxAltitude: number;
}

export const CHART_WIDTH = 1000;
export const CHART_HEIGHT = 300;

export function profileChart(
  samples: readonly CourseProfileSample[],
  anchored: boolean,
  rows: readonly PointRow[],
  waypoints: readonly CourseWaypointRecord[],
): ProfileChart | null {
  const total = samples.at(-1)?.distanceKm ?? 0;
  if (samples.length < 2 || total <= 0) return null;

  const altitudes = samples.map((sample) => sample.elevationMeters);
  const minAltitude = Math.min(...altitudes);
  const maxAltitude = Math.max(...altitudes);
  const span = Math.max(maxAltitude - minAltitude, 50);
  const low = minAltitude - span * 0.18;
  const high = maxAltitude + span * 0.1;
  const yOf = (altitude: number) => 1 - (altitude - low) / (high - low);

  const step = [50, 100, 200, 250, 500, 1000].find((candidate) => span / candidate <= 4) ?? 1000;
  const grid = [];
  for (let level = Math.ceil(minAltitude / step) * step; level <= maxAltitude; level += step) {
    grid.unshift({
      y: round(yOf(level) * CHART_HEIGHT),
      top: percent(yOf(level)),
      label: anchored ? metersLabel(level) : null,
    });
  }

  const tickStep = [1, 2, 5, 10, 20, 25, 50].find((candidate) => total / candidate <= 8) ?? 50;
  const ticks = [];
  for (let km = 0; km <= total - tickStep; km += tickStep) {
    ticks.push({ left: percent(km / total), label: String(km), first: km === 0 });
  }
  ticks.push({ left: '100%', label: kmLabel(total), first: false });

  const byId = new Map(waypoints.map((waypoint) => [waypoint.id, waypoint]));
  const marks = rows.flatMap((row) => {
    const waypoint = byId.get(row.id);
    if (waypoint === undefined) return [];
    const ratio = Math.min(waypoint.distanceKm / total, 1);
    const y = yOf(altitudeAt(samples, waypoint.distanceKm));
    return [
      {
        n: row.n,
        kind: row.kind,
        left: percent(ratio),
        top: percent(y),
        x: round(ratio * CHART_WIDTH),
        y: round(y * CHART_HEIGHT),
      },
    ];
  });

  const bars = rows
    .filter((row) => row.cutoff !== null && byId.get(row.id)?.waypointType !== 'finish')
    .flatMap((row, index) => {
      const mark = marks.find((entry) => entry.n === row.n);
      return mark === undefined
        ? []
        : [
            {
              key: row.id,
              time: row.cutoff as string,
              left: mark.left,
              x: mark.x,
              y: mark.y,
              low: index % 2 === 1,
            },
          ];
    });

  return {
    paths: profilePaths(samples, CHART_WIDTH, CHART_HEIGHT, low, high),
    grid,
    ticks,
    marks,
    bars,
    minAltitude,
    maxAltitude,
  };
}
