import type { RaceIntelligenceConfig } from './config.js';
import type {
  CutoffSummaryResult,
  RaceIntelligenceCoverage,
  RaceIntelligenceObservation,
  RaceIntelligenceReadiness,
  WaveSummaryResult,
  WaypointFlowResult,
  WeatherExposureResult,
} from './contracts.js';

/**
 * Observations structurées — RACE_INTELLIGENCE §101 à §104.
 *
 * Pas de paragraphe, pas de LLM : un code, un niveau d'attention (`know` ou
 * `verify`, jamais `todo` pour une prévision), une entité et des mesures.
 * L'écran les met en mots. Ordre déterministe (§103) : couverture qui
 * empêche l'analyse, barrière forte, barrière à surveiller, vague dispersée,
 * pic principal, exposition à une Condition, couverture limitée.
 */
export function buildRaceIntelligenceObservations(
  coverage: RaceIntelligenceCoverage,
  readiness: RaceIntelligenceReadiness,
  waveSummaries: readonly WaveSummaryResult[],
  waypointFlows: readonly WaypointFlowResult[],
  cutoffSummaries: readonly CutoffSummaryResult[],
  weatherExposures: readonly WeatherExposureResult[],
  config: RaceIntelligenceConfig,
): RaceIntelligenceObservation[] {
  const observations: RaceIntelligenceObservation[] = [];

  if (!readiness.flows) {
    observations.push({
      code: 'flows_unavailable',
      attention: 'know',
      entityType: 'race',
      entityId: null,
      metrics: {
        planAnchorCount: coverage.planAnchorCount,
        minPlanAnchors: config.anchors.minPlanAnchorsTotal,
        planAnchorCoveragePct: coverage.planAnchorCoveragePct,
        minPlanAnchorCoveragePct: config.anchors.minPlanAnchorCoveragePct,
      },
    });
  }

  const lowMargin = (cutoff: CutoffSummaryResult) =>
    cutoff.marginBuckets.critical.expectedPct + cutoff.marginBuckets.beyond.expectedPct;
  for (const level of ['high', 'watch'] as const) {
    for (const cutoff of cutoffSummaries
      .filter((summary) => summary.sensitivity === level)
      .sort((left, right) => lowMargin(right) - lowMargin(left))) {
      observations.push({
        code: level === 'high' ? 'cutoff_high' : 'cutoff_watch',
        attention: 'verify',
        entityType: 'cutoff',
        entityId: cutoff.raceCutoffId,
        metrics: {
          raceWaypointId: cutoff.raceWaypointId,
          basis: cutoff.basis,
          lowMarginPct: Math.round(lowMargin(cutoff) * 100) / 100,
        },
      });
    }
  }

  for (const wave of waveSummaries.filter((summary) => summary.dispersionLabel === 'high')) {
    observations.push({
      code: 'wave_dispersion_high',
      attention: 'know',
      entityType: 'wave',
      entityId: wave.startWaveId,
      metrics: { basis: wave.basis, participantCount: wave.participantCount },
    });
  }

  // Le pic principal : le point au plus fort passage attendu ; à égalité, le premier.
  let main: WaypointFlowResult | null = null;
  for (const flow of waypointFlows) {
    if (main === null || flow.summary.peakExpectedCount > main.summary.peakExpectedCount)
      main = flow;
  }
  if (main !== null) {
    observations.push({
      code: 'waypoint_peak',
      attention: 'know',
      entityType: 'waypoint',
      entityId: main.raceWaypointId,
      metrics: {
        peakStart: main.summary.peakStart,
        peakEnd: main.summary.peakEnd,
        peakLower: main.summary.peakLower,
        peakUpper: main.summary.peakUpper,
      },
    });
  }

  // L'exposition la plus large ; à égalité, la première dans l'ordre du moteur. Une information, pas
  // une alerte : la décision reste à l'organisation (§90, RI30).
  let widest: WeatherExposureResult | null = null;
  for (const exposure of weatherExposures) {
    if (widest === null || exposure.expectedExposedCount > widest.expectedExposedCount) {
      widest = exposure;
    }
  }
  if (widest !== null) {
    observations.push({
      code: 'weather_exposure',
      attention: 'know',
      entityType: 'weather',
      entityId: widest.raceWaypointId,
      metrics: {
        conditionType: widest.conditionType,
        startDatetime: widest.startDatetime,
        endDatetime: widest.endDatetime,
        expectedExposedPct: widest.expectedExposedPct,
      },
    });
  }

  if (readiness.flows && coverage.coverageLabel === 'limited') {
    observations.push({
      code: 'coverage_limited',
      attention: 'know',
      entityType: 'race',
      entityId: null,
      metrics: { coveragePct: coverage.coveragePct },
    });
  }

  return observations;
}
