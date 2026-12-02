/**
 * Un contenu de la Communauté masqué par la modération — migration 0119 ;
 * règlement (UE) 2022/2065 (DSA), art. 17.
 *
 * L'auteur apprend, au moment même, ce qui a été masqué, pourquoi, que la
 * décision vient d'une personne, et comment la contester. Rien d'autre : ni
 * le nom de qui a signalé, ni celui de qui a modéré.
 */

export const COMMUNITY_HIDDEN_REASONS = [
  'spam',
  'abuse',
  'misinformation',
  'privacy',
  'other',
] as const;

export type CommunityHiddenReason = (typeof COMMUNITY_HIDDEN_REASONS)[number];

/** Les libellés que l'application montre sous le contenu masqué : les mêmes mots ici. */
const REASON_LABELS: Readonly<Record<CommunityHiddenReason, string>> = {
  spam: 'Publicité ou spam',
  abuse: 'Propos blessants',
  misinformation: 'Information fausse ou dangereuse',
  privacy: 'Données personnelles exposées',
  other: 'Autre raison',
};

export interface CommunityHiddenNotice {
  readonly recipientEmail: string;
  readonly recipientFirstName: string | null;
  readonly kind: 'thread' | 'post';
  /** Le titre du sujet : le sien, ou celui où se trouve sa réponse. */
  readonly threadTitle: string;
  /** Le début du contenu masqué, en texte brut ou en Markdown restreint. */
  readonly excerpt: string;
  /** Nul pour un masquage antérieur au motif obligatoire (0117). */
  readonly reason: CommunityHiddenReason | null;
  readonly note: string | null;
  readonly discussionUrl: string;
  readonly contactEmail: string;
  readonly rulesUrl: string;
}

export interface RenderedCommunityHiddenNotice {
  readonly subject: string;
  readonly textBody: string;
}

const EXCERPT_MAX = 200;

/** Le Markdown restreint de la Communauté, ramené à du texte : un e-mail texte ne l'interprète pas. */
export function plainExcerpt(text: string): string {
  const plain = text
    .replace(/\[([^\]]*)\]\([^)]*\)/gu, '$1')
    .replace(/[*_`]+/gu, '')
    .replace(/^\s*(?:>|[-+]|\d+\.)\s+/gmu, '')
    .replace(/\s+/gu, ' ')
    .trim();
  return plain.length > EXCERPT_MAX ? `${plain.slice(0, EXCERPT_MAX - 1).trimEnd()}…` : plain;
}

export function renderCommunityHiddenNotice(
  notice: CommunityHiddenNotice,
): RenderedCommunityHiddenNotice {
  const thread = notice.kind === 'thread';
  const what = thread
    ? `ton sujet « ${notice.threadTitle} »`
    : `ta réponse dans le sujet « ${notice.threadTitle} »`;
  const excerpt = plainExcerpt(notice.excerpt);
  const reason = notice.reason === null ? 'non précisé' : REASON_LABELS[notice.reason];

  return {
    subject: thread
      ? `Ton sujet « ${notice.threadTitle} » a été masqué`
      : `Ta réponse dans « ${notice.threadTitle} » a été masquée`,
    textBody: [
      notice.recipientFirstName === null ? 'Bonjour,' : `Bonjour ${notice.recipientFirstName},`,
      '',
      `La modération de la Communauté a masqué ${what}.`,
      ...(excerpt === '' ? [] : ['', `« ${excerpt} »`]),
      '',
      `Motif : ${reason}.`,
      ...(notice.note === null ? [] : [`Précision de la modération : « ${notice.note} »`]),
      '',
      thread
        ? 'Les participants ne le voient plus. Toi, tu le vois encore, marqué « Masqué par la modération » :'
        : 'Les participants ne la voient plus. Toi, tu la vois encore, marquée « Masquée par la modération » :',
      notice.discussionUrl,
      '',
      `Cette décision a été prise par une personne, pas par un algorithme. Si tu penses que c’est une erreur, écris à ${notice.contactEmail} : elle sera réexaminée.`,
      '',
      `Les règles de la Communauté : ${notice.rulesUrl}`,
      '',
      '— PLUKA',
    ].join('\n'),
  };
}
