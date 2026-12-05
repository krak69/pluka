import { describe, expect, it } from 'vitest';

import {
  actualMarginShares,
  backtestCutoff,
  backtestFlow,
  histogramOf,
  summarizeBacktest,
  type ForecastFlowInput,
} from '../src/index.js';

/** RACE_INTELLIGENCE §122, §123 — RI17. Données SIMULÉES. */

const T0 = Date.parse('2027-06-12T18:00:00Z');
const MIN = 60_000;

function at(minutes: number): number {
  return T0 + minutes * MIN;
}

/** 30 min : 10, 20, 10 passages prévus à partir de 18:00. */
const FORECAST: ForecastFlowInput = {
  raceWaypointId: 'p1',
  bucketMinutes: 30,
  modeledCount: 40,
  buckets: [
    { start: '2027-06-12T18:00:00.000Z', expectedCount: 10, lowerEstimate: 8, upperEstimate: 12 },
    { start: '2027-06-12T18:30:00.000Z', expectedCount: 20, lowerEstimate: 17, upperEstimate: 23 },
    { start: '2027-06-12T19:00:00.000Z', expectedCount: 10, lowerEstimate: 8, upperEstimate: 12 },
  ],
};

function passages(perBucket: readonly number[], offsetMinutes = 0): number[] {
  return perBucket.flatMap((count, bucket) =>
    Array.from({ length: count }, (_, index) => at(offsetMinutes + bucket * 30 + (index % 30))),
  );
}

describe('histogramme des passages réels', () => {
  it('compte par tranche de 5 min alignée, sans garder un seul instant', () => {
    const histogram = histogramOf([at(1), at(4), at(6), at(61)]);
    expect(histogram).toEqual({
      bucketMinutes: 5,
      passageCount: 4,
      buckets: [
        { start: '2027-06-12T18:00:00.000Z', count: 2 },
        { start: '2027-06-12T18:05:00.000Z', count: 1 },
        { start: '2027-06-12T19:00:00.000Z', count: 1 },
      ],
    });
  });

  it('ignore une valeur non finie', () => {
    expect(histogramOf([Number.NaN, at(0)]).passageCount).toBe(1);
  });
});

describe('backtest flux (§122)', () => {
  it('réel identique à la prévision : aucune erreur, plage couverte', () => {
    const result = backtestFlow(FORECAST, histogramOf(passages([10, 20, 10])))!;
    expect(result).toMatchObject({
      bucketCount: 3,
      forecastCount: 40,
      actualCount: 40,
      peakErrorMinutes: 0,
      peakVolumeError: 0,
      emdMinutes: 0,
      maeCount: 0,
      rangeCoveragePct: 100,
    });
  });

  it('réel décalé d’une tranche plus tard : pic en avance de 30 min, EMD 30 min', () => {
    const result = backtestFlow(FORECAST, histogramOf(passages([10, 20, 10], 30)))!;
    expect(result.bucketCount).toBe(4);
    expect(result.peakErrorMinutes).toBe(-30);
    expect(result.emdMinutes).toBe(30);
    // 18:00 prévu 10 / réel 0 ; 18:30 20/10 ; 19:00 10/20 ; 19:30 0/10.
    expect(result.maeCount).toBe(10);
    expect(result.rangeCoveragePct).toBe(0);
  });

  it('même forme, moitié du volume : forme exacte, plage manquée', () => {
    const result = backtestFlow(FORECAST, histogramOf(passages([5, 10, 5])))!;
    expect(result.emdMinutes).toBe(0);
    expect(result.peakVolumeError).toBe(10);
    expect(result.rangeCoveragePct).toBe(0);
  });

  it('rien à comparer : nul', () => {
    expect(backtestFlow(FORECAST, histogramOf([]))).toBeNull();
    expect(backtestFlow({ ...FORECAST, buckets: [] }, histogramOf([at(0)]))).toBeNull();
    expect(backtestFlow({ ...FORECAST, bucketMinutes: 7 }, histogramOf([at(0)]))).toBeNull();
  });

  it('même entrée, même résultat', () => {
    const actual = histogramOf(passages([7, 25, 9], 10));
    expect(backtestFlow(FORECAST, actual)).toEqual(backtestFlow(FORECAST, actual));
  });
});

describe('backtest barrière (§123)', () => {
  const cutoff = '2027-06-12T20:00:00Z';

  it('les tranches du moteur : > 60, 30–60, 0–30, au-delà', () => {
    const shares = actualMarginShares([at(0), at(45), at(75), at(100), at(125)], cutoff);
    expect(shares).toEqual({
      count: 5,
      pct: { comfortable: 40, watch: 20, critical: 20, beyond: 20 },
    });
  });

  it('l’écart le plus fort entre prévu et réel, en points', () => {
    const actual = actualMarginShares([at(0), at(45), at(75), at(100), at(125)], cutoff);
    const result = backtestCutoff(
      {
        raceCutoffId: 'c1',
        cutoffDatetime: cutoff,
        forecastPct: { comfortable: 70, watch: 20, critical: 10, beyond: 0 },
      },
      actual,
    )!;
    expect(result.maxAbsoluteErrorPct).toBe(30);
    expect(result.actualCount).toBe(5);
  });

  it('aucun passage : nul', () => {
    expect(
      backtestCutoff(
        {
          raceCutoffId: 'c1',
          cutoffDatetime: cutoff,
          forecastPct: { comfortable: 100, watch: 0, critical: 0, beyond: 0 },
        },
        actualMarginShares([], cutoff),
      ),
    ).toBeNull();
  });
});

describe('synthèse', () => {
  it('moyennes des points et des barrières, nulles sans mesure', () => {
    const flow = backtestFlow(FORECAST, histogramOf(passages([10, 20, 10], 30)))!;
    expect(summarizeBacktest([flow], [])).toEqual({
      waypointCount: 1,
      meanAbsolutePeakErrorMinutes: 30,
      meanEmdMinutes: 30,
      meanRangeCoveragePct: 0,
      cutoffCount: 0,
      meanMaxCutoffErrorPct: null,
    });
  });
});
