import type { RaceIntelligenceConfig } from './config.js';
import type {
  CutoffBasis,
  CutoffSummaryResult,
  MarginBucket,
  SensitivityLabel,
} from './contracts.js';
import { poolCdf, type Contributions } from './contributions.js';
import { triangularCdf } from './kernels.js';
import { pct, roundHalfAwayFromZero } from './math.js';

/**
 * Marges aux barrières — RACE_INTELLIGENCE §77 à §82.
 *
 * Même base que la barrière, arrivée ou départ (§77). Tranches alignées sur
 * le Plan Engine : plus de 60 min, 30 à 60, 0 à 30, au-delà (§78). « Au-delà »
 * veut dire « au-delà dans le scénario actuel », jamais un abandon prévu.
 * Rien d'individuel : seulement des parts attendues du groupe.
 */

interface Shares {
  comfortable: number;
  watch: number;
  critical: number;
  beyond: number;
  count: number;
}

const HOUR_MS = 3_600_000;
const HALF_HOUR_MS = 1_800_000;

function addShares(
  shares: Shares,
  cdf: (t: number) => number,
  cutoffMs: number,
  weight: number,
): void {
  const before60 = cdf(cutoffMs - HOUR_MS);
  const before30 = cdf(cutoffMs - HALF_HOUR_MS);
  const beforeCutoff = cdf(cutoffMs);
  shares.comfortable += weight * before60;
  shares.watch += weight * (before30 - before60);
  shares.critical += weight * (beforeCutoff - before30);
  shares.beyond += weight * (1 - beforeCutoff);
  shares.count += weight;
}

export function sensitivityOf(
  lowMarginShare: number,
  beyondShare: number,
  config: RaceIntelligenceConfig,
): SensitivityLabel {
  if (lowMarginShare >= config.cutoffs.highThreshold) return 'high';
  if (beyondShare >= config.cutoffs.highBeyondThreshold) return 'high';
  if (lowMarginShare >= config.cutoffs.watchThreshold) return 'watch';
  return 'normal';
}

function bucketOf(value: number, total: number): MarginBucket {
  return { expectedCount: roundHalfAwayFromZero(value), expectedPct: pct(value, total) };
}

export function calculateCutoffSummary(
  cutoff: {
    readonly id: string;
    readonly raceWaypointId: string;
    readonly cutoffMs: number;
    readonly basis: CutoffBasis;
  },
  contributions: Contributions,
  displayableWaves: ReadonlySet<string>,
  config: RaceIntelligenceConfig,
): CutoffSummaryResult | null {
  const total: Shares = { comfortable: 0, watch: 0, critical: 0, beyond: 0, count: 0 };
  const byWave = new Map<string, Shares>();
  const waveShares = (waveId: string | null): Shares | null => {
    if (waveId === null || !displayableWaves.has(waveId)) return null;
    const existing = byWave.get(waveId);
    if (existing !== undefined) return existing;
    const created: Shares = { comfortable: 0, watch: 0, critical: 0, beyond: 0, count: 0 };
    byWave.set(waveId, created);
    return created;
  };

  for (const kernel of contributions.kernels) {
    const cdf = (t: number) => triangularCdf(t, kernel.centerMs, kernel.halfMs);
    addShares(total, cdf, cutoff.cutoffMs, 1);
    const wave = waveShares(kernel.waveId);
    if (wave !== null) addShares(wave, cdf, cutoff.cutoffMs, 1);
  }
  for (const pool of contributions.pools) {
    const cdf = (t: number) => poolCdf(t, pool, config);
    addShares(total, cdf, cutoff.cutoffMs, pool.count);
    const wave = waveShares(pool.waveId);
    if (wave !== null) addShares(wave, cdf, cutoff.cutoffMs, pool.count);
  }

  if (total.count < config.privacy.minGroupSize) return null;

  const waveBreakdown: Record<
    string,
    { participantCount: number; lowMarginPct: number; sensitivity: SensitivityLabel }
  > = {};
  for (const [waveId, shares] of [...byWave.entries()].sort(([left], [right]) =>
    left < right ? -1 : left > right ? 1 : 0,
  )) {
    // 03 §71 : un sous-groupe sous le seuil est supprimé, pas fusionné.
    if (shares.count < config.privacy.minGroupSize) continue;
    const low = shares.critical + shares.beyond;
    waveBreakdown[waveId] = {
      participantCount: roundHalfAwayFromZero(shares.count),
      lowMarginPct: pct(low, shares.count),
      sensitivity: sensitivityOf(low / shares.count, shares.beyond / shares.count, config),
    };
  }

  const low = total.critical + total.beyond;
  return {
    raceCutoffId: cutoff.id,
    raceWaypointId: cutoff.raceWaypointId,
    basis: cutoff.basis,
    participantCount: roundHalfAwayFromZero(total.count),
    sensitivity: sensitivityOf(low / total.count, total.beyond / total.count, config),
    marginBuckets: {
      comfortable: bucketOf(total.comfortable, total.count),
      watch: bucketOf(total.watch, total.count),
      critical: bucketOf(total.critical, total.count),
      beyond: bucketOf(total.beyond, total.count),
    },
    waveBreakdown,
  };
}
