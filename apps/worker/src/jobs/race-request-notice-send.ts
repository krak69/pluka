import { isNotificationError, sendRaceRequestReadyNotice } from '@pluka/notifications';

import { formatForStorage, normalizeError, permanent, transient } from '../errors.js';
import type { QueueMessage, WorkerPorts } from '../ports.js';

/**
 * Job `email.race_request_ready` — migration 0167, file `pluka_email`.
 *
 *   demande rattachée à une fiche publiée → avis au coureur → recherche
 *
 * Le coureur avait demandé une course sans fiche (0166). L'équipe l'a
 * rattachée à une fiche publiée : il l'apprend, avec un lien vers la
 * recherche préremplie sur la fiche. Le journal ne porte que l'identifiant
 * de l'avis, jamais l'adresse ni le nom de la course (AGENTS §62).
 */

const MAX_ATTEMPTS = 5;

export type RaceRequestNoticeOutcome =
  | { readonly kind: 'sent'; readonly noticeId: string }
  | { readonly kind: 'already_done'; readonly noticeId: string }
  | { readonly kind: 'retry'; readonly code: string }
  | { readonly kind: 'abandoned'; readonly code: string };

/** Reconnaît un avis « ta course est sur PLUKA » parmi les messages de `pluka_email`. */
export function isRaceRequestNoticeMessage(message: QueueMessage): boolean {
  return typeof message.payload.raceRequestNoticeId === 'string';
}

export async function handleRaceRequestNoticeMessage(
  ports: WorkerPorts,
  message: QueueMessage,
): Promise<RaceRequestNoticeOutcome> {
  const noticeId = message.payload.raceRequestNoticeId;
  if (typeof noticeId !== 'string') {
    ports.logger.error('avis de course demandée illisible', { msgId: message.msgId });
    return { kind: 'abandoned', code: 'PAYLOAD_INVALID' };
  }

  let attempt = 0;
  try {
    if (ports.email === null) {
      throw transient('EMAIL_NOT_CONFIGURED', 'aucun fournisseur email configuré');
    }

    const claim = await ports.raceRequestNotices.claim(noticeId);
    if (!claim.sendable) {
      // Déjà parti, abandonné, ou la demande n'est plus prête : rien à dire.
      ports.logger.info('avis de course demandée sans envoi à faire', { noticeId });
      return { kind: 'already_done', noticeId };
    }
    attempt = claim.attempt;

    if (claim.recipientEmail === null || claim.raceName === null || claim.eventName === null) {
      throw permanent('CLAIM_INCOMPLETE', 'avis incomplet');
    }

    await sendRaceRequestReadyNotice(ports.email, {
      idempotencyKey: `race-request-ready:${noticeId}`,
      notice: {
        recipientEmail: claim.recipientEmail,
        recipientFirstName: claim.firstName,
        requestedName: claim.raceName,
        eventName: claim.eventName,
        searchUrl: `${ports.appUrl}/recherche?q=${encodeURIComponent(claim.eventName)}`,
      },
    });

    await ports.raceRequestNotices.complete(noticeId);
    ports.logger.info('avis de course demandée envoyé', { noticeId, attempt });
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

    await ports.raceRequestNotices
      .fail(noticeId, formatForStorage(normalized), abandon)
      .catch(() => undefined);
    ports.logger.error('avis de course demandée en échec', {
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
