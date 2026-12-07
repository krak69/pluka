import type { Json } from '../generated/database.types.js';
import { defineRepository, type RepositoryContext } from '../repository.js';
import { unwrap, unwrapMaybe } from '../results.js';

/*
 * Demander à PLUKA — migration 0138 ; 00_PRODUCT_SPEC §22 ; 03_PRIVACY_RLS §63.
 *
 * Le coureur pose et relit par deux fonctions qui vérifient qu'il est le
 * propriétaire de la participation. Aucune écriture directe des tables : la
 * réponse est écrite par le worker.
 */

export interface AskRepository {
  ask(
    participantRaceId: string,
    conversationId: string | null,
    question: string,
  ): Promise<{ readonly conversationId: string; readonly messageId: string }>;
  /** Nul : aucune conversation sur cette course. Payload brut, lu par le domaine. */
  conversation(participantRaceId: string, conversationId: string | null): Promise<Json | null>;
}

export const askRepository = defineRepository<AskRepository>((context) => ({
  async ask(participantRaceId, conversationId, question) {
    const data = unwrap(
      await context.client.rpc('ask_pluka', {
        p_participant_race_id: participantRaceId,
        // Nul : une nouvelle conversation. Le type généré ne connaît pas l'absence.
        p_conversation_id: conversationId as string,
        p_question: question,
      }),
      'ask_pluka',
    ) as { conversationId?: unknown; messageId?: unknown };
    return { conversationId: String(data.conversationId), messageId: String(data.messageId) };
  },

  async conversation(participantRaceId, conversationId) {
    return unwrapMaybe(
      await context.client.rpc('ask_pluka_conversation', {
        p_participant_race_id: participantRaceId,
        p_conversation_id: conversationId as string,
      }),
      'ask_pluka_conversation',
    );
  },
}));

export interface AskRepositories {
  readonly ask: AskRepository;
}

export function createAskRepositories(context: RepositoryContext): AskRepositories {
  return { ask: askRepository(context) };
}
