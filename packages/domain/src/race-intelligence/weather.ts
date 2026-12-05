import type {
  RaceIntelligenceConfig,
  RaceIntelligenceInput,
  WeatherConditionInput,
  WeatherSegmentConditionInput,
} from '@pluka/race-intelligence';
import {
  WINDOW_DAYS,
  daysToStart,
  horizonOf,
  localDate,
  mergePeriodSummaries,
  nightWindowsAt,
  seriesWindow,
  summarizeSeriesPeriod,
  type HourlySeries,
  type WeatherEngineConfig,
  type WeatherHorizon,
} from '@pluka/weather';

import type { RaceWaypointPlace } from './input.js';

/**
 * RI15 — les Conditions d'une course pour Race Intelligence :
 * RACE_INTELLIGENCE §83, §84, §89, §156 ; WEATHER_CONDITIONS §38, §44.
 *
 * Décisions du 2026-12-05 (bêta) :
 * - seule la **nuit** est une Condition : elle se calcule par l'astronomie,
 *   sans seuil. Chaleur, froid, vent et pluie attendent une
 *   `ConditionDetectionConfig` calibrée (WEATHER_CONDITIONS §38) ;
 * - chaque nuit porte les faits de la prévision sur sa durée (§89), tirés du
 *   cache technique partagé par point de course — jamais d'un run personnel
 *   (§84) ;
 * - rien avant J-14, rien après le départ (§83) ; une nuit sans prévision
 *   n'est pas exposée (§156 : « forecast Race exploitable »).
 * - §87, §88 (flag `weather_b2b_segment_exposure`) : la nuit d'un tronçon se
 *   calcule au milieu de ses deux extrémités ; ses faits réunissent ceux des
 *   deux points, avec la date de la prévision la plus ancienne.
 */

export interface RaceIntelligenceWeatherPoint extends RaceWaypointPlace {
  readonly raceWaypointId: string;
}

/** Un tronçon dont les deux extrémités sont situées. */
export interface RaceIntelligenceWeatherSegment {
  readonly raceSegmentId: string;
  readonly fromWaypointId: string;
  readonly toWaypointId: string;
  /** Le milieu des deux extrémités, où se calcule la nuit du tronçon. */
  readonly middle: RaceWaypointPlace;
}

export type RaceIntelligenceWeatherPlan =
  | {
      readonly kind: 'ready';
      readonly horizon: WeatherHorizon;
      /** La fenêtre des séries : celle des Conditions du coureur. */
      readonly window: { readonly from: string; readonly to: string };
      /** Les points dont il faut une série : points de flux et extrémités de tronçon. */
      readonly points: readonly RaceIntelligenceWeatherPoint[];
      /** Vide tant que l'exposition par tronçon est coupée. */
      readonly segments: readonly RaceIntelligenceWeatherSegment[];
    }
  | { readonly kind: 'skipped'; readonly reason: 'outside_window' | 'no_points' };

/** Le départ le plus tôt de la course : vague ou course. */
function earliestStart(input: RaceIntelligenceInput): string {
  let earliest = input.race.startDatetime;
  for (const wave of input.race.waves) {
    if (Date.parse(wave.startDatetime) < Date.parse(earliest)) earliest = wave.startDatetime;
  }
  return earliest;
}

export function raceIntelligenceWeatherPlanOf(
  input: RaceIntelligenceInput,
  places: ReadonlyMap<string, RaceWaypointPlace>,
  now: string,
  config: RaceIntelligenceConfig,
  weatherConfig: WeatherEngineConfig,
  options: { readonly segments: boolean } = { segments: false },
): RaceIntelligenceWeatherPlan {
  const { race } = input;
  const days = daysToStart(now, localDate(race.startDatetime, race.timezone), race.timezone);
  // AGENTS §17 : strictement 0 <= jours <= 14.
  if (!(days >= 0 && days <= WINDOW_DAYS)) return { kind: 'skipped', reason: 'outside_window' };

  // Les points qui peuvent porter un flux (§75) ou une barrière ; le moteur
  // ne gardera que ceux dont le flux existe.
  const types = new Set<string>(config.flow.waypointTypes);
  const withCutoff = new Set(race.cutoffs.map((cutoff) => cutoff.raceWaypointId));
  const timed = new Set(
    race.waypoints
      .filter(
        (waypoint) =>
          waypoint.type !== 'start' && (types.has(waypoint.type) || withCutoff.has(waypoint.id)),
      )
      .map((waypoint) => waypoint.id),
  );
  const starts = new Set(
    race.waypoints.filter((waypoint) => waypoint.type === 'start').map((waypoint) => waypoint.id),
  );

  // §87 : un tronçon entre deux points dont le passage peut être estimé —
  // le départ en entrée, un point de flux ou de barrière en sortie.
  const segments = options.segments
    ? (race.segments ?? []).flatMap((segment) => {
        const from = places.get(segment.fromWaypointId);
        const to = places.get(segment.toWaypointId);
        const entryTimed = timed.has(segment.fromWaypointId) || starts.has(segment.fromWaypointId);
        if (from === undefined || to === undefined || !entryTimed) return [];
        if (!timed.has(segment.toWaypointId)) return [];
        return [
          {
            raceSegmentId: segment.id,
            fromWaypointId: segment.fromWaypointId,
            toWaypointId: segment.toWaypointId,
            middle: {
              latitude: (from.latitude + to.latitude) / 2,
              longitude: (from.longitude + to.longitude) / 2,
              elevationM:
                from.elevationM === null || to.elevationM === null
                  ? null
                  : Math.round((from.elevationM + to.elevationM) / 2),
            },
          },
        ];
      })
    : [];
  const segmentEnds = new Set(
    segments.flatMap((segment) => [segment.fromWaypointId, segment.toWaypointId]),
  );

  const points = race.waypoints
    .filter((waypoint) => timed.has(waypoint.id) || segmentEnds.has(waypoint.id))
    .flatMap((waypoint) => {
      const place = places.get(waypoint.id);
      return place === undefined ? [] : [{ raceWaypointId: waypoint.id, ...place }];
    })
    .sort((left, right) => (left.raceWaypointId < right.raceWaypointId ? -1 : 1));
  if (points.length === 0) return { kind: 'skipped', reason: 'no_points' };

  return {
    kind: 'ready',
    horizon: horizonOf(days),
    window: seriesWindow(earliestStart(input), weatherConfig),
    points,
    segments: [...segments].sort((left, right) =>
      left.raceSegmentId < right.raceSegmentId ? -1 : 1,
    ),
  };
}

export interface RaceIntelligenceSeries {
  readonly series: HourlySeries;
  readonly fetchedAt: string;
}

/** Les nuits de chaque point, avec les faits de leur prévision. */
export function raceIntelligenceWeatherConditionsOf(
  plan: Extract<RaceIntelligenceWeatherPlan, { kind: 'ready' }>,
  series: ReadonlyMap<string, RaceIntelligenceSeries>,
  provider: string,
  weatherConfig: WeatherEngineConfig,
): WeatherConditionInput[] {
  const conditions: WeatherConditionInput[] = [];
  for (const point of plan.points) {
    const found = series.get(point.raceWaypointId);
    if (found === undefined) continue;
    for (const night of nightWindowsAt(point, plan.window.from, plan.window.to, weatherConfig)) {
      const summary = summarizeSeriesPeriod(found.series, night.startDatetime, night.endDatetime);
      if (summary.hours === 0) continue;
      conditions.push({
        raceWaypointId: point.raceWaypointId,
        conditionType: 'night',
        startDatetime: night.startDatetime,
        endDatetime: night.endDatetime,
        provider,
        providerUpdatedAt: found.fetchedAt,
        summary,
      });
    }
  }
  return conditions;
}

/**
 * Les nuits de chaque tronçon (§87), avec les faits réunis de ses deux
 * extrémités. Un tronçon dont un bout n'a pas de série n'est pas exposé.
 */
export function raceIntelligenceSegmentConditionsOf(
  plan: Extract<RaceIntelligenceWeatherPlan, { kind: 'ready' }>,
  series: ReadonlyMap<string, RaceIntelligenceSeries>,
  provider: string,
  weatherConfig: WeatherEngineConfig,
): WeatherSegmentConditionInput[] {
  const conditions: WeatherSegmentConditionInput[] = [];
  for (const segment of plan.segments) {
    const entry = series.get(segment.fromWaypointId);
    const exit = series.get(segment.toWaypointId);
    if (entry === undefined || exit === undefined) continue;
    // L'âge d'une prévision réunie est celui de la plus ancienne.
    const providerUpdatedAt =
      Date.parse(entry.fetchedAt) <= Date.parse(exit.fetchedAt) ? entry.fetchedAt : exit.fetchedAt;
    for (const night of nightWindowsAt(
      segment.middle,
      plan.window.from,
      plan.window.to,
      weatherConfig,
    )) {
      const summary = mergePeriodSummaries(
        summarizeSeriesPeriod(entry.series, night.startDatetime, night.endDatetime),
        summarizeSeriesPeriod(exit.series, night.startDatetime, night.endDatetime),
      );
      if (summary.hours === 0) continue;
      conditions.push({
        raceSegmentId: segment.raceSegmentId,
        conditionType: 'night',
        startDatetime: night.startDatetime,
        endDatetime: night.endDatetime,
        provider,
        providerUpdatedAt,
        summary,
      });
    }
  }
  return conditions;
}

export type RaceIntelligenceWeatherWindow =
  | { readonly kind: 'open' }
  | { readonly kind: 'not_yet'; readonly opensOn: string }
  | { readonly kind: 'past' };

/**
 * Où en est la fenêtre J-14 d'une course (§83), pour dire à l'organisation
 * quand les Conditions apparaîtront — jamais de tendance avant.
 */
export function raceIntelligenceWeatherWindow(
  raceStart: string,
  timezone: string,
  now: string,
): RaceIntelligenceWeatherWindow {
  const startDate = localDate(raceStart, timezone);
  const days = daysToStart(now, startDate, timezone);
  if (days < 0) return { kind: 'past' };
  if (days <= WINDOW_DAYS) return { kind: 'open' };
  const [year, month, day] = startDate.split('-').map(Number);
  const opensOn = new Date(Date.UTC(year ?? 0, (month ?? 1) - 1, (day ?? 1) - WINDOW_DAYS))
    .toISOString()
    .slice(0, 10);
  return { kind: 'not_yet', opensOn };
}
