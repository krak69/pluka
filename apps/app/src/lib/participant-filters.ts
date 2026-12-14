/**
 * Chercher et filtrer la liste des participants d'une édition (Participants).
 *
 * Tout se passe dans l'adresse (`q`, `statut`, `page`) : une vue filtrée se
 * partage et survit au rechargement, sans JavaScript. La liste vient déjà
 * entière du serveur (500 lignes au plus, 0086) ; le filtre ne lit rien de plus.
 */

export const PARTICIPANT_PAGE_SIZE = 50;

/** Où en est un participant avec PLUKA, du point de vue de l'organisation. */
export type ParticipantContactStatus =
  | 'sur-pluka'
  | 'a-inviter'
  | 'invite'
  | 'echec'
  | 'expiree'
  | 'refus'
  | 'sans-adresse'
  | 'pas-sur-pluka';

export const PARTICIPANT_STATUS_LABELS: Readonly<Record<ParticipantContactStatus, string>> = {
  'sur-pluka': 'Sur PLUKA',
  'a-inviter': 'À inviter',
  invite: 'Invités',
  echec: 'Envoi en échec',
  expiree: 'Invitation expirée',
  refus: 'Ont refusé d’être contactés',
  'sans-adresse': 'Sans adresse e-mail',
  'pas-sur-pluka': 'Pas encore sur PLUKA',
};

const STATUS_ORDER = Object.keys(PARTICIPANT_STATUS_LABELS) as ParticipantContactStatus[];

export function parseParticipantStatus(value: unknown): ParticipantContactStatus | null {
  return typeof value === 'string' && (STATUS_ORDER as string[]).includes(value)
    ? (value as ParticipantContactStatus)
    : null;
}

export interface ParticipantStatusInput {
  readonly activated: boolean;
  readonly email: string | null;
  readonly declined: boolean;
  readonly invitation: { readonly status: string; readonly sendFailed: boolean } | null;
}

/**
 * `contactVisible` : seuls l'owner et l'admin lisent les adresses (03_PRIVACY_RLS
 * §28). Sans elles, une adresse absente ne veut rien dire : on s'en tient à
 * « sur PLUKA » ou non.
 */
export function participantStatus(
  participant: ParticipantStatusInput,
  contactVisible: boolean,
): ParticipantContactStatus {
  if (participant.activated) return 'sur-pluka';
  if (!contactVisible) return 'pas-sur-pluka';
  if (participant.declined) return 'refus';
  const invitation = participant.invitation;
  if (invitation !== null && invitation.sendFailed) return 'echec';
  if (invitation?.status === 'expired') return 'expiree';
  if (invitation?.status === 'pending' || invitation?.status === 'sent') return 'invite';
  if (participant.email === null) return 'sans-adresse';
  return 'a-inviter';
}

/** Minuscules, sans accents ni espaces en trop : « Loïc » se trouve en tapant « loic ». */
export function normalizeSearch(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim();
}

export interface SearchableParticipant {
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly email: string | null;
  readonly bib: string | null;
}

/** Chaque mot cherché doit se trouver dans le nom, l'adresse ou le dossard. */
export function matchesParticipantSearch(
  participant: SearchableParticipant,
  search: string,
): boolean {
  const words = normalizeSearch(search)
    .split(' ')
    .filter((word) => word !== '');
  if (words.length === 0) return true;
  const haystack = normalizeSearch(
    [participant.firstName, participant.lastName, participant.email, participant.bib]
      .filter((part) => part !== null)
      .join(' '),
  );
  return words.every((word) => haystack.includes(word));
}

/** Les statuts présents dans la liste, dans un ordre stable, avec leur nombre. */
export function statusCounts(
  statuses: readonly ParticipantContactStatus[],
): readonly { readonly status: ParticipantContactStatus; readonly count: number }[] {
  return STATUS_ORDER.map((status) => ({
    status,
    count: statuses.filter((item) => item === status).length,
  })).filter((entry) => entry.count > 0);
}

/** La page demandée, ramenée dans les bornes. */
export function pageOf<T>(
  items: readonly T[],
  requested: unknown,
  size = PARTICIPANT_PAGE_SIZE,
): { readonly items: readonly T[]; readonly page: number; readonly pages: number } {
  const pages = Math.max(1, Math.ceil(items.length / size));
  const asked = typeof requested === 'string' ? Number.parseInt(requested, 10) : 1;
  const page = Number.isInteger(asked) ? Math.min(Math.max(asked, 1), pages) : 1;
  return { items: items.slice((page - 1) * size, page * size), page, pages };
}
