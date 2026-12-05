import type { Json } from '../generated/database.types.js';
import { defineRepository, type RepositoryContext } from '../repository.js';
import { unwrap, unwrapMaybe } from '../results.js';

/*
 * Brief organisateur — migration 0131 ; 03_PRIVACY_RLS §75 à §78 ;
 * décisions du 2026-12-05.
 *
 * Tout passe par des fonctions de la base : le contenu agrégé s'y construit,
 * le hash du jeton n'en ressort jamais. Le contenu reste un JSON brut ici ;
 * le domaine le valide avant de s'en servir.
 */

export interface OrganizerBriefShareRecord {
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly expired: boolean;
  readonly openCount: number;
  /** Le dernier jour d'ouverture (`YYYY-MM-DD`) ; nul tant que personne ne l'a ouvert. */
  readonly lastOpenedOn: string | null;
}

export interface OrganizerBriefRecord {
  readonly generatedAt: string;
  readonly content: Json;
  /** Nul : aucun lien actif. */
  readonly share: OrganizerBriefShareRecord | null;
}

export type SharedOrganizerBriefRecord =
  | { readonly state: 'unknown' | 'expired' }
  | { readonly state: 'valid'; readonly generatedAt: string; readonly content: Json };

export interface OrganizerBriefRepository {
  /** Le Brief de l'édition, régénéré s'il a plus d'une heure. Membres de l'organisation. */
  read(editionId: string): Promise<OrganizerBriefRecord>;
  /** Crée le lien, en remplaçant le précédent ; rend son expiration. Owner / admin. */
  share(editionId: string, tokenHash: string): Promise<string>;
  revokeShare(editionId: string): Promise<void>;
  /** La page partagée, sans session. */
  byToken(tokenHash: string): Promise<SharedOrganizerBriefRecord>;
}

interface ViewRow {
  readonly generatedAt: string;
  readonly content: Json;
  readonly share: OrganizerBriefShareRecord | null;
}

export const organizerBriefRepository = defineRepository<OrganizerBriefRepository>((context) => ({
  async read(editionId) {
    const row = unwrap(
      await context.client.rpc('organizer_brief', { p_edition_id: editionId }),
      'organizer_brief',
    ) as unknown as ViewRow;
    return { generatedAt: row.generatedAt, content: row.content, share: row.share ?? null };
  },

  async share(editionId, tokenHash) {
    return unwrap(
      await context.client.rpc('create_organizer_brief_share', {
        p_edition_id: editionId,
        p_token_hash: tokenHash,
      }),
      'create_organizer_brief_share',
    );
  },

  async revokeShare(editionId) {
    unwrapMaybe(
      await context.client.rpc('revoke_organizer_brief_share', { p_edition_id: editionId }),
      'revoke_organizer_brief_share',
    );
  },

  async byToken(tokenHash) {
    const row = unwrap(
      await context.client.rpc('organizer_brief_by_token', { p_token_hash: tokenHash }),
      'organizer_brief_by_token',
    ) as unknown as { state: string; generatedAt?: string; content?: Json };
    if (row.state === 'valid' && row.generatedAt !== undefined && row.content !== undefined) {
      return { state: 'valid', generatedAt: row.generatedAt, content: row.content };
    }
    return { state: row.state === 'expired' ? 'expired' : 'unknown' };
  },
}));

export interface OrganizerBriefRepositories {
  readonly organizerBriefs: OrganizerBriefRepository;
}

export function createOrganizerBriefRepositories(
  context: RepositoryContext,
): OrganizerBriefRepositories {
  return { organizerBriefs: organizerBriefRepository(context) };
}
