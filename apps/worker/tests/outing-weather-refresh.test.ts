import {
  WeatherProviderError,
  type HourlySeries,
  type SeriesRequest,
  type SeriesResponse,
} from '@pluka/weather';
import { describe, expect, it } from 'vitest';

import {
  handleOutingWeatherRefreshMessage,
  isOutingWeatherRefreshMessage,
} from '../src/jobs/outing-weather-refresh.js';
import { isWeatherRefreshMessage } from '../src/jobs/weather-refresh.js';
import type {
  QueueMessage,
  WeatherOuting,
  WeatherOutingRunRecord,
  WorkerPorts,
} from '../src/ports.js';

/**
 * Job `weather.refresh` d'une sortie — WEATHER_CONDITIONS §16, §19 à §21, §28
 * à §32, §90 ; 0124. Aucun réseau, aucune base : le fournisseur et le store
 * sont simulés.
 */

const NOW = new Date('2026-09-10T08:00:00.000Z');
const HOUR = 3600;
const USER = '11111111-1111-4111-8111-111111111111';

function point(id: string, kind: 'start' | 'water' | 'finish', km: number, hours: number | null) {
  return {
    id,
    source: 'outing_waypoint' as const,
    kind,
    label: id,
    distanceKm: km,
    latitude: 45.9 + km / 1000,
    longitude: 6.87,
    altitudeM: 900,
    elapsedSeconds: hours === null ? null : hours * HOUR,
    nextSegmentId: null,
  };
}

// Une sortie de 3 h, départ 08:00 à Paris dans deux jours, un point d'eau à 1 h.
const OUTING: WeatherOuting = {
  outingId: 'outing-1',
  userId: USER,
  linkedParticipantRaceId: null,
  startAt: '2026-09-12T06:00:00.000Z',
  durationSeconds: 3 * HOUR,
  timezone: 'Europe/Paris',
  geometryKey: 'outing:outing-1',
  points: [
    point('depart', 'start', 0, 0),
    point('eau', 'water', 10, 1),
    point('arrivee', 'finish', 30, 3),
  ],
};

function hourly(): HourlySeries {
  const first = Date.parse('2026-09-12T00:00:00.000Z') / 1000;
  const times = Array.from({ length: 24 }, (_, index) => first + index * HOUR);
  const fill = (value: number) => times.map(() => value);
  return {
    times,
    temperatureC: fill(11),
    apparentTemperatureC: fill(9),
    weatherCode: fill(3),
    windSpeedKmh: fill(12),
    windDirectionDeg: fill(250),
    precipitationProbabilityPct: fill(20),
    precipitationAmountMm: fill(0),
    windGustKmh: fill(28),
    providerElevationM: 880,
  };
}

interface Setup {
  readonly outing?: WeatherOuting | null;
  readonly entitled?: boolean;
  readonly unplaced?: boolean;
  readonly fail?: WeatherProviderError;
  readonly changed?: boolean;
}

function setup(options: Setup = {}) {
  const requests: SeriesRequest[] = [];
  const traced: (readonly number[])[] = [];
  const runs: { run: WeatherOutingRunRecord; points: number; nights: number }[] = [];
  const entitledFor: { id: string; linkedParticipantRaceId: string | null }[] = [];
  const logs: unknown[][] = [];
  const log = (...args: unknown[]) => void logs.push(args);

  const ports = {
    logger: { info: log, warn: log, error: log },
    weather: {
      now: () => NOW,
      identity: {
        provider: 'open-meteo',
        providerModel: 'best_match',
        providerConfigVersion: 'open-meteo-1.0.0',
        normalizerVersion: 'open-meteo-normalizer-1.0.0',
      },
      entitled: async () => {
        throw new Error('une sortie ne passe pas par le droit d’une course');
      },
      outingEntitled: async (
        _user: string,
        outing: { id: string; linkedParticipantRaceId: string | null },
      ) => {
        entitledFor.push(outing);
        return options.entitled ?? true;
      },
      provider: {
        async getSeries(request: SeriesRequest): Promise<SeriesResponse> {
          requests.push(request);
          if (options.fail !== undefined) throw options.fail;
          return {
            provider: 'open-meteo',
            providerModel: 'best_match',
            providerConfigVersion: 'open-meteo-1.0.0',
            normalizerVersion: 'open-meteo-normalizer-1.0.0',
            fetchedAt: NOW.toISOString(),
            windowStart: request.from,
            windowEnd: request.to,
            series: new Map(request.locations.map((location) => [location.key, hourly()])),
          };
        },
      },
      store: {
        racePlan: async () => {
          throw new Error('une sortie n’a pas de Plan de course');
        },
        outing: async () => (options.outing === undefined ? OUTING : options.outing),
        outingTracePositions: async (_id: string, distances: readonly number[]) => {
          traced.push(distances);
          return options.unplaced === true
            ? []
            : distances.map((distanceKm) => ({
                distanceKm,
                latitude: 45.9 + distanceKm / 1000,
                longitude: 6.88,
                altitudeM: 1150,
              }));
        },
        recordOutingRun: async (
          run: WeatherOutingRunRecord,
          points: readonly unknown[],
          nights: readonly unknown[],
        ) => {
          runs.push({ run, points: points.length, nights: nights.length });
          return options.changed === true ? null : 'run-9';
        },
      },
    },
  } as unknown as WorkerPorts;

  return { ports, requests, traced, runs, entitledFor };
}

function message(readCount = 1): QueueMessage {
  return { msgId: 9, readCount, payload: { outingId: 'outing-1', idempotencyKey: 'k' } };
}

describe('la prévision d’une sortie', () => {
  it('se reconnaît dans la file météo, sans se confondre avec celle d’une course', () => {
    expect(isOutingWeatherRefreshMessage(message())).toBe(true);
    expect(isWeatherRefreshMessage(message())).toBe(false);
    expect(isOutingWeatherRefreshMessage({ ...message(), payload: { racePlanId: 'plan-1' } })).toBe(
      false,
    );
  });

  it('place un point sur la trace, demande tous les points sur la durée, enregistre le run', async () => {
    const { ports, requests, traced, runs, entitledFor } = setup();

    await expect(handleOutingWeatherRefreshMessage(ports, message())).resolves.toEqual({
      kind: 'recorded',
      runId: 'run-9',
      completeness: 'complete',
      fetched: 4,
    });
    // Le droit se juge sur la sortie elle-même : l'une des deux incluses (04 §36).
    expect(entitledFor).toEqual([{ id: 'outing-1', linkedParticipantRaceId: null }]);
    // Deux heures entre le point d'eau et l'arrivée : un point au km 20.
    expect(traced).toEqual([[20]]);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.locations.map((location) => location.key)).toEqual([
      'wp-depart',
      'wp-eau',
      'weather-mid-seg-02-01',
      'wp-arrivee',
    ]);
    expect(requests[0]?.locations[2]).toMatchObject({ latitude: 45.92, elevationM: 1150 });
    // Une heure de marge autour de la sortie, pas sept jours.
    expect(requests[0]).toMatchObject({
      from: '2026-09-12T05:00:00.000Z',
      to: '2026-09-12T10:00:00.000Z',
    });
    expect(runs[0]).toMatchObject({
      points: 4,
      run: {
        outingId: 'outing-1',
        startAt: '2026-09-12T06:00:00.000Z',
        routePointsVersion: 'outing-route-points-1.0.0',
        completeness: 'complete',
        failureCode: null,
      },
    });
  });

  it('sans droit, hors fenêtre ou sans passages, le fournisseur n’est pas appelé', async () => {
    const cases: [Setup, string][] = [
      [{ entitled: false }, 'not_entitled'],
      [{ outing: { ...OUTING, startAt: '2026-09-30T06:00:00.000Z' } }, 'too_early'],
      [
        {
          outing: {
            ...OUTING,
            durationSeconds: null,
            points: OUTING.points.map((entry) => ({ ...entry, elapsedSeconds: null })),
          },
        },
        'no_passages',
      ],
      [{ outing: { ...OUTING, startAt: null } }, 'no_start'],
      [{ outing: null }, 'outing_missing'],
    ];
    for (const [options, reason] of cases) {
      const { ports, requests, runs } = setup(options);
      await expect(handleOutingWeatherRefreshMessage(ports, message())).resolves.toEqual({
        kind: 'skipped',
        reason,
      });
      expect(requests).toEqual([]);
      expect(runs).toEqual([]);
    }
  });

  it('un point que la trace ne sait pas placer est écarté, pas inventé (§21)', async () => {
    const { ports, requests, runs } = setup({ unplaced: true });

    await handleOutingWeatherRefreshMessage(ports, message());

    expect(requests[0]?.locations.map((location) => location.key)).toEqual([
      'wp-depart',
      'wp-eau',
      'wp-arrivee',
    ]);
    expect(runs[0]?.points).toBe(3);
  });

  it('une panne passagère se retente, puis s’enregistre comme un run échoué (§90)', async () => {
    const fail = new WeatherProviderError('timeout', 'lent');

    const first = setup({ fail });
    await expect(handleOutingWeatherRefreshMessage(first.ports, message(1))).resolves.toEqual({
      kind: 'retry',
      code: 'PROVIDER_TIMEOUT',
    });
    expect(first.runs).toEqual([]);

    const last = setup({ fail });
    await expect(handleOutingWeatherRefreshMessage(last.ports, message(3))).resolves.toEqual({
      kind: 'recorded',
      runId: 'run-9',
      completeness: 'failed',
      fetched: 0,
    });
    expect(last.runs[0]).toMatchObject({
      points: 0,
      run: { completeness: 'failed', failureCode: 'provider_timeout' },
    });
  });

  it('une sortie qui a changé d’heure pendant le calcul refuse le run', async () => {
    const { ports } = setup({ changed: true });

    await expect(handleOutingWeatherRefreshMessage(ports, message())).resolves.toEqual({
      kind: 'skipped',
      reason: 'outing_changed',
    });
  });
});
