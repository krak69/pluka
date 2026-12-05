import type { RaceIntelligenceConfig } from './config.js';
import type { CutoffBasis } from './contracts.js';
import { halfWidthSeconds, triangularCdf } from './kernels.js';
import { byText } from './math.js';
import { valuesAt, type Cohort, type Model, type Source, type Waypoint } from './model.js';

/**
 * Les contributions à un point — RACE_INTELLIGENCE §25, §30, §42 à §44.
 *
 * Un participant avec Plan ou signal mappé est un kernel centré sur son
 * passage. Les participants sans signal ne reçoivent aucune heure : ils sont
 * comptés par groupe (cohorte, départ) et répartis selon la forme de la
 * cohorte de Plans, kernels élargis (§43). Rien d'individuel n'est conservé.
 */

export interface Kernel {
  readonly centerMs: number;
  readonly halfMs: number;
  readonly waveId: string | null;
}

export interface Pool {
  readonly count: number;
  readonly startMs: number;
  readonly waveId: string | null;
  /** Écoulés de la cohorte au point, en secondes, triés. */
  readonly elapsed: readonly number[];
  readonly widening: number;
}

export interface Contributions {
  readonly kernels: readonly Kernel[];
  readonly pools: readonly Pool[];
  /** Participants modélisés par un Plan ou un signal à ce point. */
  readonly signalCount: number;
  readonly modeledCount: number;
}

export function buildContributions(
  model: Model,
  sources: ReadonlyMap<string, ReadonlyMap<string, Source>>,
  waypoint: Waypoint,
  basis: CutoffBasis,
  config: RaceIntelligenceConfig,
): Contributions {
  const kernels: Kernel[] = [];
  const pooled = new Map<
    string,
    { count: number; startMs: number; waveId: string | null; cohort: Cohort }
  >();

  for (const participant of model.participants) {
    const source = sources.get(participant.id)?.get(waypoint.id);
    if (source === undefined) continue;
    if (source.kind === 'generic') {
      const key = `${source.cohort.key}|${String(participant.startMs)}|${participant.waveId ?? ''}`;
      const entry = pooled.get(key) ?? {
        count: 0,
        startMs: participant.startMs,
        waveId: participant.waveId,
        cohort: source.cohort,
      };
      entry.count += 1;
      pooled.set(key, entry);
      continue;
    }
    const elapsed = basis === 'arrival' ? source.arrival : source.departure;
    const uncertainty =
      source.kind === 'plan' ? config.uncertainty.plan : config.uncertainty.performance;
    kernels.push({
      centerMs: participant.startMs + elapsed * 1000,
      halfMs: halfWidthSeconds(elapsed, uncertainty) * 1000,
      waveId: participant.waveId,
    });
  }

  const pools: Pool[] = [];
  for (const [, entry] of [...pooled.entries()].sort(([left], [right]) => byText(left, right))) {
    const values = valuesAt(model, entry.cohort, waypoint.id, config);
    if (values === null) continue;
    pools.push({
      count: entry.count,
      startMs: entry.startMs,
      waveId: entry.waveId,
      elapsed: values[basis],
      widening: config.uncertainty.generic.wideningFactor,
    });
  }

  const pooledCount = pools.reduce((total, pool) => total + pool.count, 0);
  return {
    kernels,
    pools,
    signalCount: kernels.length,
    modeledCount: kernels.length + pooledCount,
  };
}

/** Demi-largeur d'une ancre du pool générique, en millisecondes. */
export function poolHalfMs(
  elapsedSeconds: number,
  pool: Pool,
  config: RaceIntelligenceConfig,
): number {
  return halfWidthSeconds(elapsedSeconds, config.uncertainty.plan) * pool.widening * 1000;
}

/** P(passage < t) pour un membre du pool : moyenne des kernels de la cohorte. */
export function poolCdf(t: number, pool: Pool, config: RaceIntelligenceConfig): number {
  let total = 0;
  for (const elapsed of pool.elapsed) {
    total += triangularCdf(t, pool.startMs + elapsed * 1000, poolHalfMs(elapsed, pool, config));
  }
  return total / pool.elapsed.length;
}
