'use server';

import { DomainError, askPluka } from '@pluka/domain';

import { askContext } from '@/lib/ask';
import { dailyLimitMessage } from '@/lib/ask-limit';
import { requireSession } from '@/lib/session';

/**
 * Poser une question — 00_PRODUCT_SPEC §22 ; migration 0138. La question est
 * enregistrée ; la réponse arrive du worker, et l'écran se rafraîchit tant
 * qu'elle est attendue.
 */

export interface AskFormState {
  readonly error?: string;
  /** La conversation où la question a été posée. */
  readonly conversationId?: string;
  /** Change à chaque envoi réussi : le champ se vide. */
  readonly sentAt?: number;
}

export async function askPlukaAction(_state: AskFormState, form: FormData): Promise<AskFormState> {
  const participantRaceId = String(form.get('participantRaceId') ?? '');
  const conversation = String(form.get('conversationId') ?? '');
  const question = String(form.get('question') ?? '');
  const session = await requireSession(
    `/courses/${encodeURIComponent(participantRaceId)}/demander`,
  );

  try {
    const sent = await askPluka(askContext(session), {
      participantRaceId,
      conversationId: conversation === '' ? null : conversation,
      question,
    });
    return { conversationId: sent.conversationId, sentAt: Date.now() };
  } catch (error) {
    if (error instanceof DomainError) {
      if (error.code === 'validation') {
        return { error: 'Écris ta question, en 500 caractères au plus.' };
      }
      if (error.code === 'invalid_state') {
        return {
          error:
            error.details.reason === 'daily_limit'
              ? dailyLimitMessage(error.details.retryAt, new Date())
              : 'PLUKA cherche encore la réponse à ta question précédente.',
        };
      }
      if (error.code === 'not_found') return { error: 'Cette course n’est pas dans ton espace.' };
    }
    throw error;
  }
}
