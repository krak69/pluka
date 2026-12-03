import { describe, expect, it } from 'vitest';

import {
  OPEN_METEO,
  WEATHER_ENGINE_V1,
  WEATHER_OUTING_ENGINE_V1,
  buildOutingRun,
  buildRaceRun,
  openMeteoSeriesQueries,
  seriesReusable,
  seriesWindow,
  type FetchedSeries,
  type HourlySeries,
} from '../src/index.js';
import { HOUR, point, timeline } from './fixtures.js';

/**
 * Les séries partagées et le run d'un coureur — WEATHER_CONDITIONS §28 à §34,
 * §55, §93, §94.
 */

const PROVIDER = {
  provider: OPEN_METEO.provider,
  providerModel: OPEN_METEO.model,
  providerConfigVersion: OPEN_METEO.providerConfigVersion,
  normalizerVersion: OPEN_METEO.normalizerVersion,
};

/** Une série horaire constante sur deux jours à partir de minuit UTC le 12 septembre. */
function hourly(temperature: number): HourlySeries {
  const first = Date.parse('2026-09-12T00:00:00.000Z') / 1000;
  const times = Array.from({ length: 48 }, (_, index) => first + index * HOUR);
  const fill = (value: number | null) => times.map(() => value);
  return {
    times,
    temperatureC: fill(temperature),
    apparentTemperatureC: fill(temperature - 3),
    weatherCode: fill(61),
    windSpeedKmh: fill(20),
    windDirectionDeg: fill(270),
    precipitationProbabilityPct: fill(70),
    precipitationAmountMm: fill(1.2),
    windGustKmh: fill(45),
    providerElevationM: 1500,
  };
}

describe('la fenêtre d’une course (§93)', () => {
  it('va d’une heure avant le départ à sept jours après, pour tous les rythmes', () => {
    expect(seriesWindow('2026-09-12T04:00:00.000Z', WEATHER_ENGINE_V1)).toEqual({
      from: '2026-09-12T03:00:00.000Z',
      to: '2026-09-19T04:00:00.000Z',
    });
  });

  it('s’arrête à l’horizon du fournisseur, et ne demande rien au-delà', () => {
    const now = new Date('2026-09-10T08:00:00.000Z');
    const location = { key: 'a', latitude: 46, longitude: 7, elevationM: 1000 };
    const [query] = openMeteoSeriesQueries(
      { locations: [location], from: '2026-09-12T03:00:00.000Z', to: '2026-09-30T00:00:00.000Z' },
      now,
    );

    expect(new URL(query?.url ?? '').searchParams.get('end_hour')).toBe('2026-09-25T23:00');
    expect(
      openMeteoSeriesQueries(
        { locations: [location], from: '2026-09-28T00:00:00.000Z', to: '2026-09-29T00:00:00.000Z' },
        now,
      ),
    ).toEqual([]);
  });
});

describe('une série en cache (§31, §32, §94)', () => {
  const place = { latitude: 45.900706, longitude: 4.672678, elevationM: 415 };
  const cached = { ...place, fetchedAt: '2026-09-10T08:00:00.000Z' };

  it('sert tant qu’elle est fraîche pour l’horizon, au même lieu', () => {
    expect(
      seriesReusable(cached, place, '2026-09-10T10:00:00.000Z', 'near', WEATHER_ENGINE_V1),
    ).toBe(true);
  });

  it('se redemande quand elle a vieilli, ou n’existe pas', () => {
    expect(
      seriesReusable(cached, place, '2026-09-10T11:30:00.000Z', 'near', WEATHER_ENGINE_V1),
    ).toBe(false);
    expect(seriesReusable(null, place, '2026-09-10T08:30:00.000Z', 'near', WEATHER_ENGINE_V1)).toBe(
      false,
    );
  });

  it('se redemande quand la trace a déplacé le point ou changé son altitude', () => {
    const now = '2026-09-10T08:30:00.000Z';
    expect(
      seriesReusable(cached, { ...place, latitude: 45.9012 }, now, 'near', WEATHER_ENGINE_V1),
    ).toBe(false);
    expect(
      seriesReusable(cached, { ...place, elevationM: 430 }, now, 'near', WEATHER_ENGINE_V1),
    ).toBe(false);
  });
});

describe('le run d’un coureur (§34)', () => {
  const line = timeline([
    point('depart', 0, 0, { kind: 'start' }),
    point('eau', 4, HOUR, { kind: 'water' }),
    point('ravito', 12, 2 * HOUR, { kind: 'aid_station' }),
    point('arrivee', 27, 4 * HOUR, { kind: 'finish', nextSegmentId: null }),
  ]);
  const series = new Map<string, FetchedSeries>([
    ['depart', { series: hourly(9), fetchedAt: '2026-09-10T08:00:00.000Z' }],
    ['ravito', { series: hourly(6), fetchedAt: '2026-09-10T08:05:00.000Z' }],
  ]);

  it('projette les séries sur les passages, sans appel au fournisseur', () => {
    const run = buildRaceRun(line, series, PROVIDER, WEATHER_ENGINE_V1);

    expect(run.points.map((entry) => entry.pointKey)).toEqual([
      'wp-depart',
      'wp-ravito',
      'wp-arrivee',
    ]);
    expect(run.points[1]).toMatchObject({
      raceWaypointId: 'ravito',
      plannedDatetime: '2026-09-12T06:00:00.000Z',
      temperatureC: 6,
      apparentTemperatureC: 3,
      weatherCode: 'rain',
      precipitationProbabilityPct: 70,
      windGustKmh: 45,
      fetchedAt: '2026-09-10T08:05:00.000Z',
      routeAltitudeM: 1012,
    });
  });

  it('un point sans série reste vide, et le run se dit partiel', () => {
    const run = buildRaceRun(line, series, PROVIDER, WEATHER_ENGINE_V1);

    expect(run.completeness).toBe('partial');
    expect(run.points[2]).toMatchObject({
      pointKey: 'wp-arrivee',
      temperatureC: null,
      weatherCode: null,
      fetchedAt: '2026-09-10T08:05:00.000Z',
    });
    expect(run.fetchedAt).toBe('2026-09-10T08:05:00.000Z');
  });

  it('sans aucune série, le run échoue', () => {
    const run = buildRaceRun(line, new Map(), PROVIDER, WEATHER_ENGINE_V1);

    expect(run.completeness).toBe('failed');
    expect(run.fetchedAt).toBeNull();
  });

  it('porte ses nuits, son snapshot minimal et une empreinte stable', () => {
    const run = buildRaceRun(line, series, PROVIDER, WEATHER_ENGINE_V1);

    // Départ 06:00 le 12 septembre dans les Alpes : le soleil se lève vers 07:05.
    expect(run.nights).toHaveLength(1);
    expect(run.nights[0]).toMatchObject({ fromStart: true, startPointKey: 'wp-depart' });
    const sunrise = Date.parse(run.nights[0]?.endDatetime ?? '');
    expect(sunrise).toBeGreaterThanOrEqual(Date.parse('2026-09-12T05:00:00.000Z'));
    expect(sunrise).toBeLessThanOrEqual(Date.parse('2026-09-12T05:15:00.000Z'));
    expect(run.inputSnapshot).toEqual({
      startAt: '2026-09-12T04:00:00.000Z',
      geometryKey: 'geometry-1',
      points: [
        { key: 'wp-depart', elapsedSeconds: 0 },
        { key: 'wp-ravito', elapsedSeconds: 2 * HOUR },
        { key: 'wp-arrivee', elapsedSeconds: 4 * HOUR },
      ],
    });
    expect(run.inputHash).toBe(
      buildRaceRun(line, new Map(), PROVIDER, WEATHER_ENGINE_V1).inputHash,
    );
  });

  it('un départ en plein jour n’a pas de nuit', () => {
    const day = { ...line, startAt: '2026-09-12T08:00:00.000Z' };

    expect(buildRaceRun(day, series, PROVIDER, WEATHER_ENGINE_V1).nights).toEqual([]);
  });
});

describe('le run d’une sortie (§16, §19 ; décision du 2026-12-03)', () => {
  const outingPoint = (
    id: string,
    distanceKm: number,
    elapsedSeconds: number,
    kind: 'start' | 'water' | 'finish',
  ) =>
    point(id, distanceKm, elapsedSeconds, { kind, source: 'outing_waypoint', nextSegmentId: null });
  // Une sortie de 3 h 30, un point d'eau à 1 h 15, départ 08:00 à Paris.
  const outing = timeline(
    [
      outingPoint('depart', 0, 0, 'start'),
      outingPoint('eau', 12, 75 * 60, 'water'),
      outingPoint('arrivee', 30, 3.5 * HOUR, 'finish'),
    ],
    {
      scope: 'outing',
      scopeId: 'outing-1',
      startAt: '2026-09-12T06:00:00.000Z',
      geometryKey: 'outing:outing-1',
    },
  );
  const onTrace = (latitude: number) => ({ latitude, longitude: 6.9, altitudeM: 1200 });
  const positions = new Map([
    ['weather-mid-seg-01-01', onTrace(45.91)],
    ['weather-mid-seg-02-01', onTrace(45.92)],
    ['weather-mid-seg-02-02', onTrace(45.93)],
  ]);
  const fetched = (temperature: number): FetchedSeries => ({
    series: hourly(temperature),
    fetchedAt: '2026-09-10T08:00:00.000Z',
  });

  it('prend tous ses points, eau comprise, et en pose un sur la trace environ chaque heure', () => {
    const run = buildOutingRun(outing, positions, new Map(), PROVIDER, WEATHER_OUTING_ENGINE_V1);

    expect(
      run.points.map((entry) => [entry.pointKey, entry.distanceKm, entry.plannedDatetime]),
    ).toEqual([
      ['wp-depart', 0, '2026-09-12T06:00:00.000Z'],
      // 1 h 15 jusqu'au point d'eau : un point au milieu.
      ['weather-mid-seg-01-01', 6, '2026-09-12T06:37:30.000Z'],
      ['wp-eau', 12, '2026-09-12T07:15:00.000Z'],
      // 2 h 15 jusqu'à l'arrivée : deux points, à intervalle régulier.
      ['weather-mid-seg-02-01', 18, '2026-09-12T08:00:00.000Z'],
      ['weather-mid-seg-02-02', 24, '2026-09-12T08:45:00.000Z'],
      ['wp-arrivee', 30, '2026-09-12T09:30:00.000Z'],
    ]);
    expect(run.points[2]).toMatchObject({
      sourceType: 'outing_waypoint',
      outingWaypointId: 'eau',
      raceWaypointId: null,
    });
    expect(run.points[3]).toMatchObject({
      sourceType: 'virtual_checkpoint',
      outingWaypointId: null,
      latitude: 45.92,
      routeAltitudeM: 1200,
    });
  });

  it('projette une série par clé de point, sans cache partagé', () => {
    const series = new Map(
      ['wp-depart', 'weather-mid-seg-01-01', 'wp-eau', 'weather-mid-seg-02-01'].map(
        (key, index) => [key, fetched(8 + index)] as const,
      ),
    );
    const run = buildOutingRun(outing, positions, series, PROVIDER, WEATHER_OUTING_ENGINE_V1);

    expect(run.points.map((entry) => entry.temperatureC)).toEqual([8, 9, 10, 11, null, null]);
    expect(run.completeness).toBe('partial');
  });

  it('un point que la trace n’a pas su placer est écarté, jamais inventé (§21)', () => {
    const partial = new Map(positions);
    partial.delete('weather-mid-seg-02-02');
    const run = buildOutingRun(outing, partial, new Map(), PROVIDER, WEATHER_OUTING_ENGINE_V1);

    expect(run.points.map((entry) => entry.pointKey)).not.toContain('weather-mid-seg-02-02');
    expect(run.issues).toContainEqual({
      kind: 'virtual_unresolved',
      pointKey: 'weather-mid-seg-02-02',
    });
  });

  it('une sortie de deux heures pile reçoit un point à l’heure', () => {
    const short = timeline(
      [outingPoint('depart', 0, 0, 'start'), outingPoint('arrivee', 18, 2 * HOUR, 'finish')],
      { scope: 'outing', scopeId: 'outing-2', startAt: '2026-09-12T06:00:00.000Z' },
    );
    const run = buildOutingRun(
      short,
      new Map([['weather-mid-seg-01-01', onTrace(45.95)]]),
      new Map(),
      PROVIDER,
      WEATHER_OUTING_ENGINE_V1,
    );

    expect(run.points.map((entry) => [entry.pointKey, entry.plannedDatetime])).toEqual([
      ['wp-depart', '2026-09-12T06:00:00.000Z'],
      ['weather-mid-seg-01-01', '2026-09-12T07:00:00.000Z'],
      ['wp-arrivee', '2026-09-12T08:00:00.000Z'],
    ]);
  });

  it('l’empreinte change avec la configuration des sorties et avec l’heure de départ', () => {
    const base = buildOutingRun(outing, positions, new Map(), PROVIDER, WEATHER_OUTING_ENGINE_V1);
    const later = buildOutingRun(
      { ...outing, startAt: '2026-09-12T07:00:00.000Z' },
      positions,
      new Map(),
      PROVIDER,
      WEATHER_OUTING_ENGINE_V1,
    );

    expect(later.inputHash).not.toBe(base.inputHash);
    expect(
      buildOutingRun(outing, positions, new Map(), PROVIDER, WEATHER_OUTING_ENGINE_V1).inputHash,
    ).toBe(base.inputHash);
  });
});
