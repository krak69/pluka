import type { RaceIntelligenceConfig } from './config.js';
import type { WeatherConditionInput, WeatherExposureResult } from './contracts.js';
import { poolHalfMs, type Contributions } from './contributions.js';
import { triangularMass } from './kernels.js';
import { pct, round2 } from './math.js';

/**
 * Exposition agrégée à une Condition — RACE_INTELLIGENCE §85, §86, §137.
 *
 * Pour chaque contribution, la probabilité que son passage tombe dans la
 * période ; l'espérance est leur somme, la plage μ ± z·σ comme pour les flux
 * (§58, §59). Le pourcentage a pour dénominateur les participants modélisés
 * au point, pool générique compris (§86). Aucun participant n'est désigné :
 * seule la somme sort.
 */

interface Exposure {
  mu: number;
  variance: number;
  count: number;
}

function add(target: Exposure, probability: number, weight: number): void {
  target.mu += weight * probability;
  target.variance += weight * probability * (1 - probability);
  target.count += weight;
}

/** Ce qu'une contribution apporte à une période : sa probabilité, son poids, sa vague. */
export interface ExposureTerm {
  readonly probability: number;
  readonly weight: number;
  readonly waveId: string | null;
}

/** La forme commune d'une exposition, au point ou sur un tronçon. */
export type ExposureCore = Omit<WeatherExposureResult, 'raceWaypointId'>;

/**
 * Espérance, plage μ ± z·σ et vagues affichables, à partir des termes d'une
 * période (§57 à §59, §85). Partagé par le point (§85) et le tronçon (§87).
 */
export function aggregateExposure(
  condition: Omit<WeatherConditionInput, 'raceWaypointId'>,
  terms: Iterable<ExposureTerm>,
  modeledCount: number,
  signalCount: number,
  waveSizes: ReadonlyMap<string, number>,
  displayableWaves: ReadonlySet<string>,
  config: RaceIntelligenceConfig,
): ExposureCore | null {
  const total: Exposure = { mu: 0, variance: 0, count: 0 };
  const byWave = new Map<string, Exposure>();
  for (const term of terms) {
    add(total, term.probability, term.weight);
    if (term.waveId === null || !displayableWaves.has(term.waveId)) continue;
    const wave = byWave.get(term.waveId) ?? { mu: 0, variance: 0, count: 0 };
    add(wave, term.probability, term.weight);
    byWave.set(term.waveId, wave);
  }

  if (total.count === 0) return null;
  const z = config.flow.zModel;
  const sigma = Math.sqrt(total.variance);

  const waveBreakdown: Record<
    string,
    { readonly participantCount: number; readonly expectedExposedPct: number }
  > = {};
  for (const waveId of [...byWave.keys()].sort()) {
    const wave = byWave.get(waveId) as Exposure;
    const participantCount = waveSizes.get(waveId) ?? 0;
    // RI29 : une vague sous le seuil ne se décompose pas.
    if (participantCount < config.privacy.minGroupSize) continue;
    waveBreakdown[waveId] = { participantCount, expectedExposedPct: pct(wave.mu, wave.count) };
  }

  return {
    conditionType: condition.conditionType,
    startDatetime: new Date(Date.parse(condition.startDatetime)).toISOString(),
    endDatetime: new Date(Date.parse(condition.endDatetime)).toISOString(),
    expectedExposedCount: round2(total.mu),
    lowerExposedCount: Math.max(0, Math.floor(total.mu - z * sigma)),
    upperExposedCount: Math.min(total.count, Math.ceil(total.mu + z * sigma)),
    expectedExposedPct: pct(total.mu, total.count),
    modeledParticipantCount: modeledCount,
    coveragePct: pct(signalCount, modeledCount),
    waveBreakdown,
    summary: condition.summary,
    provider: condition.provider,
    providerUpdatedAt: condition.providerUpdatedAt,
  };
}

/** La période d'une Condition, ou nulle si elle est illisible ou vide. */
export function periodOf(condition: {
  readonly startDatetime: string;
  readonly endDatetime: string;
}): { readonly from: number; readonly to: number } | null {
  const from = Date.parse(condition.startDatetime);
  const to = Date.parse(condition.endDatetime);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return null;
  return { from, to };
}

export function calculateWeatherExposure(
  condition: WeatherConditionInput,
  contributions: Contributions,
  waveSizes: ReadonlyMap<string, number>,
  displayableWaves: ReadonlySet<string>,
  config: RaceIntelligenceConfig,
): WeatherExposureResult | null {
  const period = periodOf(condition);
  if (period === null) return null;
  const { from, to } = period;

  function* terms(): Generator<ExposureTerm> {
    for (const kernel of contributions.kernels) {
      yield {
        probability: triangularMass(from, to, kernel.centerMs, kernel.halfMs),
        weight: 1,
        waveId: kernel.waveId,
      };
    }
    for (const pool of contributions.pools) {
      let mass = 0;
      for (const elapsed of pool.elapsed) {
        mass += triangularMass(
          from,
          to,
          pool.startMs + elapsed * 1000,
          poolHalfMs(elapsed, pool, config),
        );
      }
      yield { probability: mass / pool.elapsed.length, weight: pool.count, waveId: pool.waveId };
    }
  }

  const core = aggregateExposure(
    condition,
    terms(),
    contributions.modeledCount,
    contributions.signalCount,
    waveSizes,
    displayableWaves,
    config,
  );
  return core === null ? null : { raceWaypointId: condition.raceWaypointId, ...core };
}
