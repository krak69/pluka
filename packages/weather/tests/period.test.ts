import { describe, expect, it } from 'vitest';

import {
  WEATHER_ENGINE_V1,
  mergePeriodSummaries,
  nightWindowsAt,
  summarizeSeriesPeriod,
  type HourlySeries,
} from '../src/index.js';

/**
 * Une Condition à un lieu fixe — RACE_INTELLIGENCE §84, §85, §89 (RI15).
 * Paris au solstice de juin : coucher 19:58 UTC, lever 03:47 UTC, à 2 min.
 */

const PARIS = { latitude: 48.8566, longitude: 2.3522 };
const TOLERANCE_MS = 2 * 60 * 1000;

function near(actual: string | undefined, expected: string): void {
  expect(Math.abs(Date.parse(actual ?? '') - Date.parse(expected))).toBeLessThanOrEqual(
    TOLERANCE_MS,
  );
}

describe('les nuits à un lieu fixe', () => {
  it('une nuit entière, du coucher au lever', () => {
    const nights = nightWindowsAt(
      PARIS,
      '2026-06-21T12:00:00.000Z',
      '2026-06-22T12:00:00.000Z',
      WEATHER_ENGINE_V1,
    );
    expect(nights).toHaveLength(1);
    near(nights[0]?.startDatetime, '2026-06-21T19:58:00.000Z');
    near(nights[0]?.endDatetime, '2026-06-22T03:47:00.000Z');
  });

  it('coupée aux bornes, et plusieurs nuits sur plusieurs jours', () => {
    const nights = nightWindowsAt(
      PARIS,
      '2026-06-21T22:00:00.000Z',
      '2026-06-23T12:00:00.000Z',
      WEATHER_ENGINE_V1,
    );
    expect(nights).toHaveLength(2);
    expect(nights[0]?.startDatetime).toBe('2026-06-21T22:00:00.000Z');
    near(nights[1]?.startDatetime, '2026-06-22T19:58:00.000Z');
  });

  it('une fenêtre vide ou inversée : aucune nuit', () => {
    expect(
      nightWindowsAt(PARIS, '2026-06-21T12:00:00Z', '2026-06-21T12:00:00Z', WEATHER_ENGINE_V1),
    ).toEqual([]);
    expect(
      nightWindowsAt(PARIS, '2026-06-22T12:00:00Z', '2026-06-21T12:00:00Z', WEATHER_ENGINE_V1),
    ).toEqual([]);
  });
});

describe('le résumé d’une période', () => {
  const base = Date.parse('2026-06-21T20:00:00.000Z') / 1000;
  const series: HourlySeries = {
    times: [0, 1, 2, 3, 4].map((hour) => base + hour * 3600),
    temperatureC: [8.04, 6, 4.5, 3.2, 5],
    apparentTemperatureC: [6, 3, null, 0.4, 2],
    weatherCode: [0, 0, 61, 61, 0],
    windSpeedKmh: [10, 22, 18, 12, 9],
    windDirectionDeg: [270, 270, 280, 290, 300],
    precipitationProbabilityPct: [5, 20, 60, 40, 10],
    precipitationAmountMm: [0, 0.2, 1.1, 0.4, 0],
    windGustKmh: [null, 35, 41, null, 20],
    providerElevationM: 120,
  };

  it('les faits de la période, sans interprétation', () => {
    // 21:40 → 23:30 : les heures de 21:00, 22:00 et 23:00.
    expect(
      summarizeSeriesPeriod(series, '2026-06-21T21:40:00.000Z', '2026-06-21T23:30:00.000Z'),
    ).toEqual({
      temperatureMinC: 3.2,
      temperatureMaxC: 6,
      apparentTemperatureMinC: 0.4,
      windMaxKmh: 22,
      gustMaxKmh: 41,
      precipitationMm: 1.7,
      precipitationProbabilityMaxPct: 60,
      hours: 3,
    });
  });

  it('une période hors de la série : rien d’inventé', () => {
    expect(
      summarizeSeriesPeriod(series, '2026-06-25T00:00:00.000Z', '2026-06-25T06:00:00.000Z'),
    ).toEqual({
      temperatureMinC: null,
      temperatureMaxC: null,
      apparentTemperatureMinC: null,
      windMaxKmh: null,
      gustMaxKmh: null,
      precipitationMm: null,
      precipitationProbabilityMaxPct: null,
      hours: 0,
    });
  });
});

describe('les faits d’un tronçon', () => {
  const base = {
    temperatureMinC: 4,
    temperatureMaxC: 8,
    apparentTemperatureMinC: 1,
    windMaxKmh: 20,
    gustMaxKmh: 35,
    precipitationMm: 1.2,
    precipitationProbabilityMaxPct: 40,
    hours: 9,
  };

  it('les extrêmes des deux extrémités, jamais la somme des pluies', () => {
    expect(
      mergePeriodSummaries(base, {
        ...base,
        temperatureMinC: 1,
        temperatureMaxC: 5,
        windMaxKmh: 30,
        precipitationMm: 0.8,
        hours: 8,
      }),
    ).toEqual({ ...base, temperatureMinC: 1, windMaxKmh: 30, hours: 8 });
  });

  it('une valeur absente à une extrémité reste absente', () => {
    const merged = mergePeriodSummaries(base, { ...base, gustMaxKmh: null });
    expect(merged.gustMaxKmh).toBeNull();
    expect(merged.windMaxKmh).toBe(20);
  });
});
