import type { RaceIntelligenceConfig } from './config.js';
import type {
  CutoffBasis,
  ParticipantInput,
  PerformanceProvider,
  PlanAnchorInput,
  RaceIntelligenceInput,
  RaceIntelligenceIssue,
  RaceSnapshot,
} from './contracts.js';
import { ascending, byText, clamp, empiricalQuantile } from './math.js';
import { providerPercentiles } from './percentile.js';

/**
 * Le modèle temporel — RACE_INTELLIGENCE §14 à §46.
 *
 * Trois sources par participant et par point (§23) : son Plan (A), un signal
 * de performance mappé ordinalement sur la cohorte de Plans (B), ou le pool
 * générique (C). Tout est trié avant calcul : l'ordre d'entrée ne change
 * rien (RI37).
 */

export interface Participant {
  readonly id: string;
  readonly waveId: string | null;
  readonly startMs: number;
}

export interface Anchor {
  readonly participantRaceId: string;
  readonly racePlanId: string;
  readonly waveId: string | null;
  /** Par point : écoulé à l'arrivée et au départ, en secondes. */
  readonly elapsed: ReadonlyMap<string, { readonly arrival: number; readonly departure: number }>;
}

export interface Waypoint {
  readonly id: string;
  readonly sortOrder: number;
  readonly label: string;
  readonly type: string;
}

/** Une distribution d'écoulés triés, par point et par base. */
type Values = ReadonlyMap<string, Readonly<Record<CutoffBasis, readonly number[]>>>;

export interface Cohort {
  readonly key: string;
  readonly size: number;
  readonly values: Values;
}

/** Ce que l'on sait du passage d'un participant à un point. */
export type Source =
  | { readonly kind: 'plan'; readonly arrival: number; readonly departure: number }
  | { readonly kind: 'mapped'; readonly arrival: number; readonly departure: number }
  | { readonly kind: 'generic'; readonly cohort: Cohort };

export interface Model {
  readonly participants: readonly Participant[];
  readonly waypoints: readonly Waypoint[];
  readonly anchors: ReadonlyMap<string, Anchor>;
  readonly raceCohort: Cohort;
  /** Cohorte de chaque participant : celle de sa vague si assez dense (§38). */
  readonly cohortOf: ReadonlyMap<string, Cohort>;
  readonly signals: ReadonlyMap<
    string,
    { readonly provider: PerformanceProvider; readonly signalId: string; readonly value: number }
  >;
  readonly providerCounts: Record<PerformanceProvider, number>;
  readonly primaryProvider: PerformanceProvider | null;
  readonly secondaryProvider: PerformanceProvider | null;
  /** Percentile utilisé par participant sans Plan, dans son provider. */
  readonly percentiles: ReadonlyMap<string, number>;
  readonly validSignalsByProvider: ReadonlyMap<PerformanceProvider, ReadonlyMap<string, number>>;
  readonly issues: RaceIntelligenceIssue[];
}

function sortedWaypoints(race: RaceSnapshot): Waypoint[] {
  return [...race.waypoints]
    .sort((left, right) => left.sortOrder - right.sortOrder || byText(left.id, right.id))
    .map((waypoint) => ({
      id: waypoint.id,
      sortOrder: waypoint.sortOrder,
      label: waypoint.label,
      type: waypoint.type,
    }));
}

/**
 * Un Plan est une ancre s'il est cohérent (§37) : écoulés finis, positifs,
 * départ après arrivée, et strictement croissants dans l'ordre du parcours.
 */
function anchorOf(
  plan: PlanAnchorInput,
  participant: Participant,
  order: ReadonlyMap<string, number>,
): Anchor | null {
  const points = plan.waypoints
    .filter((point) => order.has(point.raceWaypointId))
    .sort(
      (left, right) =>
        (order.get(left.raceWaypointId) as number) - (order.get(right.raceWaypointId) as number),
    );
  if (points.length === 0) return null;

  const elapsed = new Map<string, { arrival: number; departure: number }>();
  let previous = -1;
  for (const point of points) {
    const { arrivalElapsedSeconds: arrival, departureElapsedSeconds: departure } = point;
    if (!Number.isFinite(arrival) || !Number.isFinite(departure)) return null;
    if (arrival < 0 || departure < arrival || arrival <= previous) return null;
    if (elapsed.has(point.raceWaypointId)) return null;
    elapsed.set(point.raceWaypointId, { arrival, departure });
    previous = departure;
  }
  return {
    participantRaceId: participant.id,
    racePlanId: plan.racePlanId,
    waveId: participant.waveId,
    elapsed,
  };
}

function cohortOfAnchors(key: string, anchors: readonly Anchor[]): Cohort {
  const collected = new Map<string, { arrival: number[]; departure: number[] }>();
  for (const anchor of anchors) {
    for (const [waypointId, point] of anchor.elapsed) {
      const entry = collected.get(waypointId) ?? { arrival: [], departure: [] };
      entry.arrival.push(point.arrival);
      entry.departure.push(point.departure);
      collected.set(waypointId, entry);
    }
  }
  const values = new Map<string, Record<CutoffBasis, readonly number[]>>();
  for (const [waypointId, entry] of collected) {
    values.set(waypointId, {
      arrival: ascending(entry.arrival),
      departure: ascending(entry.departure),
    });
  }
  return { key, size: anchors.length, values };
}

function participantOf(input: ParticipantInput): Participant | null {
  const startMs = Date.parse(input.effectiveStartDatetime);
  if (!Number.isFinite(startMs)) return null;
  return { id: input.participantRaceId, waveId: input.startWaveId, startMs };
}

export function buildModel(input: RaceIntelligenceInput): Model {
  const { config } = input;
  const issues: RaceIntelligenceIssue[] = [];
  const waypoints = sortedWaypoints(input.race);
  const order = new Map(waypoints.map((waypoint, index) => [waypoint.id, index]));
  const knownWaves = new Set(input.race.waves.map((wave) => wave.id));

  // §14 : le statut a déjà été traduit par le domaine ; un départ illisible
  // ou un doublon n'entrent pas dans le calcul.
  const participants: Participant[] = [];
  const seen = new Set<string>();
  for (const raw of [...input.participants].sort((left, right) =>
    byText(left.participantRaceId, right.participantRaceId),
  )) {
    if (seen.has(raw.participantRaceId)) continue;
    const participant = participantOf(raw);
    if (participant === null) continue;
    seen.add(participant.id);
    participants.push(
      participant.waveId !== null && !knownWaves.has(participant.waveId)
        ? { ...participant, waveId: null }
        : participant,
    );
  }
  const byId = new Map(participants.map((participant) => [participant.id, participant]));

  // Ancres : un Plan actif par participant éligible (§16, §37).
  const anchors = new Map<string, Anchor>();
  for (const plan of [...input.planAnchors].sort((left, right) =>
    byText(left.racePlanId, right.racePlanId),
  )) {
    const participant = byId.get(plan.participantRaceId);
    if (participant === undefined || anchors.has(participant.id)) continue;
    const anchor = anchorOf(plan, participant, order);
    if (anchor !== null) anchors.set(participant.id, anchor);
  }

  const anchorList = [...anchors.values()];
  const raceCohort = cohortOfAnchors('race', anchorList);
  const cohortOf = new Map<string, Cohort>();
  const waveCohorts = new Map<string, Cohort>();
  for (const wave of [...knownWaves].sort(byText)) {
    const members = anchorList.filter((anchor) => anchor.waveId === wave);
    if (members.length >= config.anchors.minPlanAnchorsPerWave) {
      waveCohorts.set(wave, cohortOfAnchors(`wave:${wave}`, members));
    }
  }
  for (const participant of participants) {
    cohortOf.set(
      participant.id,
      (participant.waveId === null ? undefined : waveCohorts.get(participant.waveId)) ?? raceCohort,
    );
  }

  // Signaux : une cohorte ordinale par provider, jamais mélangées (§18, §21).
  const validSignalsByProvider = new Map<PerformanceProvider, Map<string, number>>();
  const signalIds = new Map<string, Map<PerformanceProvider, string>>();
  let invalid = 0;
  for (const signal of [...input.performanceSignals].sort((left, right) =>
    byText(left.signalId, right.signalId),
  )) {
    if (!byId.has(signal.participantRaceId)) continue;
    if (!Number.isFinite(signal.value) || signal.value <= 0) {
      invalid += 1;
      continue;
    }
    const cohort = validSignalsByProvider.get(signal.provider) ?? new Map<string, number>();
    if (cohort.has(signal.participantRaceId)) continue;
    cohort.set(signal.participantRaceId, signal.value);
    validSignalsByProvider.set(signal.provider, cohort);
    const ids = signalIds.get(signal.participantRaceId) ?? new Map<PerformanceProvider, string>();
    ids.set(signal.provider, signal.signalId);
    signalIds.set(signal.participantRaceId, ids);
  }
  if (invalid > 0)
    issues.push({ code: 'RI_PERFORMANCE_SIGNAL_INVALID', entityId: null, count: invalid });

  const providerCounts: Record<PerformanceProvider, number> = {
    itra: validSignalsByProvider.get('itra')?.size ?? 0,
    utmb: validSignalsByProvider.get('utmb')?.size ?? 0,
  };
  const usable = config.mapping.providerPreference.filter(
    (provider) => providerCounts[provider] >= config.mapping.minProviderCohort,
  );
  for (const provider of config.mapping.providerPreference) {
    const count = providerCounts[provider];
    if (count > 0 && count < config.mapping.minProviderCohort) {
      issues.push({ code: 'RI_PERFORMANCE_COHORT_INSUFFICIENT', entityId: provider, count });
    }
  }
  const primaryProvider = usable[0] ?? null;
  const secondaryProvider = usable[1] ?? null;

  // Le signal retenu pour un participant sans Plan : le primaire s'il l'a,
  // sinon le secondaire — un participant n'est jamais compté deux fois (§21).
  const signals = new Map<
    string,
    { provider: PerformanceProvider; signalId: string; value: number }
  >();
  const percentiles = new Map<string, number>();
  const ranked = new Map<PerformanceProvider, Map<string, number>>();
  for (const provider of usable) {
    ranked.set(
      provider,
      providerPercentiles(
        validSignalsByProvider.get(provider) as Map<string, number>,
        config.providers[provider].direction,
      ),
    );
  }
  for (const participant of participants) {
    if (anchors.has(participant.id)) continue;
    for (const provider of usable) {
      const value = validSignalsByProvider.get(provider)?.get(participant.id);
      if (value === undefined) continue;
      signals.set(participant.id, {
        provider,
        signalId: signalIds.get(participant.id)?.get(provider) as string,
        value,
      });
      percentiles.set(participant.id, ranked.get(provider)?.get(participant.id) as number);
      break;
    }
  }

  return {
    participants,
    waypoints,
    anchors,
    raceCohort,
    cohortOf,
    signals,
    providerCounts,
    primaryProvider,
    secondaryProvider,
    percentiles,
    validSignalsByProvider,
    issues,
  };
}

/** Les écoulés d'une cohorte à un point, ou ceux de la course si elle est trop mince. */
export function valuesAt(
  model: Model,
  cohort: Cohort,
  waypointId: string,
  config: RaceIntelligenceConfig,
): Readonly<Record<CutoffBasis, readonly number[]>> | null {
  const minimum = config.anchors.minPlanAnchorsPerWaypoint;
  const own = cohort.values.get(waypointId);
  if (own !== undefined && own.arrival.length >= minimum) return own;
  const race = model.raceCohort.values.get(waypointId);
  if (race !== undefined && race.arrival.length >= minimum) return race;
  return null;
}

/**
 * La trajectoire mappée d'un participant (§30 à §40) : le même quantile lu à
 * chaque point. Rend `null` si elle n'est pas strictement croissante, même
 * après repli sur la cohorte cohérente : le participant rejoint alors le pool
 * générique, sans correction cachée (§40).
 */
export function mappedTimeline(
  model: Model,
  participant: Participant,
  readyWaypoints: readonly Waypoint[],
  config: RaceIntelligenceConfig,
): Map<string, { arrival: number; departure: number }> | null {
  const percentile = model.percentiles.get(participant.id);
  if (percentile === undefined) return null;
  // §33, §34 : percentile borné, puis meilleur rang = temps court.
  const quantile = 1 - clamp(percentile, config.mapping.minQuantile, config.mapping.maxQuantile);

  const attempt = (
    pick: (waypointId: string) => Readonly<Record<CutoffBasis, readonly number[]>> | null,
  ) => {
    const timeline = new Map<string, { arrival: number; departure: number }>();
    let previous = -1;
    for (const waypoint of readyWaypoints) {
      const values = pick(waypoint.id);
      if (values === null) return null;
      const arrival = empiricalQuantile(values.arrival, quantile);
      const departure = Math.max(arrival, empiricalQuantile(values.departure, quantile));
      if (arrival <= previous) return null;
      timeline.set(waypoint.id, { arrival, departure });
      previous = arrival;
    }
    return timeline;
  };

  const cohort = model.cohortOf.get(participant.id) ?? model.raceCohort;
  const first = attempt((waypointId) => valuesAt(model, cohort, waypointId, config));
  if (first !== null) return first;

  // Repli : la cohorte des Plans qui couvrent tous les points retenus (§39).
  const coherent = [...model.anchors.values()].filter((anchor) =>
    readyWaypoints.every((waypoint) => anchor.elapsed.has(waypoint.id)),
  );
  if (coherent.length < config.anchors.minPlanAnchorsPerWaypoint) return null;
  const coherentCohort = cohortOfAnchors('coherent', coherent);
  return attempt((waypointId) => coherentCohort.values.get(waypointId) ?? null);
}
