import { isNotificationError, sendPresentationRequest } from '@pluka/notifications';

import { formatForStorage, normalizeError, permanent, transient } from '../errors.js';
import { PLUKA_INBOX } from '../inbox.js';
import type { QueueMessage, WorkerPorts } from '../ports.js';

/**
 * Job `email.presentation_request` — migration 0152, file `pluka_email`.
 *
 *   demande en file → envoi à la boîte PLUKA, Reply-To à l'organisateur → effacée
 *
 * Le contenu n'est lu qu'ici, et n'est ni journalisé ni recopié : les logs ne
 * portent que l'identifiant de la demande (AGENTS §62). Envoyée ou abandonnée,
 * elle est effacée ; seule reste la trace sans contenu de la limite de débit.
 *
 * DÉGRADATION (01_ARCHITECTURE §35)
 *
 * Pas de fournisseur, ou fournisseur en panne : la demande reste en file et
 * l'envoi est retenté, jusqu'à MAX_ATTEMPTS. Au-delà, elle est abandonnée et
 * son contenu effacé.
 */

/** La boîte qui reçoit les demandes. */
export const PRESENTATION_INBOX = PLUKA_INBOX;

const MAX_ATTEMPTS = 5;

export type PresentationRequestOutcome =
  | { readonly kind: 'sent'; readonly requestId: string }
  | { readonly kind: 'already_done'; readonly requestId: string }
  | { readonly kind: 'retry'; readonly code: string }
  | { readonly kind: 'abandoned'; readonly code: string };

/** Reconnaît une demande de présentation parmi les messages de `pluka_email`. */
export function isPresentationRequestMessage(message: QueueMessage): boolean {
  return typeof message.payload.presentationRequestId === 'string';
}

export async function handlePresentationRequestMessage(
  ports: WorkerPorts,
  message: QueueMessage,
): Promise<PresentationRequestOutcome> {
  const requestId = message.payload.presentationRequestId;

  if (typeof requestId !== 'string') {
    ports.logger.error('demande de présentation illisible', { msgId: message.msgId });
    return { kind: 'abandoned', code: 'PAYLOAD_INVALID' };
  }

  let attempt = 0;
  try {
    if (ports.email === null) {
      throw transient('EMAIL_NOT_CONFIGURED', 'aucun fournisseur email configuré');
    }

    const claim = await ports.presentationRequests.claim(requestId);
    if (!claim.sendable) {
      ports.logger.info('demande de présentation sans envoi à faire', { requestId });
      return { kind: 'already_done', requestId };
    }
    attempt = claim.attempt;

    if (
      claim.eventName === null ||
      claim.contactName === null ||
      claim.contactEmail === null ||
      claim.body === null
    ) {
      throw permanent('CLAIM_INCOMPLETE', 'demande incomplète');
    }

    await sendPresentationRequest(ports.email, {
      idempotencyKey: `presentation-request:${requestId}`,
      notice: {
        recipientEmail: PRESENTATION_INBOX,
        eventName: claim.eventName,
        contactName: claim.contactName,
        contactEmail: claim.contactEmail,
        expectedParticipants: claim.expectedParticipants,
        body: claim.body,
      },
    });

    await ports.presentationRequests.complete(requestId);
    ports.logger.info('demande de présentation envoyée', { requestId, attempt });

    return { kind: 'sent', requestId };
  } catch (error) {
    const normalized = isNotificationError(error)
      ? {
          kind: error.permanent ? ('permanent' as const) : ('transient' as const),
          code: error.code,
          message: error.message,
        }
      : normalizeError(error);

    const abandon = normalized.kind === 'permanent' || attempt >= MAX_ATTEMPTS;
    await ports.presentationRequests
      .fail(requestId, formatForStorage(normalized), abandon)
      .catch(() => undefined);

    ports.logger.error('demande de présentation en échec', {
      requestId,
      code: normalized.code,
      kind: normalized.kind,
      attempt,
    });

    return abandon
      ? { kind: 'abandoned', code: normalized.code }
      : { kind: 'retry', code: normalized.code };
  }
}
