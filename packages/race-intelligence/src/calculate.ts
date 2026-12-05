import type {
  CoverageLabel,
  CutoffSummaryResult,
  RaceIntelligenceCoverage,
  RaceIntelligenceInput,
  RaceIntelligenceIssue,
  RaceIntelligenceReadiness,
  RaceIntelligenceResult,
  RunMember,
  WaypointFlowResult,
  WeatherExposureResult,
  WeatherSegmentExposureResult,
} from './contracts.js';
import type { RaceIntelligenceConfig } from './config.js';
import { buildContributions } from './contributions.js';
import { calculateCutoffSummary } from './cutoffs.js';
import { calculateDispersion, calculateWaveDispersion, pelotonOf } from './dispersion.js';
import { aggregateWaypointFlow } from './flows.js';
import { computeRaceIntelligenceInputHash } from './hash.js';
import { byText, pct } from './math.js';
import { buildModel, mappedTimeline, type Model, type Source, type Waypoint } from './model.js';
import { buildRaceIntelligenceObservations } from './observations.js';
import { buildSegmentContributions, calculateSegmentExposure } from './segments.js';
import { calculateWeatherExposure } from './weather.js';

/**
 * Race Intelligence V1 bêta — RACE_INTELLIGENCE §181, §184.
 *
 * Pur : ni base, ni réseau, ni horloge, ni hasard. Même entrée, même sortie
 * (§98). La date du run est ajoutée par l'orchestrateur. Le résultat porte
 * encore les membres du run (privés) : il passe par le PrivacyMask avant
 * toute exposition (§107).
 */

export function coverageLabelOf(
  coveragePct: number,
  config: RaceIntelligenceConfig,
): CoverageLabel {
  if (coveragePct >= config.coverageThresholds.goodMinPct) return 'good';
  if (coveragePct >= config.coverageThresholds.partialMinPct) return 'partial';
  return 'limited';
}

/** §127 : la production exige une config approuvée et une calibration. */
export function productionAllowed(
  mode: RaceIntelligenceInput['mode'],
  config: RaceIntelligenceConfig,
  calibrationVersion: string | null,
): boolean {
  return mode !== 'production' || (config.approvedForProduction && calibrationVersion !== null);
}

function emptyCoverage(participantCount: number): RaceIntelligenceCoverage {
  return {
    participantCount,
    planCount: 0,
    performanceCount: 0,
    genericCount: participantCount,
    usableSignalCount: 0,
    coveragePct: 0,
    coverageLabel: 'limited',
    planAnchorCount: 0,
    planAnchorCoveragePct: 0,
    providerCounts: { itra: 0, utmb: 0 },
    primaryProvider: null,
    secondaryProvider: null,
  };
}

const NOT_READY: RaceIntelligenceReadiness = {
  peloton: false,
  flows: false,
  cutoffs: false,
  weatherExposure: false,
};

function closed(
  input: RaceIntelligenceInput,
  inputHash: string,
  status: RaceIntelligenceResult['status'],
  participantCount: number,
  issues: RaceIntelligenceIssue[],
): RaceIntelligenceResult {
  return {
    status,
    coverage: emptyCoverage(participantCount),
    readiness: NOT_READY,
    peloton: null,
    waveSummaries: [],
    waypointFlows: [],
    cutoffSummaries: [],
    weatherExposures: [],
    weatherSegmentExposures: [],
    observations: [],
    issues,
    inputSnapshot: {
      participantCount,
      planAnchorCount: 0,
      planAnchorCoveragePct: 0,
      performanceProviderCounts: { itra: 0, utmb: 0 },
      genericEstimateCount: participantCount,
      primaryProvider: null,
      bucketMinutes: input.config.flow.bucketMinutes,
    },
    metadata: metadataOf(input, inputHash),
    members: [],
  };
}

function metadataOf(input: RaceIntelligenceInput, inputHash: string) {
  return {
    mode: input.mode,
    algorithmVersion: input.config.algorithmVersion,
    configVersion: input.config.configVersion,
    calibrationVersion: input.calibrationVersion,
    inputHash,
  };
}

/** Les points qui méritent un flux (§75) ou portent une barrière. */
function candidateWaypoints(model: Model, input: RaceIntelligenceInput): Waypoint[] {
  const withCutoff = new Set(input.race.cutoffs.map((cutoff) => cutoff.raceWaypointId));
  const types = new Set<string>(input.config.flow.waypointTypes);
  return model.waypoints.filter(
    (waypoint) =>
      waypoint.type !== 'start' && (types.has(waypoint.type) || withCutoff.has(waypoint.id)),
  );
}

export function calculateRaceIntelligence(input: RaceIntelligenceInput): RaceIntelligenceResult {
  const { config } = input;
  const inputHash = computeRaceIntelligenceInputHash(input);

  if (!productionAllowed(input.mode, config, input.calibrationVersion)) {
    return closed(input, inputHash, 'error', 0, [
      { code: 'RI_PRODUCTION_NOT_APPROVED', entityId: null, count: null },
    ]);
  }

  const model = buildModel(input);
  const n = model.participants.length;
  if (n === 0) {
    return closed(input, inputHash, 'insufficient', 0, [
      { code: 'RI_NO_PARTICIPANTS', entityId: null, count: 0 },
    ]);
  }
  if (n < config.privacy.minGroupSize) {
    // §106 : sous 10, aucune sortie analytique, pas même la couverture.
    return closed(input, inputHash, 'insufficient', n, [
      { code: 'RI_PRIVACY_GROUP_TOO_SMALL', entityId: null, count: null },
    ]);
  }

  const issues = [...model.issues];
  const planAnchorCount = model.anchors.size;
  const planAnchorCoveragePct = pct(planAnchorCount, n);

  // §46 : sans cohorte d'ancrage suffisante, pas de flux — pas de faux modèle (§47).
  const anchorsReady =
    planAnchorCount >= config.anchors.minPlanAnchorsTotal &&
    planAnchorCoveragePct >= config.anchors.minPlanAnchorCoveragePct;
  if (!anchorsReady) {
    issues.push({ code: 'RI_PLAN_ANCHORS_INSUFFICIENT', entityId: null, count: planAnchorCount });
  }

  const readyWaypoints: Waypoint[] = [];
  if (anchorsReady) {
    for (const waypoint of candidateWaypoints(model, input)) {
      const count = model.raceCohort.values.get(waypoint.id)?.arrival.length ?? 0;
      if (count >= config.anchors.minPlanAnchorsPerWaypoint) {
        readyWaypoints.push(waypoint);
      } else {
        issues.push({ code: 'RI_WAYPOINT_ANCHORS_INSUFFICIENT', entityId: waypoint.id, count });
      }
    }
  }
  const flowsReady = readyWaypoints.length > 0;
  if (!flowsReady) issues.push({ code: 'RI_FLOW_UNAVAILABLE', entityId: null, count: null });

  // Source de chaque participant à chaque point, et son rôle dans le run.
  const sources = new Map<string, Map<string, Source>>();
  const members: RunMember[] = [];
  let mappedCount = 0;
  let nonMonotonic = 0;
  for (const participant of model.participants) {
    const anchor = model.anchors.get(participant.id);
    const cohort = model.cohortOf.get(participant.id) ?? model.raceCohort;
    const perPoint = new Map<string, Source>();
    if (anchor !== undefined) {
      members.push({
        participantRaceId: participant.id,
        signalType: 'plan',
        racePlanId: anchor.racePlanId,
        performanceSignalId: null,
      });
      for (const waypoint of readyWaypoints) {
        const point = anchor.elapsed.get(waypoint.id);
        // Un Plan qui ne couvre pas ce point : le participant y compte dans le pool.
        perPoint.set(
          waypoint.id,
          point === undefined ? { kind: 'generic', cohort } : { kind: 'plan', ...point },
        );
      }
      sources.set(participant.id, perPoint);
      continue;
    }

    const signal = model.signals.get(participant.id);
    const timeline =
      signal !== undefined && flowsReady
        ? mappedTimeline(model, participant, readyWaypoints, config)
        : null;
    if (signal !== undefined && flowsReady && timeline === null) nonMonotonic += 1;

    if (signal !== undefined && (timeline !== null || !flowsReady)) {
      // Sans flux, le signal compte pour la couverture et la dispersion seulement.
      mappedCount += 1;
      members.push({
        participantRaceId: participant.id,
        signalType: 'performance',
        racePlanId: null,
        performanceSignalId: signal.signalId,
      });
    } else {
      members.push({
        participantRaceId: participant.id,
        signalType: 'generic',
        racePlanId: null,
        performanceSignalId: null,
      });
    }
    for (const waypoint of readyWaypoints) {
      const point = timeline?.get(waypoint.id);
      perPoint.set(
        waypoint.id,
        point === undefined ? { kind: 'generic', cohort } : { kind: 'mapped', ...point },
      );
    }
    sources.set(participant.id, perPoint);
  }
  if (nonMonotonic > 0) {
    issues.push({ code: 'RI_MAPPING_NON_MONOTONIC', entityId: null, count: nonMonotonic });
  }

  const usableSignalCount = planAnchorCount + mappedCount;
  const coveragePct = pct(usableSignalCount, n);
  const coverage: RaceIntelligenceCoverage = {
    participantCount: n,
    planCount: planAnchorCount,
    performanceCount: mappedCount,
    genericCount: n - usableSignalCount,
    usableSignalCount,
    coveragePct,
    coverageLabel: coverageLabelOf(coveragePct, config),
    planAnchorCount,
    planAnchorCoveragePct,
    providerCounts: model.providerCounts,
    primaryProvider: model.primaryProvider,
    secondaryProvider: model.secondaryProvider,
  };

  // Vagues affichables : celles d'au moins 10 participants éligibles (§66, §82).
  const waveIds = [...new Set(input.race.waves.map((wave) => wave.id))].sort(byText);
  const waveSizes = new Map(
    waveIds.map((waveId) => [
      waveId,
      model.participants.filter((participant) => participant.waveId === waveId).length,
    ]),
  );
  const displayableWaves = new Set(
    waveIds.filter((waveId) => (waveSizes.get(waveId) ?? 0) >= config.privacy.minGroupSize),
  );

  const raceDispersion = calculateDispersion(model, model.participants, config);
  const waveSummaries = calculateWaveDispersion(model, waveIds, config);

  const waypointFlows: WaypointFlowResult[] = [];
  const flowWaypointTypes = new Set<string>(config.flow.waypointTypes);
  for (const waypoint of readyWaypoints.filter((point) => flowWaypointTypes.has(point.type))) {
    const contributions = buildContributions(model, sources, waypoint, 'arrival', config);
    const flow = aggregateWaypointFlow(waypoint.id, contributions, n, displayableWaves, config);
    if (flow !== null) waypointFlows.push(flow);
  }

  const cutoffSummaries: CutoffSummaryResult[] = [];
  const ready = new Map(readyWaypoints.map((waypoint) => [waypoint.id, waypoint]));
  for (const cutoff of [...input.race.cutoffs].sort((left, right) => byText(left.id, right.id))) {
    const waypoint = ready.get(cutoff.raceWaypointId);
    const cutoffMs = Date.parse(cutoff.cutoffDatetime);
    if (waypoint === undefined || !Number.isFinite(cutoffMs)) {
      issues.push({ code: 'RI_CUTOFF_UNAVAILABLE', entityId: cutoff.id, count: null });
      continue;
    }
    const contributions = buildContributions(model, sources, waypoint, cutoff.basis, config);
    const summary = calculateCutoffSummary(
      { id: cutoff.id, raceWaypointId: cutoff.raceWaypointId, cutoffMs, basis: cutoff.basis },
      contributions,
      displayableWaves,
      config,
    );
    if (summary === null) {
      issues.push({ code: 'RI_CUTOFF_UNAVAILABLE', entityId: cutoff.id, count: null });
    } else {
      cutoffSummaries.push(summary);
    }
  }

  // RI15 (§85, §156) : une Condition ne s'expose qu'à un point dont le flux
  // existe ; sans flux, pas d'heure de passage, donc pas d'exposition.
  const weatherExposures: WeatherExposureResult[] = [];
  const weatherSegmentExposures: WeatherSegmentExposureResult[] = [];
  if (config.weather !== null) {
    const flowPoints = new Map(
      readyWaypoints
        .filter((waypoint) => waypointFlows.some((flow) => flow.raceWaypointId === waypoint.id))
        .map((waypoint) => [waypoint.id, waypoint]),
    );
    const conditions = [...(input.weatherConditions ?? [])].sort(
      (left, right) =>
        byText(left.raceWaypointId, right.raceWaypointId) ||
        Date.parse(left.startDatetime) - Date.parse(right.startDatetime) ||
        byText(left.conditionType, right.conditionType),
    );
    for (const condition of conditions) {
      const waypoint = flowPoints.get(condition.raceWaypointId);
      if (waypoint === undefined) continue;
      const exposure = calculateWeatherExposure(
        condition,
        buildContributions(model, sources, waypoint, 'arrival', config),
        waveSizes,
        displayableWaves,
        config,
      );
      if (exposure !== null && exposure.expectedExposedCount >= config.weather.minExpectedExposed) {
        weatherExposures.push(exposure);
      }
    }

    // §87, §88 (beta.3) : un tronçon s'expose si son passage est estimé à ses
    // deux bouts — un point de flux, ou le départ pour l'entrée.
    if (config.weather.segments) {
      const byId = new Map(model.waypoints.map((waypoint) => [waypoint.id, waypoint]));
      const segments = new Map(
        (input.race.segments ?? []).flatMap((segment) => {
          const from = byId.get(segment.fromWaypointId);
          const to = flowPoints.get(segment.toWaypointId);
          if (from === undefined || to === undefined) return [];
          if (from.type !== 'start' && !flowPoints.has(from.id)) return [];
          return [[segment.id, { from, to }] as const];
        }),
      );
      const segmentConditions = [...(input.weatherSegmentConditions ?? [])].sort(
        (left, right) =>
          byText(left.raceSegmentId, right.raceSegmentId) ||
          Date.parse(left.startDatetime) - Date.parse(right.startDatetime) ||
          byText(left.conditionType, right.conditionType),
      );
      for (const condition of segmentConditions) {
        const segment = segments.get(condition.raceSegmentId);
        if (segment === undefined) continue;
        const exposure = calculateSegmentExposure(
          condition,
          { fromWaypointId: segment.from.id, toWaypointId: segment.to.id },
          buildSegmentContributions(model, sources, segment.from, segment.to, config),
          waveSizes,
          displayableWaves,
          config,
        );
        if (
          exposure !== null &&
          exposure.expectedExposedCount >= config.weather.minExpectedExposed
        ) {
          weatherSegmentExposures.push(exposure);
        }
      }
    }
  }

  const readiness: RaceIntelligenceReadiness = {
    peloton:
      raceDispersion.basis !== null || waveSummaries.some((summary) => summary.basis !== null),
    flows: waypointFlows.length > 0,
    cutoffs: cutoffSummaries.length > 0,
    weatherExposure: weatherExposures.length > 0 || weatherSegmentExposures.length > 0,
  };

  const observations = buildRaceIntelligenceObservations(
    coverage,
    readiness,
    waveSummaries,
    waypointFlows,
    cutoffSummaries,
    weatherExposures,
    config,
  );

  return {
    status: readiness.flows || readiness.peloton ? 'ok' : 'insufficient',
    coverage,
    readiness,
    peloton: pelotonOf(raceDispersion),
    waveSummaries,
    waypointFlows,
    cutoffSummaries,
    weatherExposures,
    weatherSegmentExposures,
    observations,
    issues,
    inputSnapshot: {
      participantCount: n,
      planAnchorCount,
      planAnchorCoveragePct,
      performanceProviderCounts: model.providerCounts,
      genericEstimateCount: coverage.genericCount,
      primaryProvider: model.primaryProvider,
      bucketMinutes: config.flow.bucketMinutes,
    },
    metadata: metadataOf(input, inputHash),
    members: members.sort((left, right) => byText(left.participantRaceId, right.participantRaceId)),
  };
}
