import type {
  RaceIntelligenceConfig,
  RaceIntelligenceInput,
  WeatherConditionInput,
} from '@pluka/race-intelligence';
import {
  WINDOW_DAYS,
  daysToStart,
  horizonOf,
  localDate,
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
 */

export interface RaceIntelligenceWeatherPoint extends RaceWaypointPlace {
  readonly raceWaypointId: string;
}

export type RaceIntelligenceWeatherPlan =
  | {
      readonly kind: 'ready';
      readonly horizon: WeatherHorizon;
      /** La fenêtre des séries : celle des Conditions du coureur. */
      readonly window: { readonly from: string; readonly to: string };
      readonly points: readonly RaceIntelligenceWeatherPoint[];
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
): RaceIntelligenceWeatherPlan {
  const { race } = input;
  const days = daysToStart(now, localDate(race.startDatetime, race.timezone), race.timezone);
  // AGENTS §17 : strictement 0 <= jours <= 14.
  if (!(days >= 0 && days <= WINDOW_DAYS)) return { kind: 'skipped', reason: 'outside_window' };

  // Les points qui peuvent porter un flux (§75) ou une barrière ; le moteur
  // ne gardera que ceux dont le flux existe.
  const types = new Set<string>(config.flow.waypointTypes);
  const withCutoff = new Set(race.cutoffs.map((cutoff) => cutoff.raceWaypointId));
  const points = race.waypoints
    .filter(
      (waypoint) =>
        waypoint.type !== 'start' && (types.has(waypoint.type) || withCutoff.has(waypoint.id)),
    )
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
