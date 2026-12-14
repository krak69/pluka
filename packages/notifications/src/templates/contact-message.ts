/**
 * Message reçu par le formulaire de pluka.run/contact (migration 0153), ou
 * retour bêta envoyé depuis l'app (sujet `app_feedback`, 0155).
 *
 * Il part à la boîte PLUKA, le sujet en tête de l'objet pour trier. Répondre
 * répond à l'expéditeur : son adresse est en `Reply-To`. Le texte est rendu
 * brut, tel qu'il a été saisi — aucun HTML ne le traverse.
 */

export interface ContactMessageNotice {
  readonly recipientEmail: string;
  /** Clé du sujet (0153) ; une clé inconnue s'affiche telle quelle. */
  readonly topic: string;
  /** Facultatif. */
  readonly senderName: string | null;
  readonly senderEmail: string;
  readonly body: string;
}

const TOPIC_LABELS: Readonly<Record<string, string>> = {
  question: 'Question sur PLUKA',
  app_issue: 'Problème dans l’application',
  race_info: 'Course manquante ou information à corriger',
  organizer_space: 'Espace organisateur',
  personal_data: 'Données personnelles',
  report: 'Signalement d’un contenu',
  press: 'Presse ou partenariat',
  other: 'Autre',
  app_feedback: 'Retour bêta',
};

export function contactTopicLabel(topic: string): string {
  return TOPIC_LABELS[topic] ?? topic;
}

/* Un nom saisi n'a rien à faire sur deux lignes d'un objet de mail. */
function oneLine(value: string): string {
  return value.replace(/[\r\n\t]+/gu, ' ').trim();
}

export function renderContactMessage(notice: ContactMessageNotice): {
  readonly subject: string;
  readonly textBody: string;
} {
  const topic = contactTopicLabel(notice.topic);
  const sender = notice.senderName === null ? null : oneLine(notice.senderName);
  const who = sender === null ? notice.senderEmail : `${sender} (${notice.senderEmail})`;

  const textBody = [
    `Nouveau message depuis pluka.run/contact.`,
    '',
    `Sujet : ${topic}`,
    `De : ${who}`,
    '',
    notice.body.trim(),
    '',
    '—',
    `Répondez directement à ce message : la réponse part à ${notice.senderEmail}.`,
    'PLUKA a transmis ce message sans le conserver.',
  ].join('\n');

  return { subject: `[Contact · ${topic}] ${sender ?? notice.senderEmail}`, textBody };
}
