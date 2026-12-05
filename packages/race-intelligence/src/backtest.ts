import { pct, round2 } from './math.js';

/**
 * Backtest pilote — RACE_INTELLIGENCE §120 à §123, §132 (RI17).
 *
 * Confronte la dernière prévision calculée avant le départ aux passages réels,
 * importés après la course. Ne lit que des agrégats : un histogramme de
 * passages par point, jamais un coureur. Les mesures sont celles que §122
 * propose ; leurs seuils d'acceptation restent une décision de calibration
 * (§127.6, RI18) et n'existent pas ici.
 */

export const RACE_INTELLIGENCE_BACKTEST_VERSION = 'ri-backtest-v1';

/** Grain des passages réels persistés : il se regroupe en tranches de 30 min. */
export const ACTUAL_BUCKET_MINUTES = 5;

export interface ActualHistogram {
  readonly bucketMinutes: number;
  /** Tranches non vides, alignées sur l'époque comme celles du moteur. */
  readonly buckets: readonly { readonly start: string; readonly count: number }[];
  readonly passageCount: number;
}

export interface ForecastFlowInput {
  readonly raceWaypointId: string;
  readonly bucketMinutes: number;
  readonly modeledCount: number;
  readonly buckets: readonly {
    readonly start: string;
    readonly expectedCount: number;
    readonly lowerEstimate: number;
    readonly upperEstimate: number;
  }[];
}

export interface FlowBacktest {
  readonly raceWaypointId: string;
  readonly bucketMinutes: number;
  readonly bucketCount: number;
  readonly modeledCount: number;
  readonly forecastCount: number;
  readonly actualCount: number;
  /** Pic prévu moins pic réel, en minutes : positif, la prévision est en retard. */
  readonly peakErrorMinutes: number;
  /** Volume de la tranche du pic prévu moins celui du pic réel. */
  readonly peakVolumeError: number;
  /** Distance de Wasserstein entre les deux formes, chacune ramenée à 1. */
  readonly emdMinutes: number;
  /** Écart absolu moyen par tranche, en passages. */
  readonly maeCount: number;
  /** Part des tranches où le réel tombe dans la plage modèle (§60). */
  readonly rangeCoveragePct: number;
}

export type MarginShares = Readonly<
  Record<'comfortable' | 'watch' | 'critical' | 'beyond', number>
>;

export interface ForecastCutoffInput {
  readonly raceCutoffId: string;
  readonly cutoffDatetime: string;
  /** Parts prévues, en pourcentage du groupe modélisé. */
  readonly forecastPct: MarginShares;
}

export interface CutoffBacktest {
  readonly raceCutoffId: string;
  readonly actualCount: number;
  readonly forecastPct: MarginShares;
  /** Parts réelles parmi les passages observés au point. */
  readonly actualPct: MarginShares;
  /** Plus grand écart absolu entre les deux, en points. */
  readonly maxAbsoluteErrorPct: number;
}

export interface BacktestSummary {
  readonly waypointCount: number;
  readonly meanAbsolutePeakErrorMinutes: number | null;
  readonly meanEmdMinutes: number | null;
  readonly meanRangeCoveragePct: number | null;
  readonly cutoffCount: number;
  readonly meanMaxCutoffErrorPct: number | null;
}

const MINUTE_MS = 60_000;

function floorTo(ms: number, stepMs: number): number {
  return Math.floor(ms / stepMs) * stepMs;
}

/** Les instants de passage d'un point, réduits à leur histogramme. */
export function histogramOf(
  instantsMs: readonly number[],
  bucketMinutes: number = ACTUAL_BUCKET_MINUTES,
): ActualHistogram {
  const stepMs = bucketMinutes * MINUTE_MS;
  const counts = new Map<number, number>();
  for (const instant of instantsMs) {
    if (!Number.isFinite(instant)) continue;
    const start = floorTo(instant, stepMs);
    counts.set(start, (counts.get(start) ?? 0) + 1);
  }
  const starts = [...counts.keys()].sort((left, right) => left - right);
  return {
    bucketMinutes,
    buckets: starts.map((start) => ({
      start: new Date(start).toISOString(),
      count: counts.get(start) as number,
    })),
    passageCount: starts.reduce((sum, start) => sum + (counts.get(start) as number), 0),
  };
}

function peakOf(grid: readonly number[], values: readonly number[]): number {
  let best = 0;
  for (let index = 1; index < values.length; index += 1) {
    if ((values[index] as number) > (values[best] as number)) best = index;
  }
  return grid[best] as number;
}

/**
 * Une prévision de flux face au réel, sur la grille de la prévision. Nul si
 * l'un des deux est vide, ou si les grains ne se regroupent pas exactement.
 */
export function backtestFlow(
  forecast: ForecastFlowInput,
  actual: ActualHistogram,
): FlowBacktest | null {
  if (forecast.buckets.length === 0 || actual.passageCount === 0) return null;
  if (forecast.bucketMinutes % actual.bucketMinutes !== 0) return null;
  const stepMs = forecast.bucketMinutes * MINUTE_MS;

  const forecastAt = new Map<number, ForecastFlowInput['buckets'][number]>();
  for (const bucket of forecast.buckets) forecastAt.set(Date.parse(bucket.start), bucket);
  const actualAt = new Map<number, number>();
  for (const bucket of actual.buckets) {
    const start = floorTo(Date.parse(bucket.start), stepMs);
    actualAt.set(start, (actualAt.get(start) ?? 0) + bucket.count);
  }

  const starts = [...forecastAt.keys(), ...actualAt.keys()];
  const first = Math.min(...starts);
  const last = Math.max(...starts);
  const grid: number[] = [];
  for (let start = first; start <= last; start += stepMs) grid.push(start);

  const expected = grid.map((start) => forecastAt.get(start)?.expectedCount ?? 0);
  const observed = grid.map((start) => actualAt.get(start) ?? 0);
  const forecastCount = expected.reduce((sum, value) => sum + value, 0);
  const actualCount = observed.reduce((sum, value) => sum + value, 0);
  if (forecastCount === 0) return null;

  let cumulativeGap = 0;
  let forecastCdf = 0;
  let actualCdf = 0;
  let absoluteError = 0;
  let inRange = 0;
  grid.forEach((start, index) => {
    const predicted = expected[index] as number;
    const real = observed[index] as number;
    forecastCdf += predicted / forecastCount;
    actualCdf += real / actualCount;
    cumulativeGap += Math.abs(forecastCdf - actualCdf);
    absoluteError += Math.abs(predicted - real);
    const bucket = forecastAt.get(start);
    const lower = bucket?.lowerEstimate ?? 0;
    const upper = bucket?.upperEstimate ?? 0;
    if (real >= lower && real <= upper) inRange += 1;
  });

  const forecastPeak = peakOf(grid, expected);
  const actualPeak = peakOf(grid, observed);
  return {
    raceWaypointId: forecast.raceWaypointId,
    bucketMinutes: forecast.bucketMinutes,
    bucketCount: grid.length,
    modeledCount: forecast.modeledCount,
    forecastCount,
    actualCount,
    peakErrorMinutes: (forecastPeak - actualPeak) / MINUTE_MS,
    peakVolumeError: Math.max(...expected) - Math.max(...observed),
    emdMinutes: round2(cumulativeGap * forecast.bucketMinutes),
    maeCount: round2(absoluteError / grid.length),
    rangeCoveragePct: pct(inRange, grid.length),
  };
}

/** Tranches de marge du moteur (§78) : plus de 60 min, 30 à 60, 0 à 30, au-delà. */
export function actualMarginShares(
  instantsMs: readonly number[],
  cutoffDatetime: string,
): { readonly count: number; readonly pct: MarginShares } {
  const cutoff = Date.parse(cutoffDatetime);
  const counts = { comfortable: 0, watch: 0, critical: 0, beyond: 0 };
  for (const instant of instantsMs) {
    if (!Number.isFinite(instant)) continue;
    const margin = cutoff - instant;
    if (margin > 60 * MINUTE_MS) counts.comfortable += 1;
    else if (margin > 30 * MINUTE_MS) counts.watch += 1;
    else if (margin >= 0) counts.critical += 1;
    else counts.beyond += 1;
  }
  const count = counts.comfortable + counts.watch + counts.critical + counts.beyond;
  return {
    count,
    pct: {
      comfortable: pct(counts.comfortable, count),
      watch: pct(counts.watch, count),
      critical: pct(counts.critical, count),
      beyond: pct(counts.beyond, count),
    },
  };
}

export function backtestCutoff(
  forecast: ForecastCutoffInput,
  actual: { readonly count: number; readonly pct: MarginShares },
): CutoffBacktest | null {
  if (actual.count === 0) return null;
  const keys = ['comfortable', 'watch', 'critical', 'beyond'] as const;
  return {
    raceCutoffId: forecast.raceCutoffId,
    actualCount: actual.count,
    forecastPct: forecast.forecastPct,
    actualPct: actual.pct,
    maxAbsoluteErrorPct: round2(
      Math.max(...keys.map((key) => Math.abs(forecast.forecastPct[key] - actual.pct[key]))),
    ),
  };
}

function meanOf(values: readonly number[]): number | null {
  return values.length === 0
    ? null
    : round2(values.reduce((sum, value) => sum + value, 0) / values.length);
}

export function summarizeBacktest(
  flows: readonly FlowBacktest[],
  cutoffs: readonly CutoffBacktest[],
): BacktestSummary {
  return {
    waypointCount: flows.length,
    meanAbsolutePeakErrorMinutes: meanOf(flows.map((flow) => Math.abs(flow.peakErrorMinutes))),
    meanEmdMinutes: meanOf(flows.map((flow) => flow.emdMinutes)),
    meanRangeCoveragePct: meanOf(flows.map((flow) => flow.rangeCoveragePct)),
    cutoffCount: cutoffs.length,
    meanMaxCutoffErrorPct: meanOf(cutoffs.map((cutoff) => cutoff.maxAbsoluteErrorPct)),
  };
}
