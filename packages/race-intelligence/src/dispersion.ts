import type { RaceIntelligenceConfig } from './config.js';
import type {
  DispersionBasis,
  DispersionLabel,
  PelotonSummary,
  WaveSummaryResult,
} from './contracts.js';
import { ascending, empiricalQuantile, pct } from './math.js';
import type { Model, Participant } from './model.js';

/**
 * Dispersion du peloton — RACE_INTELLIGENCE §67 à §73.
 *
 * Une seule base à la fois : le provider primaire, sinon la durée visée des
 * Plans (§68). Mesure robuste IQR / |médiane| (§69, §70). Jamais de score
 * absolu ni de mélange de providers (§73).
 */

const EPSILON = 1e-9;

export interface DispersionResult {
  readonly basis: DispersionBasis | null;
  readonly usableCount: number;
  readonly coveragePct: number | null;
  readonly dispersionLabel: DispersionLabel | null;
  readonly stats: WaveSummaryResult['stats'];
}

function labelOf(metric: number, config: RaceIntelligenceConfig): DispersionLabel {
  if (metric < config.dispersion.lowMax) return 'low';
  if (metric < config.dispersion.mediumMax) return 'medium';
  return 'high';
}

/** Durée visée d'un Plan : l'arrivée au dernier point qu'il couvre, l'arrivée si elle existe. */
function plannedFinish(model: Model, participantId: string): number | null {
  const anchor = model.anchors.get(participantId);
  if (anchor === undefined) return null;
  const finish = model.waypoints.find((waypoint) => waypoint.type === 'finish');
  if (finish !== undefined) return anchor.elapsed.get(finish.id)?.arrival ?? null;
  const last = model.waypoints[model.waypoints.length - 1];
  return last === undefined ? null : (anchor.elapsed.get(last.id)?.arrival ?? null);
}

function usable(
  values: readonly number[],
  groupSize: number,
  config: RaceIntelligenceConfig,
): boolean {
  return (
    values.length >= config.dispersion.minValues &&
    values.length >= config.privacy.minGroupSize &&
    (100 * values.length) / groupSize >= config.dispersion.minCoveragePct
  );
}

export function calculateDispersion(
  model: Model,
  group: readonly Participant[],
  config: RaceIntelligenceConfig,
): DispersionResult {
  const candidates: { basis: DispersionBasis; values: number[] }[] = [];
  if (model.primaryProvider !== null) {
    const cohort = model.validSignalsByProvider.get(model.primaryProvider);
    candidates.push({
      basis: model.primaryProvider,
      values: group.flatMap((participant) => {
        const value = cohort?.get(participant.id);
        return value === undefined ? [] : [value];
      }),
    });
  }
  candidates.push({
    basis: 'plan',
    values: group.flatMap((participant) => {
      const finish = plannedFinish(model, participant.id);
      return finish === null || finish <= 0 ? [] : [finish];
    }),
  });

  for (const candidate of candidates) {
    if (!usable(candidate.values, group.length, config)) continue;
    const sorted = ascending(candidate.values);
    const q1 = empiricalQuantile(sorted, 0.25);
    const median = empiricalQuantile(sorted, 0.5);
    const q3 = empiricalQuantile(sorted, 0.75);
    const iqr = q3 - q1;
    const metric = iqr / Math.max(Math.abs(median), EPSILON);
    return {
      basis: candidate.basis,
      usableCount: sorted.length,
      coveragePct: pct(sorted.length, group.length),
      dispersionLabel: labelOf(metric, config),
      stats: { median, q1, q3, iqr, dispersionMetric: metric },
    };
  }
  return { basis: null, usableCount: 0, coveragePct: null, dispersionLabel: null, stats: null };
}

export function calculateWaveDispersion(
  model: Model,
  waveIds: readonly string[],
  config: RaceIntelligenceConfig,
): WaveSummaryResult[] {
  const summaries: WaveSummaryResult[] = [];
  for (const waveId of waveIds) {
    const group = model.participants.filter((participant) => participant.waveId === waveId);
    // §72 : aucun résumé d'une vague sous le seuil de confidentialité.
    if (group.length < config.privacy.minGroupSize) continue;
    const result = calculateDispersion(model, group, config);
    summaries.push({ startWaveId: waveId, participantCount: group.length, ...result });
  }
  return summaries;
}

export function pelotonOf(result: DispersionResult): PelotonSummary {
  return {
    basis: result.basis,
    usableCount: result.usableCount,
    coveragePct: result.coveragePct,
    dispersionLabel: result.dispersionLabel,
  };
}
