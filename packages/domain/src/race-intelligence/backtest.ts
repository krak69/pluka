import { DbError, type Json } from '@pluka/db';
import {
  RACE_INTELLIGENCE_BACKTEST_VERSION,
  actualMarginShares,
  backtestCutoff,
  backtestFlow,
  histogramOf,
  summarizeBacktest,
  type CutoffBacktest,
  type FlowBacktest,
} from '@pluka/race-intelligence';
import { z } from 'zod';

import {
  forbiddenError,
  invalidStateError,
  notFoundError,
  parseCommand,
  validationError,
} from '../errors.js';
import type { RaceIntelligenceContext } from './organizer.js';

/**
 * Backtest pilote — RACE_INTELLIGENCE §120 à §123, §195.5 (RI17) ; 0137.
 *
 * L'équipe PLUKA importe, après la course, les temps de passage réels qu'elle
 * a le droit d'utiliser (§121). Le fichier est lu en mémoire puis oublié :
 * seuls l'histogramme des passages par point et les mesures sont conservés.
 * Une colonne qui n'est ni un point de la course ni la vague (nom, dossard…)
 * n'est jamais lue. Un point de moins de 10 passages n'entre pas au rapport.
 */

const MIN_PASSAGES = 10;
const MAX_CSV_LENGTH = 5_000_000;

const count = z.number().int().nonnegative();
const percent = z.coerce.number();

const inputSchema = z.object({
  raceId: z.string(),
  name: z.string(),
  startDatetime: z.string(),
  timezone: z.string(),
  waypoints: z.array(z.object({ id: z.string(), name: z.string() })),
  waves: z.array(z.object({ id: z.string(), name: z.string(), startDatetime: z.string() })),
  run: z
    .object({
      id: z.string(),
      completedAt: z.string(),
      algorithmVersion: z.string(),
      configVersion: z.string(),
      calibrationVersion: z.string().nullable(),
      flows: z.array(
        z.object({
          raceWaypointId: z.string(),
          bucketMinutes: count,
          modeledCount: count,
          buckets: z.array(
            z.object({
              start: z.string(),
              expectedCount: count,
              lowerEstimate: count,
              upperEstimate: count,
            }),
          ),
        }),
      ),
      cutoffs: z.array(
        z.object({
          raceCutoffId: z.string(),
          raceWaypointId: z.string(),
          cutoffDatetime: z.string(),
          basis: z.enum(['arrival', 'departure']),
          forecastPct: z.object({
            comfortable: percent,
            watch: percent,
            critical: percent,
            beyond: percent,
          }),
        }),
      ),
    })
    .nullable(),
});

export type RaceIntelligenceBacktestInput = z.infer<typeof inputSchema>;

const shares = z.object({
  comfortable: percent,
  watch: percent,
  critical: percent,
  beyond: percent,
});

const reportSchema = z.object({
  version: z.string(),
  rowCount: count,
  matchedWaypointCount: count,
  skippedCellCount: count,
  flows: z.array(
    z.object({
      raceWaypointId: z.string(),
      bucketMinutes: count,
      bucketCount: count,
      modeledCount: count,
      forecastCount: count,
      actualCount: count,
      peakErrorMinutes: z.number(),
      peakVolumeError: z.number(),
      emdMinutes: z.number(),
      maeCount: z.number(),
      rangeCoveragePct: z.number(),
    }),
  ),
  cutoffs: z.array(
    z.object({
      raceCutoffId: z.string(),
      actualCount: count,
      forecastPct: shares,
      actualPct: shares,
      maxAbsoluteErrorPct: z.number(),
    }),
  ),
  summary: z.object({
    waypointCount: count,
    meanAbsolutePeakErrorMinutes: z.number().nullable(),
    meanEmdMinutes: z.number().nullable(),
    meanRangeCoveragePct: z.number().nullable(),
    cutoffCount: count,
    meanMaxCutoffErrorPct: z.number().nullable(),
  }),
});

const listSchema = z.array(
  z.object({
    id: z.string(),
    runId: z.string(),
    runCompletedAt: z.string(),
    algorithmVersion: z.string(),
    configVersion: z.string(),
    calibrationVersion: z.string().nullable(),
    version: z.string(),
    sourceLabel: z.string(),
    rowCount: count,
    createdAt: z.string(),
    report: reportSchema,
  }),
);

export type RaceIntelligenceBacktest = z.infer<typeof listSchema>[number];
export type RaceIntelligenceBacktestReport = z.infer<typeof reportSchema>;

// ------------------------------------------------------------
// Lecture du fichier
// ------------------------------------------------------------

/** Nom comparable : sans accent, sans casse, espaces réduits. */
function normalized(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function cellsOf(line: string, separator: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index] as string;
    if (char === '"') {
      if (quoted && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === separator && !quoted) {
      cells.push(current.trim());
      current = '';
    } else {
      current += char;
    }
  }
  cells.push(current.trim());
  return cells;
}

/** Temps écoulé depuis le départ : `H:MM` ou `H:MM:SS`, heures au-delà de 24 comprises. */
export function elapsedSecondsOf(value: string): number | null {
  const match = /^(\d{1,3}):([0-5]\d)(?::([0-5]\d)(?:[.,]\d+)?)?$/.exec(value.trim());
  if (match === null) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0);
}

export interface ActualPassages {
  readonly rowCount: number;
  /** Colonnes reconnues comme points de la course. */
  readonly matchedWaypointCount: number;
  /** Cellules non vides qui ne sont pas un temps (abandon, « DNF »…). */
  readonly skippedCellCount: number;
  /** Instants de passage par point, en mémoire seulement. */
  readonly instants: ReadonlyMap<string, readonly number[]>;
}

/**
 * Les passages réels d'un CSV de résultats : une ligne par coureur, une
 * colonne par point nommé comme dans PLUKA, temps écoulés depuis le départ
 * de la course, ou de sa vague si une colonne « Vague » le dit.
 */
export function actualPassagesOf(
  csv: string,
  input: Pick<RaceIntelligenceBacktestInput, 'startDatetime' | 'waypoints' | 'waves'>,
  useCase = 'actualPassagesOf',
): ActualPassages {
  const lines = csv
    .replace(/^﻿/, '')
    .split(/\r?\n/)
    .filter((line) => line.trim() !== '');
  const header = lines[0];
  if (header === undefined) throw validationError(useCase, 'Le fichier est vide.');
  const separator = header.includes(';') ? ';' : header.includes('\t') ? '\t' : ',';
  const columns = cellsOf(header, separator).map(normalized);

  const byName = new Map<string, string[]>();
  for (const waypoint of input.waypoints) {
    const key = normalized(waypoint.name);
    byName.set(key, [...(byName.get(key) ?? []), waypoint.id]);
  }
  // Un nom porté par deux points est ambigu : la colonne n'est pas lue.
  const waypointAt = new Map<number, string>();
  columns.forEach((column, index) => {
    const ids = byName.get(column);
    if (ids?.length === 1) waypointAt.set(index, ids[0] as string);
  });
  if (waypointAt.size === 0) {
    throw validationError(useCase, 'Aucune colonne ne porte le nom d’un point de la course.');
  }
  const waveColumn = columns.indexOf('vague');
  const waveStart = new Map(
    input.waves.map((wave) => [normalized(wave.name), Date.parse(wave.startDatetime)]),
  );
  const raceStart = Date.parse(input.startDatetime);

  const instants = new Map<string, number[]>();
  let skipped = 0;
  const rows = lines.slice(1);
  rows.forEach((line, offset) => {
    const cells = cellsOf(line, separator);
    let start = raceStart;
    if (waveColumn >= 0 && (cells[waveColumn] ?? '') !== '') {
      const wave = waveStart.get(normalized(cells[waveColumn] as string));
      if (wave === undefined) {
        throw validationError(useCase, `Ligne ${String(offset + 2)} : vague inconnue.`);
      }
      start = wave;
    }
    for (const [index, waypointId] of waypointAt) {
      const value = cells[index] ?? '';
      if (value === '' || value === '-') continue;
      const seconds = elapsedSecondsOf(value);
      if (seconds === null) {
        skipped += 1;
        continue;
      }
      instants.set(waypointId, [...(instants.get(waypointId) ?? []), start + seconds * 1000]);
    }
  });

  if (rows.length < MIN_PASSAGES) {
    throw validationError(
      useCase,
      `Il faut au moins ${String(MIN_PASSAGES)} lignes de résultats pour comparer.`,
    );
  }
  return {
    rowCount: rows.length,
    matchedWaypointCount: waypointAt.size,
    skippedCellCount: skipped,
    instants,
  };
}

/** Le rapport : mesures et histogrammes agrégés, sans un seul instant individuel. */
export function backtestReportOf(
  run: NonNullable<RaceIntelligenceBacktestInput['run']>,
  passages: ActualPassages,
): { readonly report: RaceIntelligenceBacktestReport; readonly actual: Json } {
  const flows: FlowBacktest[] = [];
  const actual: { raceWaypointId: string; histogram: ReturnType<typeof histogramOf> }[] = [];
  for (const forecast of run.flows) {
    const instants = passages.instants.get(forecast.raceWaypointId) ?? [];
    if (instants.length < MIN_PASSAGES) continue;
    const histogram = histogramOf(instants);
    const result = backtestFlow(forecast, histogram);
    if (result === null) continue;
    flows.push(result);
    actual.push({ raceWaypointId: forecast.raceWaypointId, histogram });
  }
  const cutoffs: CutoffBacktest[] = [];
  for (const cutoff of run.cutoffs) {
    const instants = passages.instants.get(cutoff.raceWaypointId) ?? [];
    if (instants.length < MIN_PASSAGES) continue;
    const result = backtestCutoff(cutoff, actualMarginShares(instants, cutoff.cutoffDatetime));
    if (result !== null) cutoffs.push(result);
  }
  return {
    report: {
      version: RACE_INTELLIGENCE_BACKTEST_VERSION,
      rowCount: passages.rowCount,
      matchedWaypointCount: passages.matchedWaypointCount,
      skippedCellCount: passages.skippedCellCount,
      flows,
      cutoffs,
      summary: summarizeBacktest(flows, cutoffs),
    },
    actual: actual as unknown as Json,
  };
}

// ------------------------------------------------------------
// Cas d'usage — équipe PLUKA seulement (la base refuse les autres)
// ------------------------------------------------------------

function translate(error: unknown, useCase: string): unknown {
  if (!(error instanceof DbError)) return error;
  if (error.code === 'permission_denied') return forbiddenError(useCase);
  if (error.code === 'not_found') return notFoundError(useCase, 'course');
  if (error.code === 'invalid_state') {
    return invalidStateError(useCase, 'La prévision avant départ a changé : recommencez.');
  }
  return error;
}

const raceCommand = z.object({ raceId: z.string().uuid() });

export async function getRaceIntelligenceBacktestInput(
  context: RaceIntelligenceContext,
  command: { readonly raceId: string },
): Promise<RaceIntelligenceBacktestInput> {
  const useCase = 'getRaceIntelligenceBacktestInput';
  const { raceId } = parseCommand(raceCommand, command, useCase);
  const raw = await context.repositories.raceIntelligence
    .backtestInput(raceId)
    .catch((error: unknown) => {
      throw translate(error, useCase);
    });
  return inputSchema.parse(raw);
}

export async function listRaceIntelligenceBacktests(
  context: RaceIntelligenceContext,
  command: { readonly raceId: string },
): Promise<readonly RaceIntelligenceBacktest[]> {
  const useCase = 'listRaceIntelligenceBacktests';
  const { raceId } = parseCommand(raceCommand, command, useCase);
  const raw = await context.repositories.raceIntelligence
    .backtests(raceId)
    .catch((error: unknown) => {
      throw translate(error, useCase);
    });
  return listSchema.parse(raw);
}

const runCommand = raceCommand.extend({
  csv: z.string().min(1).max(MAX_CSV_LENGTH),
  sourceLabel: z.string().trim().min(3).max(300),
  rightsConfirmed: z.literal(true, {
    error: 'Confirmez que PLUKA a le droit d’utiliser ces résultats.',
  }),
});

/**
 * Compare la dernière prévision avant départ aux passages réels du fichier,
 * puis enregistre le rapport agrégé. Rend l'identifiant du rapport.
 */
export async function runRaceIntelligenceBacktest(
  context: RaceIntelligenceContext,
  command: {
    readonly raceId: string;
    readonly csv: string;
    readonly sourceLabel: string;
    readonly rightsConfirmed: boolean;
  },
): Promise<string> {
  const useCase = 'runRaceIntelligenceBacktest';
  const { raceId, csv, sourceLabel } = parseCommand(runCommand, command, useCase);
  const input = await getRaceIntelligenceBacktestInput(context, { raceId });
  if (input.run === null) {
    throw invalidStateError(useCase, 'Aucune analyse n’a été terminée avant le départ.');
  }
  const passages = actualPassagesOf(csv, input, useCase);
  const { report, actual } = backtestReportOf(input.run, passages);
  if (report.flows.length === 0) {
    throw validationError(
      useCase,
      `Aucun point n’a à la fois une prévision et au moins ${String(MIN_PASSAGES)} passages réels.`,
    );
  }
  return context.repositories.raceIntelligence
    .recordBacktest({
      raceId,
      runId: input.run.id,
      sourceLabel,
      rightsConfirmed: true,
      rowCount: passages.rowCount,
      report: { ...report, actual } as unknown as Json,
    })
    .catch((error: unknown) => {
      throw translate(error, useCase);
    });
}

export async function deleteRaceIntelligenceBacktest(
  context: RaceIntelligenceContext,
  command: { readonly backtestId: string; readonly confirmed: boolean },
): Promise<void> {
  const useCase = 'deleteRaceIntelligenceBacktest';
  const { backtestId } = parseCommand(
    z.object({ backtestId: z.string().uuid(), confirmed: z.literal(true) }),
    command,
    useCase,
  );
  await context.repositories.raceIntelligence.deleteBacktest(backtestId).catch((error: unknown) => {
    throw translate(error, useCase);
  });
}
