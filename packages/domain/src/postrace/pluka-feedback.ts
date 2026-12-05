import { z } from 'zod';

import {
  DbError,
  HELPED_MOST_VALUES,
  PLUKA_IMPROVE_AREAS,
  type HelpedMost,
  type ParticipantRaceRepository,
  type PlukaHelpLevel,
  type PlukaImproveArea,
  type PostRaceReviewRepository,
  type RunnerFeedbackRecord,
  type RunnerFeedbackRepository,
} from '@pluka/db';

import type { Actor } from '../authorization/organization-role.js';
import {
  forbiddenError,
  invalidStateError,
  notFoundError,
  parseCommand,
  validationError,
} from '../errors.js';

/**
 * « Et PLUKA ? » et les retours coureurs — 00_PRODUCT_SPEC §23 ; migration
 * 0130 ; prototype, `postPluka`, `postPlukaAreas` ; décisions du 2026-12-05.
 *
 * Après son bilan, tout coureur peut dire à l'équipe PLUKA si PLUKA l'a aidé,
 * ce qu'il faudrait améliorer en priorité, et un mot libre. Jamais publié,
 * jamais lu par l'organisation ; renvoyer remplace l'envoi précédent.
 *
 * L'équipe PLUKA lit ces réponses, avec « le plus aidé » du bilan, sans
 * identité : des totaux, au global et par course, et les mots libres avec leur
 * course et leur date.
 */

export const PLUKA_FEEDBACK_TEXT_MAX = 2000;

export interface PlukaFeedbackContext {
  readonly repositories: {
    readonly participantRaces: Pick<ParticipantRaceRepository, 'findById'>;
    readonly postRaceReviews: Pick<PostRaceReviewRepository, 'sendPlukaFeedback'>;
  };
  readonly actor: Actor;
}

const sendCommand = z
  .object({
    participantRaceId: z.uuid(),
    help: z.enum(['a_lot', 'a_little', 'not_really']).nullable(),
    areas: z.array(z.enum(PLUKA_IMPROVE_AREAS)).max(PLUKA_IMPROVE_AREAS.length),
    text: z
      .string()
      .trim()
      .max(PLUKA_FEEDBACK_TEXT_MAX, `${String(PLUKA_FEEDBACK_TEXT_MAX)} caractères au plus.`)
      .nullable()
      .transform((value) => (value === null || value === '' ? null : value)),
  })
  .strict();

export type SendPlukaFeedbackCommand = z.input<typeof sendCommand>;

/** Envoyer, ou renvoyer, « Et PLUKA ? ». Il faut au moins une réponse. */
export async function sendPlukaFeedback(
  context: PlukaFeedbackContext,
  input: unknown,
): Promise<void> {
  const useCase = 'sendPlukaFeedback';
  const command = parseCommand(sendCommand, input, useCase);
  if (command.help === null && command.areas.length === 0 && command.text === null) {
    throw validationError(useCase, 'aucune réponse', { help: 'Choisis au moins une réponse.' });
  }

  const participation = await context.repositories.participantRaces.findById(
    command.participantRaceId,
  );
  // La course d'un autre n'existe pas pour ce coureur (03_PRIVACY_RLS §56).
  if (
    participation === null ||
    participation.userId !== context.actor.userId ||
    participation.status === 'archived'
  ) {
    throw notFoundError(useCase, 'Participation');
  }

  try {
    await context.repositories.postRaceReviews.sendPlukaFeedback({
      participantRaceId: command.participantRaceId,
      help: command.help,
      areas: [...new Set(command.areas)],
      text: command.text,
    });
  } catch (error) {
    if (error instanceof DbError && error.code === 'not_found') {
      throw invalidStateError(useCase, 'fais d’abord ton bilan');
    }
    if (error instanceof DbError && error.code === 'permission_denied') {
      throw forbiddenError(useCase);
    }
    throw error;
  }
}

// --- Retours coureurs, pour l'équipe PLUKA ----------------------------------

export interface RunnerFeedbackContext {
  readonly repositories: { readonly runnerFeedback: RunnerFeedbackRepository };
}

export interface FeedbackCount<T extends string> {
  readonly value: T;
  readonly count: number;
}

export interface RunnerFeedbackTotals {
  /** Bilans qui ont répondu à l'une des deux questions. */
  readonly responses: number;
  /** Dont « Et PLUKA ? » envoyé. */
  readonly plukaSent: number;
  readonly help: Readonly<Record<PlukaHelpLevel, number>>;
  /** Du plus cité au moins cité ; les valeurs jamais citées sont omises. */
  readonly helpedMost: readonly FeedbackCount<HelpedMost>[];
  readonly improveAreas: readonly FeedbackCount<PlukaImproveArea>[];
}

export interface RunnerFeedbackRace extends RunnerFeedbackTotals {
  readonly eventName: string;
  readonly raceName: string;
  readonly editionYear: number;
  readonly raceDay: string;
}

export interface RunnerFeedbackComment {
  readonly eventName: string;
  readonly raceName: string;
  readonly editionYear: number;
  readonly sentOn: string;
  readonly text: string;
}

export interface RunnerFeedbackReport {
  readonly overall: RunnerFeedbackTotals;
  /** Les courses, de la plus récente à la plus ancienne. */
  readonly races: readonly RunnerFeedbackRace[];
  /** Les mots libres, du plus récent au plus ancien. */
  readonly comments: readonly RunnerFeedbackComment[];
}

function ranked<T extends string>(
  order: readonly T[],
  lists: readonly (readonly T[])[],
): FeedbackCount<T>[] {
  const counts = new Map<T, number>();
  for (const list of lists)
    for (const value of list) counts.set(value, (counts.get(value) ?? 0) + 1);
  return order
    .map((value) => ({ value, count: counts.get(value) ?? 0 }))
    .filter((entry) => entry.count > 0)
    .sort((left, right) => right.count - left.count);
}

/** Les totaux d'un ensemble de réponses — pur, testé à part. */
export function summarizeRunnerFeedback(
  rows: readonly RunnerFeedbackRecord[],
): RunnerFeedbackTotals {
  const help: Record<PlukaHelpLevel, number> = { a_lot: 0, a_little: 0, not_really: 0 };
  for (const row of rows) if (row.plukaHelp !== null) help[row.plukaHelp] += 1;
  return {
    responses: rows.length,
    plukaSent: rows.filter((row) => row.sentOn !== null).length,
    help,
    helpedMost: ranked(
      HELPED_MOST_VALUES,
      rows.map((row) => row.helpedMost),
    ),
    improveAreas: ranked(
      PLUKA_IMPROVE_AREAS,
      rows.map((row) => row.improveAreas),
    ),
  };
}

export async function getRunnerFeedbackReport(
  context: RunnerFeedbackContext,
): Promise<RunnerFeedbackReport> {
  let rows: readonly RunnerFeedbackRecord[];
  try {
    rows = await context.repositories.runnerFeedback.list();
  } catch (error) {
    if (error instanceof DbError && error.code === 'permission_denied') {
      throw forbiddenError('getRunnerFeedbackReport');
    }
    throw error;
  }

  const byRace = new Map<string, RunnerFeedbackRecord[]>();
  for (const row of rows) {
    const key = `${row.eventName}\u0000${row.raceName}\u0000${String(row.editionYear)}\u0000${row.raceDay}`;
    byRace.set(key, [...(byRace.get(key) ?? []), row]);
  }

  const races = [...byRace.values()]
    .map((group) => {
      const first = group[0] as RunnerFeedbackRecord;
      return {
        eventName: first.eventName,
        raceName: first.raceName,
        editionYear: first.editionYear,
        raceDay: first.raceDay,
        ...summarizeRunnerFeedback(group),
      };
    })
    .sort((left, right) => right.raceDay.localeCompare(left.raceDay));

  const comments = rows
    .filter(
      (row): row is RunnerFeedbackRecord & { text: string; sentOn: string } =>
        row.text !== null && row.sentOn !== null,
    )
    .map((row) => ({
      eventName: row.eventName,
      raceName: row.raceName,
      editionYear: row.editionYear,
      sentOn: row.sentOn,
      text: row.text,
    }))
    .sort((left, right) => right.sentOn.localeCompare(left.sentOn));

  return { overall: summarizeRunnerFeedback(rows), races, comments };
}
