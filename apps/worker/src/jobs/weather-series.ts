import {
  seriesReusable,
  type FetchedSeries,
  type WeatherEngineConfig,
  type WeatherHorizon,
} from '@pluka/weather';

import type { WeatherPorts } from '../ports.js';

/**
 * Les séries partagées des points d'une course — WEATHER_CONDITIONS §31, §32,
 * §92 à §94 ; 0113.
 *
 * Une série par point de course, partagée entre coureurs et Race
 * Intelligence : seules celles trop anciennes pour l'horizon, ou dont le
 * point a bougé, sont redemandées au fournisseur. Une panne du fournisseur
 * remonte telle quelle (`WeatherProviderError`) : chaque job décide s'il
 * retente, enregistre un échec ou continue sans météo.
 */

export interface SeriesPoint {
  readonly raceWaypointId: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly elevationM: number | null;
}

export interface SharedSeries {
  readonly series: ReadonlyMap<string, FetchedSeries>;
  /** Les points redemandés au fournisseur. */
  readonly fetched: number;
}

export async function loadSharedSeries(
  weather: WeatherPorts,
  points: readonly SeriesPoint[],
  window: { readonly from: string; readonly to: string },
  horizon: WeatherHorizon,
  now: string,
  config: WeatherEngineConfig,
): Promise<SharedSeries> {
  const cached = new Map(
    (
      await weather.store.series(
        points.map((point) => point.raceWaypointId),
        weather.identity.providerConfigVersion,
      )
    ).map((row) => [row.raceWaypointId, row]),
  );
  const series = new Map<string, FetchedSeries>();
  const stale = points.filter((point) => {
    const row = cached.get(point.raceWaypointId) ?? null;
    if (row !== null && seriesReusable(row, point, now, horizon, config)) {
      series.set(point.raceWaypointId, { series: row.series, fetchedAt: row.fetchedAt });
      return false;
    }
    return true;
  });
  if (stale.length === 0) return { series, fetched: 0 };

  const response = await weather.provider.getSeries({
    locations: stale.map((point) => ({
      key: point.raceWaypointId,
      latitude: point.latitude,
      longitude: point.longitude,
      elevationM: point.elevationM,
    })),
    ...window,
  });
  const fresh = stale.flatMap((point) => {
    const found = response.series.get(point.raceWaypointId);
    if (found === undefined || response.windowStart === null || response.windowEnd === null) {
      return [];
    }
    series.set(point.raceWaypointId, { series: found, fetchedAt: response.fetchedAt });
    return [
      {
        raceWaypointId: point.raceWaypointId,
        latitude: point.latitude,
        longitude: point.longitude,
        elevationM: point.elevationM,
        windowStart: response.windowStart,
        windowEnd: response.windowEnd,
        fetchedAt: response.fetchedAt,
        providerModel: response.providerModel,
        series: found,
        provider: response.provider,
        providerConfigVersion: response.providerConfigVersion,
      },
    ];
  });
  if (fresh.length > 0) await weather.store.saveSeries(fresh);
  return { series, fetched: stale.length };
}
