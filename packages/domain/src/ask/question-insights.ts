import { z } from 'zod';

import { DbError, type QuestionInsightsRepository } from '@pluka/db';

import { forbiddenError, parseCommand, validationError } from '../errors.js';

/**
 * Questions participants agrégées — 00_PRODUCT_SPEC §34 ; migration 0139 ;
 * ACCEPTANCE AC-B2B-Q-01 à 04.
 *
 * Ce que les participants d'une course ont demandé à PLUKA ces 7 derniers
 * jours, en agrégés d'au moins 10 participants : les thèmes, les informations
 * publiées qui suscitent beaucoup de questions, et les thèmes restés sans
 * information publiée pour répondre. Aucun texte de question.
 */

export const QUESTION_THEMES = [
  'general',
  'start',
  'bib',
  'course',
  'gpx',
  'aid',
  'cutoff',
  'equipment',
  'assistance',
  'bag',
  'transport',
  'safety',
  'withdrawal',
  'rules',
  'contact',
  'weather',
  'other',
] as const;

export type QuestionTheme = (typeof QUESTION_THEMES)[number];

export interface QuestionInsightsContext {
  readonly repositories: { readonly questionInsights: QuestionInsightsRepository };
}

export interface QuestionThemeCount {
  readonly theme: QuestionTheme;
  readonly participantCount: number;
}

export interface MissingQuestion extends QuestionThemeCount {
  /** Une information publiée sur ce thème depuis le début de la fenêtre (0140). */
  readonly answerPublishedAt: string | null;
}

export interface DocumentedQuestion extends QuestionThemeCount {
  readonly factId: string;
  /** La valeur publiée du fait ; nulle s'il a été retiré depuis. */
  readonly value: string | null;
  readonly official: boolean;
}

export interface QuestionInsightsView {
  readonly windowDays: number;
  readonly minimumGroup: number;
  readonly generatedAt: string;
  readonly themes: readonly QuestionThemeCount[];
  readonly documented: readonly DocumentedQuestion[];
  readonly missing: readonly MissingQuestion[];
}

type Row = Readonly<Record<string, unknown>>;
const rows = (value: unknown): Row[] =>
  Array.isArray(value)
    ? value.filter((item): item is Row => typeof item === 'object' && item !== null)
    : [];
const themeOf = (value: unknown): QuestionTheme | null =>
  QUESTION_THEMES.find((theme) => theme === value) ?? null;
const countOf = (value: unknown): number | null =>
  typeof value === 'number' && Number.isInteger(value) && value >= 10 ? value : null;

function counts(value: unknown): QuestionThemeCount[] {
  return rows(value).flatMap((row) => {
    const theme = themeOf(row['theme']);
    const participantCount = countOf(row['participantCount']);
    return theme === null || participantCount === null ? [] : [{ theme, participantCount }];
  });
}

/**
 * Le payload de la base, ramené à une vue typée. Une ligne sous 10
 * participants est écartée, même si la base en rendait une. Exporté pour les tests.
 */
export function questionInsightsOf(payload: unknown): QuestionInsightsView {
  const row = (typeof payload === 'object' && payload !== null ? payload : {}) as Row;
  return {
    windowDays: typeof row['windowDays'] === 'number' ? row['windowDays'] : 7,
    minimumGroup: typeof row['minimumGroup'] === 'number' ? row['minimumGroup'] : 10,
    generatedAt: typeof row['generatedAt'] === 'string' ? row['generatedAt'] : '',
    themes: counts(row['themes']),
    documented: rows(row['documented']).flatMap((item) => {
      const theme = themeOf(item['theme']);
      const participantCount = countOf(item['participantCount']);
      const factId = typeof item['factId'] === 'string' ? item['factId'] : null;
      return theme === null || participantCount === null || factId === null
        ? []
        : [
            {
              theme,
              participantCount,
              factId,
              value: typeof item['value'] === 'string' ? item['value'] : null,
              official: item['official'] === true,
            },
          ];
    }),
    missing: counts(row['missing']).map((item) => {
      const source = rows(row['missing']).find((candidate) => candidate['theme'] === item.theme);
      const at = source?.['answerPublishedAt'];
      return { ...item, answerPublishedAt: typeof at === 'string' ? at : null };
    }),
  };
}

const command = z.object({ raceId: z.uuid() }).strict();

export async function getQuestionInsights(
  context: QuestionInsightsContext,
  input: unknown,
): Promise<QuestionInsightsView> {
  const useCase = 'getQuestionInsights';
  const { raceId } = parseCommand(command, input, useCase);
  try {
    return questionInsightsOf(await context.repositories.questionInsights.forRace(raceId));
  } catch (error) {
    if (error instanceof DbError && error.code === 'permission_denied') {
      throw forbiddenError(useCase);
    }
    throw error;
  }
}

/**
 * Les thèmes où l'organisation peut publier une réponse depuis un insight.
 * Le matériel porte une exigence structurée : il garde son formulaire (0045).
 */
export const ANSWERABLE_THEMES = QUESTION_THEMES.filter(
  (theme): theme is Exclude<QuestionTheme, 'equipment'> => theme !== 'equipment',
);

export const publishRaceAnswerCommandSchema = z
  .object({
    raceId: z.uuid(),
    theme: z.enum(ANSWERABLE_THEMES),
    text: z
      .string()
      .trim()
      .min(3, { error: 'rédige la réponse' })
      .max(1000, { error: '1 000 caractères au plus' }),
  })
  .strict();

/**
 * Réponse officielle — 00_PRODUCT_SPEC §34.2 ; AC-B2B-Q-05 ; migration 0140.
 * Un fait « Officielle » de la course, que Course affiche et que Demander à
 * PLUKA cite ensuite (AC-B2B-Q-06). La base juge l'autorité (éditeur ou plus).
 */
export async function publishRaceAnswer(
  context: QuestionInsightsContext,
  input: unknown,
): Promise<{ readonly factId: string }> {
  const useCase = 'publishRaceAnswer';
  const command = parseCommand(publishRaceAnswerCommandSchema, input, useCase);
  try {
    return {
      factId: await context.repositories.questionInsights.publishAnswer({
        raceId: command.raceId,
        category: command.theme,
        text: command.text,
      }),
    };
  } catch (error) {
    if (error instanceof DbError && error.code === 'permission_denied') {
      throw forbiddenError(useCase);
    }
    if (error instanceof DbError && error.code === 'not_found') {
      throw validationError(useCase, 'épreuve introuvable', { raceId: 'épreuve introuvable' });
    }
    throw error;
  }
}
