import { defineRepository, type RepositoryContext } from '../repository.js';
import { unwrapMaybe } from '../results.js';
import {
  HELPED_MOST_VALUES,
  PLUKA_IMPROVE_AREAS,
  type HelpedMost,
  type PlukaHelpLevel,
  type PlukaImproveArea,
} from './post-race.js';

/*
 * Retours coureurs, lus par l'équipe PLUKA — migration 0130 ; décisions du
 * 2026-12-05.
 *
 * Une ligne par bilan qui a répondu à « le plus aidé » ou à « Et PLUKA ? »,
 * sans compte ni nom : l'événement, la course, l'édition, le jour de la
 * course. Réservé à un `pluka_admin` : la base refuse tout autre appelant.
 */

export interface RunnerFeedbackRecord {
  readonly eventName: string;
  readonly raceName: string;
  readonly editionYear: number;
  /** Le jour de la course, dans son fuseau (`YYYY-MM-DD`). */
  readonly raceDay: string;
  readonly helpedMost: readonly HelpedMost[];
  readonly plukaHelp: PlukaHelpLevel | null;
  readonly improveAreas: readonly PlukaImproveArea[];
  readonly text: string | null;
  /** Nul : le coureur n'a pas envoyé « Et PLUKA ? ». */
  readonly sentOn: string | null;
}

export interface RunnerFeedbackRepository {
  list(): Promise<readonly RunnerFeedbackRecord[]>;
}

function known<T extends string>(values: readonly T[], raw: readonly string[] | null): T[] {
  return (raw ?? []).filter((value): value is T => (values as readonly string[]).includes(value));
}

export const runnerFeedbackRepository = defineRepository<RunnerFeedbackRepository>((context) => ({
  async list() {
    const rows = unwrapMaybe(
      await context.client.rpc('admin_runner_feedback'),
      'admin_runner_feedback',
    );
    return (rows ?? []).map((row) => ({
      eventName: row.event_name,
      raceName: row.race_name,
      editionYear: row.edition_year,
      raceDay: row.race_day,
      helpedMost: known(HELPED_MOST_VALUES, row.helped_most),
      plukaHelp: row.pluka_help,
      improveAreas: known(PLUKA_IMPROVE_AREAS, row.improve_areas),
      text: row.feedback_text,
      sentOn: row.sent_on,
    }));
  },
}));

export interface RunnerFeedbackRepositories {
  readonly runnerFeedback: RunnerFeedbackRepository;
}

export function createRunnerFeedbackRepositories(
  context: RepositoryContext,
): RunnerFeedbackRepositories {
  return { runnerFeedback: runnerFeedbackRepository(context) };
}
