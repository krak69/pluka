import {
  COMMUNITY_HIDDEN_REASONS,
  isNotificationError,
  sendCommunityHiddenNotice,
  type CommunityHiddenReason,
} from '@pluka/notifications';

import { formatForStorage, normalizeError, permanent, transient } from '../errors.js';
import type { QueueMessage, WorkerPorts } from '../ports.js';

/**
 * Job `email.community_hidden` — migration 0119, file `pluka_email`.
 *
 *   contenu masqué → avis à son auteur → motif, précision, recours
 *
 * Règlement (UE) 2022/2065 (DSA), art. 17 : l'auteur apprend la raison d'un
 * masquage au moment où il est imposé. Le motif et la précision sont lus à la
 * réclamation : un contenu rétabli entre-temps annule l'avis, et rien de ce
 * texte libre ne transite par la file. Le journal ne porte que l'identifiant
 * de l'avis, jamais l'adresse ni le contenu (AGENTS §62).
 */

const MAX_ATTEMPTS = 5;

/**
 * L'adresse de recours, la même que celle des pages légales du site
 * (`apps/www/src/content/legal.ts`) et de l'application (`lib/contact.ts`).
 */
export const COMMUNITY_CONTACT_EMAIL = 'hello@pluka.run';

export type CommunityNoticeOutcome =
  | { readonly kind: 'sent'; readonly noticeId: string }
  | { readonly kind: 'already_done'; readonly noticeId: string }
  | { readonly kind: 'retry'; readonly code: string }
  | { readonly kind: 'abandoned'; readonly code: string };

/** Reconnaît un avis de contenu masqué parmi les messages de `pluka_email`. */
export function isCommunityNoticeMessage(message: QueueMessage): boolean {
  return typeof message.payload.communityNoticeId === 'string';
}

function reasonOf(value: string | null): CommunityHiddenReason | null {
  return COMMUNITY_HIDDEN_REASONS.find((reason) => reason === value) ?? null;
}

export async function handleCommunityNoticeMessage(
  ports: WorkerPorts,
  message: QueueMessage,
): Promise<CommunityNoticeOutcome> {
  const noticeId = message.payload.communityNoticeId;
  if (typeof noticeId !== 'string') {
    ports.logger.error('avis de contenu masqué illisible', { msgId: message.msgId });
    return { kind: 'abandoned', code: 'PAYLOAD_INVALID' };
  }

  let attempt = 0;
  try {
    if (ports.email === null) {
      throw transient('EMAIL_NOT_CONFIGURED', 'aucun fournisseur email configuré');
    }

    const claim = await ports.communityNotices.claim(noticeId);
    if (!claim.sendable) {
      // Déjà parti, abandonné, ou le contenu n'est plus masqué : rien à dire.
      ports.logger.info('avis de contenu masqué sans envoi à faire', { noticeId });
      return { kind: 'already_done', noticeId };
    }
    attempt = claim.attempt;

    if (
      claim.recipientEmail === null ||
      claim.kind === null ||
      claim.threadId === null ||
      claim.threadTitle === null
    ) {
      throw permanent('CLAIM_INCOMPLETE', 'avis incomplet');
    }

    const discussionUrl =
      claim.kind === 'post' && claim.postId !== null
        ? `${ports.appUrl}/communaute/sujets/${claim.threadId}#reponse-${claim.postId}`
        : `${ports.appUrl}/communaute/sujets/${claim.threadId}`;

    await sendCommunityHiddenNotice(ports.email, {
      idempotencyKey: `community-hidden:${noticeId}`,
      notice: {
        recipientEmail: claim.recipientEmail,
        recipientFirstName: claim.firstName,
        kind: claim.kind,
        threadTitle: claim.threadTitle,
        excerpt: claim.excerpt ?? '',
        reason: reasonOf(claim.reason),
        note: claim.note,
        discussionUrl,
        contactEmail: COMMUNITY_CONTACT_EMAIL,
        rulesUrl: `${ports.siteUrl}/cgu#communaute`,
      },
    });

    await ports.communityNotices.complete(noticeId);
    ports.logger.info('avis de contenu masqué envoyé', { noticeId, attempt });
    return { kind: 'sent', noticeId };
  } catch (error) {
    const normalized = isNotificationError(error)
      ? {
          kind: error.permanent ? ('permanent' as const) : ('transient' as const),
          code: error.code,
          message: error.message,
        }
      : normalizeError(error);
    const abandon = normalized.kind === 'permanent' || attempt >= MAX_ATTEMPTS;

    await ports.communityNotices
      .fail(noticeId, formatForStorage(normalized), abandon)
      .catch(() => undefined);
    ports.logger.error('avis de contenu masqué en échec', {
      noticeId,
      code: normalized.code,
      kind: normalized.kind,
      attempt,
    });

    return abandon
      ? { kind: 'abandoned', code: normalized.code }
      : { kind: 'retry', code: normalized.code };
  }
}
