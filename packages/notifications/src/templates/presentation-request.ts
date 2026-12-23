/**
 * Demande de présentation d'un organisateur, reçue depuis
 * pluka.run/organisateurs (migration 0152).
 *
 * Elle part à la boîte PLUKA. Répondre répond à l'organisateur : son adresse
 * est en `Reply-To`. Le texte est rendu brut, tel qu'il a été saisi — aucun
 * HTML ne le traverse.
 */

export interface PresentationRequestNotice {
  readonly recipientEmail: string;
  readonly eventName: string;
  readonly contactName: string;
  readonly contactEmail: string;
  /** Date de la prochaine édition, saisie libre ; absente si non renseignée. */
  readonly eventDate: string | null;
  /** Saisie libre, transmise telle quelle ; absente si non renseignée. */
  readonly expectedParticipants: string | null;
  /** Message facultatif (0177). */
  readonly body: string | null;
}

/* Un nom saisi n'a rien à faire sur deux lignes d'un objet de mail. */
function oneLine(value: string): string {
  return value.replace(/[\r\n\t]+/gu, ' ').trim();
}

export function renderPresentationRequest(notice: PresentationRequestNotice): {
  readonly subject: string;
  readonly textBody: string;
} {
  const event = oneLine(notice.eventName);
  const date = notice.eventDate === null ? null : oneLine(notice.eventDate);
  const participants =
    notice.expectedParticipants === null ? null : oneLine(notice.expectedParticipants);

  const textBody = [
    `Nouvelle demande de présentation depuis pluka.run/organisateurs.`,
    '',
    `Événement : ${event}`,
    `Contact : ${oneLine(notice.contactName)}`,
    `E-mail : ${notice.contactEmail}`,
    date === null ? null : `Date de l’édition : ${date}`,
    participants === null ? null : `Participants attendus : ${participants}`,
    ...(notice.body === null || notice.body.trim() === '' ? [] : ['', notice.body.trim()]),
    '',
    '—',
    `Répondez directement à ce message : la réponse part à ${notice.contactEmail}.`,
    'PLUKA a transmis cette demande sans la conserver.',
  ]
    .filter((line): line is string => line !== null)
    .join('\n');

  return { subject: `Demande de présentation — ${event}`, textBody };
}
