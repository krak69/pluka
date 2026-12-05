/**
 * Contrats du moteur Race Intelligence — RACE_INTELLIGENCE §11 à §17, §100.
 *
 * Le moteur reçoit un snapshot déjà résolu par le serveur : départs
 * effectifs calculés (§15), statuts traduits (§14), aucun nom, aucun e-mail,
 * aucun dossard (§13, §114). Il ne lit pas la base.
 */

import type { RaceIntelligenceConfig } from './config.js';

export type RaceIntelligenceMode = 'demo' | 'beta' | 'production';

export type PerformanceProvider = 'itra' | 'utmb';

export type WaypointType =
  | 'start'
  | 'aid_station'
  | 'water'
  | 'checkpoint'
  | 'cutoff'
  | 'assistance'
  | 'summit'
  | 'pass'
  | 'finish'
  | 'other';

export type CutoffBasis = 'arrival' | 'departure';

export interface RaceSnapshot {
  readonly raceId: string;
  readonly timezone: string;
  /** Instant ISO 8601. */
  readonly startDatetime: string;
  readonly waves: readonly {
    readonly id: string;
    readonly sortOrder: number;
    readonly startDatetime: string;
  }[];
  readonly waypoints: readonly {
    readonly id: string;
    readonly sortOrder: number;
    readonly label: string;
    readonly distanceKm: number;
    readonly type: WaypointType;
  }[];
  readonly cutoffs: readonly {
    readonly id: string;
    readonly raceWaypointId: string;
    readonly cutoffDatetime: string;
    readonly basis: CutoffBasis;
  }[];
}

export interface ParticipantInput {
  readonly participantRaceId: string;
  readonly startWaveId: string | null;
  /** Départ personnel, sinon vague, sinon course — résolu avant l'appel (§15). */
  readonly effectiveStartDatetime: string;
  readonly status: 'invited' | 'active' | 'other_eligible';
}

export interface PlanAnchorInput {
  readonly participantRaceId: string;
  readonly racePlanId: string;
  readonly planVersion: number;
  readonly waypoints: readonly {
    readonly raceWaypointId: string;
    readonly arrivalElapsedSeconds: number;
    readonly departureElapsedSeconds: number;
  }[];
}

export interface PerformanceSignalInput {
  readonly signalId: string;
  readonly participantRaceId: string;
  readonly provider: PerformanceProvider;
  readonly value: number;
  readonly category: string | null;
}

export interface RaceIntelligenceInput {
  readonly race: RaceSnapshot;
  readonly participants: readonly ParticipantInput[];
  readonly planAnchors: readonly PlanAnchorInput[];
  readonly performanceSignals: readonly PerformanceSignalInput[];
  readonly mode: RaceIntelligenceMode;
  readonly config: RaceIntelligenceConfig;
  readonly calibrationVersion: string | null;
}

export type CoverageLabel = 'limited' | 'partial' | 'good';
export type DispersionLabel = 'low' | 'medium' | 'high';
export type SensitivityLabel = 'normal' | 'watch' | 'high';
export type DispersionBasis = PerformanceProvider | 'plan';

export interface RaceIntelligenceCoverage {
  /** N — participants éligibles. */
  readonly participantCount: number;
  /** P — participants avec un Plan exploitable. */
  readonly planCount: number;
  /** S — sans Plan, avec un signal de performance utilisable. */
  readonly performanceCount: number;
  /** G — le reste, dans le pool générique. */
  readonly genericCount: number;
  readonly usableSignalCount: number;
  readonly coveragePct: number;
  readonly coverageLabel: CoverageLabel;
  readonly planAnchorCount: number;
  readonly planAnchorCoveragePct: number;
  readonly providerCounts: Readonly<Record<PerformanceProvider, number>>;
  readonly primaryProvider: PerformanceProvider | null;
  readonly secondaryProvider: PerformanceProvider | null;
}

export interface WaveSummaryResult {
  readonly startWaveId: string;
  readonly participantCount: number;
  /** Part de la vague couverte par la base de dispersion retenue. */
  readonly coveragePct: number | null;
  readonly basis: DispersionBasis | null;
  readonly usableCount: number;
  readonly dispersionLabel: DispersionLabel | null;
  /** Statistiques brutes : retirées par le PrivacyMask (§134). */
  readonly stats: {
    readonly median: number;
    readonly q1: number;
    readonly q3: number;
    readonly iqr: number;
    readonly dispersionMetric: number;
  } | null;
}

export interface PelotonSummary {
  readonly basis: DispersionBasis | null;
  readonly usableCount: number;
  readonly coveragePct: number | null;
  readonly dispersionLabel: DispersionLabel | null;
}

export interface FlowBucketResult {
  /** Début de la tranche, instant ISO 8601. */
  readonly start: string;
  readonly expectedCount: number;
  readonly lowerEstimate: number;
  readonly upperEstimate: number;
  /** Somme probabiliste avant arrondi (§57). Retirée du payload organisateur. */
  readonly expectedRaw: number;
  /** Par vague affichable seulement (§66, 03 §71). */
  readonly waveBreakdown: Readonly<Record<string, number>>;
}

export interface FlowSummary {
  readonly firstFlowAt: string;
  readonly coreStartAt: string;
  readonly coreEndAt: string;
  readonly mainEndAt: string;
  readonly peakStart: string;
  readonly peakEnd: string;
  readonly peakExpectedCount: number;
  readonly peakLower: number;
  readonly peakUpper: number;
}

export interface WaypointFlowResult {
  readonly raceWaypointId: string;
  readonly modeledCount: number;
  /** Part modélisée par un Plan ou un signal, le reste en pool générique. */
  readonly coveragePct: number;
  readonly bucketMinutes: number;
  readonly buckets: readonly FlowBucketResult[];
  readonly summary: FlowSummary;
}

export interface MarginBucket {
  readonly expectedCount: number;
  readonly expectedPct: number;
}

export interface CutoffSummaryResult {
  readonly raceCutoffId: string;
  readonly raceWaypointId: string;
  readonly basis: CutoffBasis;
  /** Groupe modélisé : tous les participants éligibles de la course. */
  readonly participantCount: number;
  readonly sensitivity: SensitivityLabel;
  readonly marginBuckets: {
    /** Marge de plus de 60 min. */
    readonly comfortable: MarginBucket;
    /** De 30 à 60 min. */
    readonly watch: MarginBucket;
    /** De 0 à 30 min. */
    readonly critical: MarginBucket;
    /** Au-delà dans le scénario actuel — jamais « DNF » (§78). */
    readonly beyond: MarginBucket;
  };
  readonly waveBreakdown: Readonly<
    Record<
      string,
      {
        readonly participantCount: number;
        readonly lowMarginPct: number;
        readonly sensitivity: SensitivityLabel;
      }
    >
  >;
}

export type ObservationCode =
  | 'flows_unavailable'
  | 'cutoff_high'
  | 'cutoff_watch'
  | 'wave_dispersion_high'
  | 'waypoint_peak'
  | 'coverage_limited';

export interface RaceIntelligenceObservation {
  readonly code: ObservationCode;
  readonly attention: 'know' | 'verify';
  readonly entityType: 'race' | 'wave' | 'waypoint' | 'cutoff';
  readonly entityId: string | null;
  readonly metrics: Readonly<Record<string, number | string | null>>;
}

export type IssueCode =
  | 'RI_NO_PARTICIPANTS'
  | 'RI_PRIVACY_GROUP_TOO_SMALL'
  | 'RI_PLAN_ANCHORS_INSUFFICIENT'
  | 'RI_WAYPOINT_ANCHORS_INSUFFICIENT'
  | 'RI_PERFORMANCE_COHORT_INSUFFICIENT'
  | 'RI_PERFORMANCE_SIGNAL_INVALID'
  | 'RI_MAPPING_NON_MONOTONIC'
  | 'RI_FLOW_UNAVAILABLE'
  | 'RI_CUTOFF_UNAVAILABLE'
  | 'RI_PRODUCTION_NOT_APPROVED';

export interface RaceIntelligenceIssue {
  readonly code: IssueCode;
  readonly entityId: string | null;
  readonly count: number | null;
}

/** Le rôle d'un participant dans le run — privé, pour l'audit (§53, §138). */
export interface RunMember {
  readonly participantRaceId: string;
  readonly signalType: 'plan' | 'performance' | 'generic';
  readonly racePlanId: string | null;
  readonly performanceSignalId: string | null;
}

export interface RaceIntelligenceReadiness {
  readonly peloton: boolean;
  readonly flows: boolean;
  readonly cutoffs: boolean;
  /** RI15 n'est pas implémenté : toujours faux en beta.1. */
  readonly weatherExposure: boolean;
}

export interface RaceIntelligenceMetadata {
  readonly mode: RaceIntelligenceMode;
  readonly algorithmVersion: string;
  readonly configVersion: string;
  readonly calibrationVersion: string | null;
  readonly inputHash: string;
}

/** Résumé d'entrée sans aucune donnée individuelle (§52). */
export interface PublicInputSnapshot {
  readonly participantCount: number;
  readonly planAnchorCount: number;
  readonly planAnchorCoveragePct: number;
  readonly performanceProviderCounts: Readonly<Record<PerformanceProvider, number>>;
  readonly genericEstimateCount: number;
  readonly primaryProvider: PerformanceProvider | null;
  readonly bucketMinutes: number;
}

export interface RaceIntelligenceResult {
  readonly status: 'ok' | 'insufficient' | 'error';
  readonly coverage: RaceIntelligenceCoverage;
  readonly readiness: RaceIntelligenceReadiness;
  readonly peloton: PelotonSummary | null;
  readonly waveSummaries: readonly WaveSummaryResult[];
  readonly waypointFlows: readonly WaypointFlowResult[];
  readonly cutoffSummaries: readonly CutoffSummaryResult[];
  readonly observations: readonly RaceIntelligenceObservation[];
  readonly issues: readonly RaceIntelligenceIssue[];
  readonly inputSnapshot: PublicInputSnapshot;
  readonly metadata: RaceIntelligenceMetadata;
  /** Privé : ne quitte jamais le serveur (§53). Le PrivacyMask le retire. */
  readonly members: readonly RunMember[];
}
