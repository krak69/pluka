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

export function calculateWeatherExposure(
  condition: WeatherConditionInput,
  contributions: Contributions,
  waveSizes: ReadonlyMap<string, number>,
  displayableWaves: ReadonlySet<string>,
  config: RaceIntelligenceConfig,
): WeatherExposureResult | null {
  const from = Date.parse(condition.startDatetime);
  const to = Date.parse(condition.endDatetime);
  if (!Number.isFinite(from) || !Number.isFinite(to) || to <= from) return null;

  const total: Exposure = { mu: 0, variance: 0, count: 0 };
  const byWave = new Map<string, Exposure>();
  const waveOf = (waveId: string | null): Exposure | null => {
    if (waveId === null || !displayableWaves.has(waveId)) return null;
    const existing = byWave.get(waveId) ?? { mu: 0, variance: 0, count: 0 };
    byWave.set(waveId, existing);
    return existing;
  };

  for (const kernel of contributions.kernels) {
    const probability = triangularMass(from, to, kernel.centerMs, kernel.halfMs);
    add(total, probability, 1);
    const wave = waveOf(kernel.waveId);
    if (wave !== null) add(wave, probability, 1);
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
    const probability = mass / pool.elapsed.length;
    add(total, probability, pool.count);
    const wave = waveOf(pool.waveId);
    if (wave !== null) add(wave, probability, pool.count);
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
    raceWaypointId: condition.raceWaypointId,
    conditionType: condition.conditionType,
    startDatetime: new Date(from).toISOString(),
    endDatetime: new Date(to).toISOString(),
    expectedExposedCount: round2(total.mu),
    lowerExposedCount: Math.max(0, Math.floor(total.mu - z * sigma)),
    upperExposedCount: Math.min(total.count, Math.ceil(total.mu + z * sigma)),
    expectedExposedPct: pct(total.mu, total.count),
    modeledParticipantCount: contributions.modeledCount,
    coveragePct: pct(contributions.signalCount, contributions.modeledCount),
    waveBreakdown,
    summary: condition.summary,
    provider: condition.provider,
    providerUpdatedAt: condition.providerUpdatedAt,
  };
}
