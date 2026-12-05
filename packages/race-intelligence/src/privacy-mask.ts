import type { RaceIntelligenceConfig } from './config.js';
import type {
  CutoffSummaryResult,
  FlowSummary,
  PelotonSummary,
  PublicInputSnapshot,
  RaceIntelligenceCoverage,
  RaceIntelligenceIssue,
  RaceIntelligenceMetadata,
  RaceIntelligenceObservation,
  RaceIntelligenceReadiness,
  RaceIntelligenceResult,
  WeatherExposureResult,
  WeatherSegmentExposureResult,
} from './contracts.js';

/**
 * PrivacyMask — RACE_INTELLIGENCE §105 à §112 ; 03_PRIVACY_RLS §70 à §74.
 *
 * Ce qui sort du serveur vers l'organisation, et ce que le worker persiste
 * dans les tables publiques. Retire les membres du run, les statistiques
 * brutes des providers (§134) et les sommes avant arrondi ; supprime toute
 * vague, barrière ou décomposition sous le seuil de 10. Rien ici ne porte un
 * identifiant de participant.
 */

export interface SafeWaveSummary {
  readonly startWaveId: string;
  readonly participantCount: number;
  readonly coveragePct: number | null;
  readonly basis: PelotonSummary['basis'];
  readonly usableCount: number;
  readonly dispersionLabel: PelotonSummary['dispersionLabel'];
}

export interface SafeFlowBucket {
  readonly start: string;
  readonly expectedCount: number;
  readonly lowerEstimate: number;
  readonly upperEstimate: number;
  readonly waveBreakdown: Readonly<Record<string, number>>;
}

export interface SafeWaypointFlow {
  readonly raceWaypointId: string;
  readonly modeledCount: number;
  readonly coveragePct: number;
  readonly bucketMinutes: number;
  readonly buckets: readonly SafeFlowBucket[];
  readonly summary: FlowSummary;
}

export interface OrganizerSafeResult {
  readonly status: RaceIntelligenceResult['status'];
  readonly coverage: RaceIntelligenceCoverage;
  readonly readiness: RaceIntelligenceReadiness;
  readonly peloton: PelotonSummary | null;
  readonly waveSummaries: readonly SafeWaveSummary[];
  readonly waypointFlows: readonly SafeWaypointFlow[];
  readonly cutoffSummaries: readonly CutoffSummaryResult[];
  readonly weatherExposures: readonly WeatherExposureResult[];
  readonly weatherSegmentExposures: readonly WeatherSegmentExposureResult[];
  readonly observations: readonly RaceIntelligenceObservation[];
  readonly issues: readonly RaceIntelligenceIssue[];
  readonly inputSnapshot: PublicInputSnapshot;
  readonly metadata: RaceIntelligenceMetadata;
}

function displayable(count: number, config: RaceIntelligenceConfig): boolean {
  return count >= config.privacy.minGroupSize;
}

export function applyRaceIntelligencePrivacyMask(
  result: RaceIntelligenceResult,
  config: RaceIntelligenceConfig,
): OrganizerSafeResult {
  const waveCounts = new Map(
    result.waveSummaries.map((wave) => [wave.startWaveId, wave.participantCount]),
  );
  const waveOk = (waveId: string) => displayable(waveCounts.get(waveId) ?? 0, config);
  const keepWaves = <T>(breakdown: Readonly<Record<string, T>>): Record<string, T> =>
    Object.fromEntries(Object.entries(breakdown).filter(([waveId]) => waveOk(waveId)));

  const groupOk = displayable(result.coverage.participantCount, config);

  function safeExposure<T extends Omit<WeatherExposureResult, 'raceWaypointId'>>(exposure: T): T {
    return {
      ...exposure,
      waveBreakdown: Object.fromEntries(
        Object.entries(exposure.waveBreakdown).filter(
          ([waveId, wave]) => waveOk(waveId) && displayable(wave.participantCount, config),
        ),
      ),
      summary: {
        temperatureMinC: exposure.summary.temperatureMinC,
        temperatureMaxC: exposure.summary.temperatureMaxC,
        apparentTemperatureMinC: exposure.summary.apparentTemperatureMinC,
        windMaxKmh: exposure.summary.windMaxKmh,
        gustMaxKmh: exposure.summary.gustMaxKmh,
        precipitationMm: exposure.summary.precipitationMm,
        precipitationProbabilityMaxPct: exposure.summary.precipitationProbabilityMaxPct,
        hours: exposure.summary.hours,
      },
    };
  }

  return {
    status: result.status,
    coverage: result.coverage,
    readiness: result.readiness,
    peloton: groupOk ? result.peloton : null,
    waveSummaries: result.waveSummaries
      .filter((wave) => displayable(wave.participantCount, config))
      .map((wave) => ({
        startWaveId: wave.startWaveId,
        participantCount: wave.participantCount,
        coveragePct: wave.coveragePct,
        basis: wave.basis,
        usableCount: wave.usableCount,
        dispersionLabel: wave.dispersionLabel,
      })),
    waypointFlows: groupOk
      ? result.waypointFlows.map((flow) => ({
          raceWaypointId: flow.raceWaypointId,
          modeledCount: flow.modeledCount,
          coveragePct: flow.coveragePct,
          bucketMinutes: flow.bucketMinutes,
          buckets: flow.buckets.map((bucket) => ({
            start: bucket.start,
            expectedCount: bucket.expectedCount,
            lowerEstimate: bucket.lowerEstimate,
            upperEstimate: bucket.upperEstimate,
            waveBreakdown: keepWaves(bucket.waveBreakdown),
          })),
          summary: flow.summary,
        }))
      : [],
    cutoffSummaries: result.cutoffSummaries
      .filter((cutoff) => displayable(cutoff.participantCount, config))
      .map((cutoff) => ({
        ...cutoff,
        waveBreakdown: Object.fromEntries(
          Object.entries(cutoff.waveBreakdown).filter(
            ([waveId, wave]) => waveOk(waveId) && displayable(wave.participantCount, config),
          ),
        ),
      })),
    // 03 §71, AGENTS §78 : un résumé météo aux clés connues, des vagues >= 10.
    weatherExposures: groupOk ? result.weatherExposures.map(safeExposure) : [],
    weatherSegmentExposures: groupOk ? result.weatherSegmentExposures.map(safeExposure) : [],
    observations: result.observations,
    issues: result.issues,
    inputSnapshot: result.inputSnapshot,
    metadata: result.metadata,
  };
}
