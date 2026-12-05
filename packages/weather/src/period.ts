import { nightPeriods } from './astronomy.js';
import type { WeatherEngineConfig } from './config.js';
import type { HourlySeries, WeatherRoutePoint } from './contracts.js';

/**
 * Une Condition à un lieu fixe — pour l'organisation (RACE_INTELLIGENCE
 * §84, §85, §89).
 *
 * Le coureur lit ses Conditions sur ses propres heures de passage ; Race
 * Intelligence regarde un point de la course pendant toute la fenêtre où le
 * peloton peut y passer. Rien ici ne dépend d'un coureur.
 */

export interface FixedPlace {
  readonly latitude: number;
  readonly longitude: number;
}

export interface NightWindow {
  readonly startDatetime: string;
  readonly endDatetime: string;
}

/**
 * Les nuits à un lieu fixe entre `from` et `to`, coupées aux bornes. Même
 * algorithme et même convention que la Nuit du coureur (§44 à §49).
 */
export function nightWindowsAt(
  place: FixedPlace,
  from: string,
  to: string,
  config: WeatherEngineConfig,
): readonly NightWindow[] {
  const span = Math.floor((Date.parse(to) - Date.parse(from)) / 1000);
  if (!Number.isFinite(span) || span <= 0) return [];
  const point = (key: string, elapsedSeconds: number): WeatherRoutePoint => ({
    pointKey: key,
    sourceType: 'race_waypoint',
    raceWaypointId: null,
    outingWaypointId: null,
    virtualSegmentId: null,
    label: key,
    distanceKm: 0,
    latitude: place.latitude,
    longitude: place.longitude,
    routeAltitudeM: null,
    plannedDatetime: new Date(Date.parse(from) + elapsedSeconds * 1000).toISOString(),
    elapsedSeconds,
  });
  return nightPeriods(from, [point('from', 0), point('to', span)], config).map((night) => ({
    startDatetime: night.startDatetime,
    endDatetime: night.endDatetime,
  }));
}

/**
 * Les faits d'une prévision sur une période (§89) : extrêmes, cumul de pluie,
 * probabilité la plus haute. Aucun seuil, aucune interprétation : « froid »
 * ou « vent fort » attendent une `ConditionDetectionConfig` calibrée
 * (WEATHER_CONDITIONS §38). Une valeur que le fournisseur ne donne pas reste
 * nulle (AGENTS §38).
 */
export interface WeatherPeriodSummary {
  readonly temperatureMinC: number | null;
  readonly temperatureMaxC: number | null;
  readonly apparentTemperatureMinC: number | null;
  readonly windMaxKmh: number | null;
  readonly gustMaxKmh: number | null;
  readonly precipitationMm: number | null;
  readonly precipitationProbabilityMaxPct: number | null;
  /** Les heures de prévision lues ; zéro, la période n'est pas couverte. */
  readonly hours: number;
}

function present(values: readonly (number | null | undefined)[]): number[] {
  return values.filter((value): value is number => typeof value === 'number');
}

function tenth(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Les heures de prévision qui recouvrent `[from, to[` : une nuit qui
 * commence à 21:40 lit aussi l'heure de 21:00.
 */
export function summarizeSeriesPeriod(
  series: HourlySeries,
  from: string,
  to: string,
): WeatherPeriodSummary {
  const start = Date.parse(from) / 1000;
  const end = Date.parse(to) / 1000;
  const indexes: number[] = [];
  series.times.forEach((time, index) => {
    if (time < end && time + 3600 > start) indexes.push(index);
  });
  const pick = (values: readonly (number | null)[]) => present(indexes.map((i) => values[i]));
  const min = (values: number[]) => (values.length === 0 ? null : tenth(Math.min(...values)));
  const max = (values: number[]) => (values.length === 0 ? null : tenth(Math.max(...values)));
  const rain = pick(series.precipitationAmountMm);
  return {
    temperatureMinC: min(pick(series.temperatureC)),
    temperatureMaxC: max(pick(series.temperatureC)),
    apparentTemperatureMinC: min(pick(series.apparentTemperatureC)),
    windMaxKmh: max(pick(series.windSpeedKmh)),
    gustMaxKmh: max(pick(series.windGustKmh)),
    precipitationMm: rain.length === 0 ? null : tenth(rain.reduce((sum, value) => sum + value, 0)),
    precipitationProbabilityMaxPct: max(pick(series.precipitationProbabilityPct)),
    hours: indexes.length,
  };
}

/**
 * Les faits d'un tronçon (RACE_INTELLIGENCE §87, §89) : ceux de ses deux
 * extrémités réunis — la température la plus basse et la plus haute, le vent
 * le plus fort, le cumul de pluie le plus élevé des deux points (jamais leur
 * somme). Une valeur absente à une extrémité reste nulle : un extrême lu à
 * un seul point ne dirait pas celui du tronçon (AGENTS §38).
 */
export function mergePeriodSummaries(
  first: WeatherPeriodSummary,
  second: WeatherPeriodSummary,
): WeatherPeriodSummary {
  const both = (
    left: number | null,
    right: number | null,
    pick: (a: number, b: number) => number,
  ): number | null => (left === null || right === null ? null : pick(left, right));
  return {
    temperatureMinC: both(first.temperatureMinC, second.temperatureMinC, Math.min),
    temperatureMaxC: both(first.temperatureMaxC, second.temperatureMaxC, Math.max),
    apparentTemperatureMinC: both(
      first.apparentTemperatureMinC,
      second.apparentTemperatureMinC,
      Math.min,
    ),
    windMaxKmh: both(first.windMaxKmh, second.windMaxKmh, Math.max),
    gustMaxKmh: both(first.gustMaxKmh, second.gustMaxKmh, Math.max),
    precipitationMm: both(first.precipitationMm, second.precipitationMm, Math.max),
    precipitationProbabilityMaxPct: both(
      first.precipitationProbabilityMaxPct,
      second.precipitationProbabilityMaxPct,
      Math.max,
    ),
    // Les heures lues aux deux points : la couverture la plus courte.
    hours: Math.min(first.hours, second.hours),
  };
}
