import { z } from 'zod';

import { DbError, type AskRepository } from '@pluka/db';

import type { Actor } from '../authorization/organization-role.js';
import { invalidStateError, notFoundError, parseCommand } from '../errors.js';

/**
 * Demander à PLUKA, tranche 1 — 00_PRODUCT_SPEC §22 ; 05_ROUTES_FLOWS §12.7 ;
 * migration 0138 ; ACCEPTANCE AC-ASK-01 à 03.
 *
 * Le coureur pose une question sur sa course ; la réponse arrive du worker,
 * fondée sur les faits publiés et les sources de la course, ou dit qu'elle
 * n'a pas été trouvée. Informations de course seulement, pour toutes les
 * formules (04 §84) : aucune décision d'entitlement ici.
 */

export const ASK_QUESTION_MIN = 2;
export const ASK_QUESTION_MAX = 500;

export interface AskUseCaseContext {
  readonly repositories: { readonly ask: AskRepository };
  readonly actor: Actor;
}

const askCommand = z
  .object({
    participantRaceId: z.uuid(),
    conversationId: z.uuid().nullable(),
    question: z
      .string()
      .trim()
      .min(ASK_QUESTION_MIN, 'Écris ta question.')
      .max(ASK_QUESTION_MAX, `${String(ASK_QUESTION_MAX)} caractères au plus.`),
  })
  .strict();

export type AskPlukaCommand = z.input<typeof askCommand>;

/** Poser une question. Une seule en attente par conversation. */
export async function askPluka(
  context: AskUseCaseContext,
  input: unknown,
): Promise<{ readonly conversationId: string; readonly messageId: string }> {
  const useCase = 'askPluka';
  const command = parseCommand(askCommand, input, useCase);
  try {
    return await context.repositories.ask.ask(
      command.participantRaceId,
      command.conversationId,
      command.question,
    );
  } catch (error) {
    if (error instanceof DbError && error.code === 'invalid_state') {
      // 0146 : la base dit quand une place se libère ; absent, l'écran reste vague.
      const retryAt = /ASK_DAILY_LIMIT retry_at=(\S+Z)/.exec(error.message)?.[1];
      throw error.message.includes('ASK_DAILY_LIMIT')
        ? invalidStateError(useCase, 'limite du jour atteinte', {
            reason: 'daily_limit',
            ...(retryAt === undefined ? {} : { retryAt }),
          })
        : invalidStateError(useCase, 'une question attend encore sa réponse', {
            reason: 'pending',
          });
    }
    // La participation d'un autre n'existe pas pour ce coureur (03 §56).
    if (error instanceof DbError && error.code === 'permission_denied') {
      throw notFoundError(useCase, 'Participation');
    }
    throw error;
  }
}

// --- Lecture -----------------------------------------------------------------

export type AskAnswerStatus = 'pending' | 'answered' | 'not_found' | 'unavailable';

export interface AskCitationView {
  readonly sourceType: string | null;
  readonly title: string | null;
  readonly url: string | null;
  /** Date de publication déclarée du document, sinon sa date de capture. */
  readonly date: string | null;
  readonly pageStart: number | null;
  readonly pageEnd: number | null;
  readonly sectionLabel: string | null;
  readonly excerpt: string | null;
  /** Le niveau de confiance d'un fait cité ; nul pour un passage de document. */
  readonly trustLevel: AskTrustLevel | null;
  /**
   * 0144 : la donnée du coureur citée — son Plan, sa nutrition, ses sacs, son
   * assistance ou ses Conditions ; nul pour une information de la course.
   */
  readonly personalSource: AskPersonalSourceView | null;
  /** La version du Plan cité, et quand elle a été calculée. */
  readonly planVersion: number | null;
  readonly planGeneratedAt: string | null;
  /** Quand la prévision citée a été récupérée. */
  readonly forecastFetchedAt: string | null;
}

export type AskPersonalSourceView = 'plan' | 'nutrition' | 'bags' | 'assistance' | 'conditions';
const PERSONAL_SOURCES: readonly AskPersonalSourceView[] = [
  'plan',
  'nutrition',
  'bags',
  'assistance',
  'conditions',
];

export type AskTrustLevel =
  'official' | 'pluka_validated' | 'community' | 'external_forecast' | 'estimated';
const TRUST_LEVELS: readonly AskTrustLevel[] = [
  'official',
  'pluka_validated',
  'community',
  'external_forecast',
  'estimated',
];

export interface AskMessageView {
  readonly id: string;
  readonly role: 'user' | 'assistant';
  readonly content: string;
  /** Sur une question : son sort ; nul sur une réponse. */
  readonly answerStatus: AskAnswerStatus | null;
  readonly replyToMessageId: string | null;
  readonly createdAt: string;
  readonly citations: readonly AskCitationView[];
}

export interface AskConversationView {
  readonly id: string;
  readonly title: string | null;
  readonly messages: readonly AskMessageView[];
  readonly conversations: readonly {
    readonly id: string;
    readonly title: string | null;
    readonly updatedAt: string;
  }[];
  /** Vrai tant qu'une question attend sa réponse : l'écran se rafraîchit. */
  readonly pending: boolean;
}

type Row = Readonly<Record<string, unknown>>;
const str = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const rows = (value: unknown): Row[] =>
  Array.isArray(value)
    ? value.filter((item): item is Row => typeof item === 'object' && item !== null)
    : [];
const ANSWER_STATUSES: readonly AskAnswerStatus[] = [
  'pending',
  'answered',
  'not_found',
  'unavailable',
];

function citationOf(row: Row): AskCitationView {
  const declared = str(row['declaredPublishedAt']);
  const retrieved = str(row['retrievedAt']);
  return {
    sourceType: str(row['sourceType']),
    title: str(row['title']),
    url: str(row['url']),
    date: (declared ?? retrieved)?.slice(0, 10) ?? null,
    pageStart: num(row['pageStart']),
    pageEnd: num(row['pageEnd']),
    sectionLabel: str(row['sectionLabel']),
    excerpt: str(row['excerpt']),
    trustLevel: TRUST_LEVELS.find((level) => level === row['trustLevel']) ?? null,
    personalSource: PERSONAL_SOURCES.find((source) => source === row['personalSource']) ?? null,
    planVersion: num(row['planVersion']),
    planGeneratedAt: str(row['planGeneratedAt']),
    forecastFetchedAt: str(row['forecastFetchedAt']),
  };
}

/** Le payload de la base, ramené à une vue typée. Exporté pour les tests. */
export function askConversationOf(payload: unknown): AskConversationView | null {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return null;
  const row = payload as Row;
  const id = str(row['id']);
  if (id === null) return null;

  const messages: AskMessageView[] = rows(row['messages']).flatMap((message) => {
    const messageId = str(message['id']);
    const role = message['role'];
    if (messageId === null || (role !== 'user' && role !== 'assistant')) return [];
    const status = str(message['answerStatus']);
    return [
      {
        id: messageId,
        role,
        content: str(message['content']) ?? '',
        answerStatus: ANSWER_STATUSES.find((value) => value === status) ?? null,
        replyToMessageId: str(message['replyToMessageId']),
        createdAt: str(message['createdAt']) ?? '',
        citations: rows(message['citations']).map(citationOf),
      },
    ];
  });

  return {
    id,
    title: str(row['title']),
    messages,
    conversations: rows(row['conversations']).flatMap((conversation) => {
      const conversationId = str(conversation['id']);
      return conversationId === null
        ? []
        : [
            {
              id: conversationId,
              title: str(conversation['title']),
              updatedAt: str(conversation['updatedAt']) ?? '',
            },
          ];
    }),
    pending: messages.some((message) => message.answerStatus === 'pending'),
  };
}

const readCommand = z
  .object({ participantRaceId: z.uuid(), conversationId: z.uuid().nullable() })
  .strict();

/** Une conversation (la plus récente par défaut) ; nul s'il n'y en a aucune. */
export async function getAskConversation(
  context: AskUseCaseContext,
  input: unknown,
): Promise<AskConversationView | null> {
  const useCase = 'getAskConversation';
  const command = parseCommand(readCommand, input, useCase);
  try {
    return askConversationOf(
      await context.repositories.ask.conversation(
        command.participantRaceId,
        command.conversationId,
      ),
    );
  } catch (error) {
    if (error instanceof DbError && error.code === 'permission_denied') {
      throw notFoundError(useCase, 'Participation');
    }
    throw error;
  }
}
