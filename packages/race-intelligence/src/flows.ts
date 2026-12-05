import type { RaceIntelligenceConfig } from './config.js';
import type { FlowBucketResult, FlowSummary, WaypointFlowResult } from './contracts.js';
import { poolHalfMs, type Contributions } from './contributions.js';
import { triangularMass } from './kernels.js';
import { pct, roundHalfAwayFromZero } from './math.js';

/**
 * Flux par point et par tranche — RACE_INTELLIGENCE §55 à §66, §74.
 *
 * Espérance = somme des probabilités (§57) ; variance analytique, Bernoulli
 * par kernel et multinomiale par pool (§58) ; plage = μ ± z·σ bornée à
 * [0, N] (§59). Une « plage estimée », jamais un intervalle de confiance (§60).
 */

interface Accumulator {
  mu: number;
  variance: number;
  waves: Map<string, number>;
}

function bucketFloor(ms: number, bucketMs: number): number {
  return Math.floor(ms / bucketMs) * bucketMs;
}

function addMass(
  buckets: Map<number, Accumulator>,
  start: number,
  mass: number,
  weight: number,
  waveId: string | null,
  displayableWaves: ReadonlySet<string>,
): void {
  if (mass <= 0) return;
  const entry = buckets.get(start) ?? { mu: 0, variance: 0, waves: new Map<string, number>() };
  entry.mu += weight * mass;
  entry.variance += weight * mass * (1 - mass);
  if (waveId !== null && displayableWaves.has(waveId)) {
    entry.waves.set(waveId, (entry.waves.get(waveId) ?? 0) + weight * mass);
  }
  buckets.set(start, entry);
}

/** Les tranches couvertes par un kernel, chacune avec sa masse. */
function spread(
  centerMs: number,
  halfMs: number,
  bucketMs: number,
  visit: (start: number, mass: number) => void,
): void {
  for (
    let start = bucketFloor(centerMs - halfMs, bucketMs);
    start < centerMs + halfMs;
    start += bucketMs
  ) {
    visit(start, triangularMass(start, start + bucketMs, centerMs, halfMs));
  }
}

export function aggregateWaypointFlow(
  raceWaypointId: string,
  contributions: Contributions,
  participantCount: number,
  displayableWaves: ReadonlySet<string>,
  config: RaceIntelligenceConfig,
): WaypointFlowResult | null {
  const bucketMs = config.flow.bucketMinutes * 60_000;
  const buckets = new Map<number, Accumulator>();

  for (const kernel of contributions.kernels) {
    spread(kernel.centerMs, kernel.halfMs, bucketMs, (start, mass) =>
      addMass(buckets, start, mass, 1, kernel.waveId, displayableWaves),
    );
  }

  // Un pool : la masse moyenne de la cohorte, puis N_g × p et N_g × p(1-p).
  for (const pool of contributions.pools) {
    const masses = new Map<number, number>();
    for (const elapsed of pool.elapsed) {
      spread(
        pool.startMs + elapsed * 1000,
        poolHalfMs(elapsed, pool, config),
        bucketMs,
        (start, mass) => masses.set(start, (masses.get(start) ?? 0) + mass),
      );
    }
    for (const [start, total] of masses) {
      addMass(
        buckets,
        start,
        total / pool.elapsed.length,
        pool.count,
        pool.waveId,
        displayableWaves,
      );
    }
  }

  if (buckets.size === 0) return null;

  const starts = [...buckets.keys()].sort((left, right) => left - right);
  const first = starts[0] as number;
  const last = starts[starts.length - 1] as number;
  const z = config.flow.zModel;
  const results: FlowBucketResult[] = [];
  // Tranches contiguës : un creux au milieu du flux reste une tranche à zéro.
  for (let start = first; start <= last; start += bucketMs) {
    const entry = buckets.get(start);
    const mu = entry?.mu ?? 0;
    const sigma = Math.sqrt(entry?.variance ?? 0);
    const waveBreakdown: Record<string, number> = {};
    for (const [waveId, value] of [...(entry?.waves ?? new Map<string, number>())].sort(
      ([left], [right]) => (left < right ? -1 : left > right ? 1 : 0),
    )) {
      waveBreakdown[waveId] = roundHalfAwayFromZero(value);
    }
    results.push({
      start: new Date(start).toISOString(),
      expectedCount: roundHalfAwayFromZero(mu),
      lowerEstimate: Math.max(0, Math.floor(mu - z * sigma)),
      upperEstimate: Math.min(participantCount, Math.ceil(mu + z * sigma)),
      expectedRaw: mu,
      waveBreakdown,
    });
  }

  return {
    raceWaypointId,
    modeledCount: contributions.modeledCount,
    coveragePct: pct(contributions.signalCount, participantCount),
    bucketMinutes: config.flow.bucketMinutes,
    buckets: results,
    summary: summarize(results, bucketMs, config),
  };
}

/** L'instant où la CDF agrégée atteint `quantile`, interpolé dans sa tranche (§63). */
function timeAtQuantile(
  buckets: readonly FlowBucketResult[],
  bucketMs: number,
  quantile: number,
): string {
  const total = buckets.reduce((sum, bucket) => sum + bucket.expectedRaw, 0);
  const target = quantile * total;
  let cumulative = 0;
  for (const bucket of buckets) {
    const start = Date.parse(bucket.start);
    if (cumulative + bucket.expectedRaw >= target && bucket.expectedRaw > 0) {
      const fraction = (target - cumulative) / bucket.expectedRaw;
      // À la minute : la précision affichée ne dépasse pas celle du modèle.
      return new Date(Math.floor((start + fraction * bucketMs) / 60_000) * 60_000).toISOString();
    }
    cumulative += bucket.expectedRaw;
  }
  const lastBucket = buckets[buckets.length - 1] as FlowBucketResult;
  return new Date(Date.parse(lastBucket.start) + bucketMs).toISOString();
}

function summarize(
  buckets: readonly FlowBucketResult[],
  bucketMs: number,
  config: RaceIntelligenceConfig,
): FlowSummary {
  // §64 : la tranche la plus chargée ; à égalité, la première.
  let peak = buckets[0] as FlowBucketResult;
  for (const bucket of buckets) {
    if (bucket.expectedCount > peak.expectedCount) peak = bucket;
  }
  return {
    firstFlowAt: timeAtQuantile(buckets, bucketMs, config.flow.firstFlowQuantile),
    coreStartAt: timeAtQuantile(buckets, bucketMs, config.flow.coreStartQuantile),
    coreEndAt: timeAtQuantile(buckets, bucketMs, config.flow.coreEndQuantile),
    mainEndAt: timeAtQuantile(buckets, bucketMs, config.flow.mainEndQuantile),
    peakStart: peak.start,
    peakEnd: new Date(Date.parse(peak.start) + bucketMs).toISOString(),
    peakExpectedCount: peak.expectedCount,
    peakLower: peak.lowerEstimate,
    peakUpper: peak.upperEstimate,
  };
}
