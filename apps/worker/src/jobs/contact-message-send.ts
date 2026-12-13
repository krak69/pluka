import { isNotificationError, sendContactMessage } from '@pluka/notifications';

import { formatForStorage, normalizeError, permanent, transient } from '../errors.js';
import { PLUKA_INBOX } from '../inbox.js';
import type { QueueMessage, WorkerPorts } from '../ports.js';

/**
 * Job `email.contact_message` — migration 0153, file `pluka_email`.
 *
 *   message en file → envoi à la boîte PLUKA, Reply-To à l'expéditeur → effacé
 *
 * Le contenu n'est lu qu'ici, et n'est ni journalisé ni recopié : les logs ne
 * portent que l'identifiant du message (AGENTS §62). Envoyé ou abandonné, il
 * est effacé ; seule reste la trace sans contenu de la limite de débit.
 *
 * DÉGRADATION (01_ARCHITECTURE §35)
 *
 * Pas de fournisseur, ou fournisseur en panne : le message reste en file et
 * l'envoi est retenté, jusqu'à MAX_ATTEMPTS. Au-delà, il est abandonné et son
 * contenu effacé.
 */

const MAX_ATTEMPTS = 5;

export type ContactMessageOutcome =
  | { readonly kind: 'sent'; readonly messageId: string }
  | { readonly kind: 'already_done'; readonly messageId: string }
  | { readonly kind: 'retry'; readonly code: string }
  | { readonly kind: 'abandoned'; readonly code: string };

/**
 * Reconnaît un message de pluka.run/contact parmi ceux de `pluka_email`.
 * `siteContactMessageId`, pas `contactMessageId` : cette clé est celle du
 * formulaire d'un site d'événement (0052).
 */
export function isContactMessage(message: QueueMessage): boolean {
  return typeof message.payload.siteContactMessageId === 'string';
}

export async function handleContactMessage(
  ports: WorkerPorts,
  message: QueueMessage,
): Promise<ContactMessageOutcome> {
  const messageId = message.payload.siteContactMessageId;

  if (typeof messageId !== 'string') {
    ports.logger.error('message de contact du site illisible', { msgId: message.msgId });
    return { kind: 'abandoned', code: 'PAYLOAD_INVALID' };
  }

  let attempt = 0;
  try {
    if (ports.email === null) {
      throw transient('EMAIL_NOT_CONFIGURED', 'aucun fournisseur email configuré');
    }

    const claim = await ports.contactMessages.claim(messageId);
    if (!claim.sendable) {
      ports.logger.info('message de contact du site sans envoi à faire', { messageId });
      return { kind: 'already_done', messageId };
    }
    attempt = claim.attempt;

    if (claim.topic === null || claim.senderEmail === null || claim.body === null) {
      throw permanent('CLAIM_INCOMPLETE', 'message incomplet');
    }

    await sendContactMessage(ports.email, {
      idempotencyKey: `contact-message:${messageId}`,
      notice: {
        recipientEmail: PLUKA_INBOX,
        topic: claim.topic,
        senderName: claim.senderName,
        senderEmail: claim.senderEmail,
        body: claim.body,
      },
    });

    await ports.contactMessages.complete(messageId);
    ports.logger.info('message de contact du site envoyé', { messageId, attempt });

    return { kind: 'sent', messageId };
  } catch (error) {
    const normalized = isNotificationError(error)
      ? {
          kind: error.permanent ? ('permanent' as const) : ('transient' as const),
          code: error.code,
          message: error.message,
        }
      : normalizeError(error);

    const abandon = normalized.kind === 'permanent' || attempt >= MAX_ATTEMPTS;
    await ports.contactMessages
      .fail(messageId, formatForStorage(normalized), abandon)
      .catch(() => undefined);

    ports.logger.error('message de contact du site en échec', {
      messageId,
      code: normalized.code,
      kind: normalized.kind,
      attempt,
    });

    return abandon
      ? { kind: 'abandoned', code: normalized.code }
      : { kind: 'retry', code: normalized.code };
  }
}
