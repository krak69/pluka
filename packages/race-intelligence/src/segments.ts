import type { RaceIntelligenceConfig } from './config.js';
import type { WeatherSegmentConditionInput, WeatherSegmentExposureResult } from './contracts.js';
import { halfWidthSeconds, triangularCdf } from './kernels.js';
import { byText } from './math.js';
import type { Anchor, Cohort, Model, Source, Waypoint } from './model.js';
import { aggregateExposure, periodOf, type ExposureTerm } from './weather.js';

/**
 * Exposition d'un tronçon — RACE_INTELLIGENCE §87, §88 (beta.3).
 *
 * Un participant est exposé si sa traversée estimée, de son départ du point
 * d'entrée à son arrivée au point de sortie, chevauche la période (§87).
 * Entrée et sortie viennent de la même trajectoire : son Plan, son signal
 * mappé (le même quantile aux deux points), ou, pour le pool générique, les
 * couples entrée / sortie des Plans de sa cohorte — jamais deux
 * distributions triées séparément.
 *
 * L'incertitude est un décalage commun aux deux instants : un coureur en
 * avance à l'entrée l'est aussi à la sortie. Sa largeur est celle du kernel
 * à la sortie, la plus large des deux (§29). Alors
 * P(exposé) = F(fin − entrée) − F(début − sortie), F la CDF du kernel centré.
 * Un tronçon de longueur nulle redonne l'exposition au point (§85).
 */

interface TraversalKernel {
  readonly entryMs: number;
  readonly exitMs: number;
  readonly halfMs: number;
  readonly waveId: string | null;
}

interface TraversalPool {
  readonly count: number;
  readonly startMs: number;
  readonly waveId: string | null;
  /** Couples (entrée, sortie) écoulés en secondes, triés. */
  readonly pairs: readonly { readonly entry: number; readonly exit: number }[];
}

export interface SegmentContributions {
  readonly kernels: readonly TraversalKernel[];
  readonly pools: readonly TraversalPool[];
  readonly signalCount: number;
  readonly modeledCount: number;
}

/** P(traversée ∩ [from, to[ ≠ ∅) sous un décalage commun de demi-largeur `half`. */
export function traversalOverlap(
  from: number,
  to: number,
  entry: number,
  exit: number,
  half: number,
): number {
  return Math.max(0, triangularCdf(to - entry, 0, half) - triangularCdf(from - exit, 0, half));
}

/** Les Plans d'une cohorte : la course entière, ou une vague. */
function anchorsOf(model: Model, cohort: Cohort): Anchor[] {
  const all = [...model.anchors.values()];
  if (!cohort.key.startsWith('wave:')) return all;
  const waveId = cohort.key.slice('wave:'.length);
  return all.filter((anchor) => anchor.waveId === waveId);
}

function pairsOf(
  anchors: readonly Anchor[],
  from: Waypoint,
  to: Waypoint,
): { entry: number; exit: number }[] {
  const pairs: { entry: number; exit: number }[] = [];
  for (const anchor of anchors) {
    const entry = from.type === 'start' ? 0 : anchor.elapsed.get(from.id)?.departure;
    const exit = anchor.elapsed.get(to.id)?.arrival;
    if (entry === undefined || exit === undefined || exit < entry) continue;
    pairs.push({ entry, exit });
  }
  return pairs.sort((left, right) => left.entry - right.entry || left.exit - right.exit);
}

/** Les couples de la cohorte, ou ceux de la course si elle est trop mince (§38). */
function pairsAt(
  model: Model,
  cohort: Cohort,
  from: Waypoint,
  to: Waypoint,
  config: RaceIntelligenceConfig,
): { entry: number; exit: number }[] | null {
  const minimum = config.anchors.minPlanAnchorsPerWaypoint;
  const own = pairsOf(anchorsOf(model, cohort), from, to);
  if (own.length >= minimum) return own;
  const race = pairsOf([...model.anchors.values()], from, to);
  return race.length >= minimum ? race : null;
}

/** Entrée et sortie connues d'un participant : départ du point, arrivée au suivant. */
function traversalOf(
  from: Waypoint,
  entrySource: Source | undefined,
  exitSource: Source | undefined,
): { entry: number; exit: number; plan: boolean } | null {
  if (exitSource === undefined || exitSource.kind === 'generic') return null;
  if (from.type === 'start') {
    return { entry: 0, exit: exitSource.arrival, plan: exitSource.kind === 'plan' };
  }
  if (entrySource === undefined || entrySource.kind === 'generic') return null;
  if (exitSource.arrival < entrySource.departure) return null;
  return {
    entry: entrySource.departure,
    exit: exitSource.arrival,
    plan: entrySource.kind === 'plan' && exitSource.kind === 'plan',
  };
}

export function buildSegmentContributions(
  model: Model,
  sources: ReadonlyMap<string, ReadonlyMap<string, Source>>,
  from: Waypoint,
  to: Waypoint,
  config: RaceIntelligenceConfig,
): SegmentContributions {
  const kernels: TraversalKernel[] = [];
  const pooled = new Map<
    string,
    { count: number; startMs: number; waveId: string | null; cohort: Cohort }
  >();

  for (const participant of model.participants) {
    const perPoint = sources.get(participant.id);
    if (perPoint?.get(to.id) === undefined) continue;
    const traversal = traversalOf(from, perPoint.get(from.id), perPoint.get(to.id));
    if (traversal !== null) {
      const uncertainty = traversal.plan ? config.uncertainty.plan : config.uncertainty.performance;
      kernels.push({
        entryMs: participant.startMs + traversal.entry * 1000,
        exitMs: participant.startMs + traversal.exit * 1000,
        halfMs: halfWidthSeconds(traversal.exit, uncertainty) * 1000,
        waveId: participant.waveId,
      });
      continue;
    }
    // Sans trajectoire propre aux deux points : le pool de sa cohorte (§43).
    const cohort = model.cohortOf.get(participant.id) ?? model.raceCohort;
    const key = `${cohort.key}|${String(participant.startMs)}|${participant.waveId ?? ''}`;
    const entry = pooled.get(key) ?? {
      count: 0,
      startMs: participant.startMs,
      waveId: participant.waveId,
      cohort,
    };
    entry.count += 1;
    pooled.set(key, entry);
  }

  const pools: TraversalPool[] = [];
  for (const [, entry] of [...pooled.entries()].sort(([left], [right]) => byText(left, right))) {
    const pairs = pairsAt(model, entry.cohort, from, to, config);
    if (pairs === null) continue;
    pools.push({ count: entry.count, startMs: entry.startMs, waveId: entry.waveId, pairs });
  }

  const pooledCount = pools.reduce((total, pool) => total + pool.count, 0);
  return {
    kernels,
    pools,
    signalCount: kernels.length,
    modeledCount: kernels.length + pooledCount,
  };
}

export function calculateSegmentExposure(
  condition: WeatherSegmentConditionInput,
  segment: { readonly fromWaypointId: string; readonly toWaypointId: string },
  contributions: SegmentContributions,
  waveSizes: ReadonlyMap<string, number>,
  displayableWaves: ReadonlySet<string>,
  config: RaceIntelligenceConfig,
): WeatherSegmentExposureResult | null {
  const period = periodOf(condition);
  if (period === null) return null;
  const { from, to } = period;
  const widening = config.uncertainty.generic.wideningFactor;

  function* terms(): Generator<ExposureTerm> {
    for (const kernel of contributions.kernels) {
      yield {
        probability: traversalOverlap(from, to, kernel.entryMs, kernel.exitMs, kernel.halfMs),
        weight: 1,
        waveId: kernel.waveId,
      };
    }
    for (const pool of contributions.pools) {
      let mass = 0;
      for (const pair of pool.pairs) {
        mass += traversalOverlap(
          from,
          to,
          pool.startMs + pair.entry * 1000,
          pool.startMs + pair.exit * 1000,
          halfWidthSeconds(pair.exit, config.uncertainty.plan) * widening * 1000,
        );
      }
      yield { probability: mass / pool.pairs.length, weight: pool.count, waveId: pool.waveId };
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
  return core === null
    ? null
    : {
        raceSegmentId: condition.raceSegmentId,
        fromWaypointId: segment.fromWaypointId,
        toWaypointId: segment.toWaypointId,
        ...core,
      };
}
