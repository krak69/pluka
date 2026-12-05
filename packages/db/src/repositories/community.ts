import type { Enum } from '../types.js';
import { defineRepository, type RepositoryContext } from '../repository.js';
import { unwrap, unwrapMaybe } from '../results.js';
import type { AvatarIllustration } from './identity.js';

/**
 * Communauté d'édition — 03_PRIVACY_RLS §53 à §55 ; migration 0114.
 *
 * Tout passe par les fonctions de 0114 : elles vérifient la participation, la
 * portée (course et point de l'édition) et l'état du contenu, et ne rendent
 * jamais l'identifiant d'un autre compte, seulement son libellé « Prénom N. ».
 * Le paquet ne décide de rien ; il traduit les lignes.
 */

export type CommunityCategory = Enum<'community_category'>;
export type CommunityContentStatus = Enum<'community_content_status'>;
export type CommunityReportReason = Enum<'report_reason'>;

/**
 * L'avatar d'un auteur (0115) : sa photo par sa clé, quand le lecteur peut la
 * voir, sinon son illustration. Jamais l'identifiant du compte.
 */
export type CommunityAvatar =
  { readonly kind: 'photo'; readonly path: string } | { readonly kind: AvatarIllustration };

/** L'avatar tel que la base le construit ; une forme inattendue se lit Neutre. */
export function toCommunityAvatar(value: unknown): CommunityAvatar {
  const raw = value as { readonly kind?: unknown; readonly path?: unknown } | null;
  if (raw?.kind === 'photo' && typeof raw.path === 'string') {
    return { kind: 'photo', path: raw.path };
  }
  if (raw?.kind === 'man' || raw?.kind === 'woman') return { kind: raw.kind };
  return { kind: 'neutral' };
}

/**
 * Ce qu'un retour publié montre (0129) : l'instantané choisi par son coureur,
 * jamais son bilan brut.
 */
export interface CommunityReviewSnapshot {
  readonly resultStatus: Enum<'result_status'> | null;
  readonly durationSeconds: number | null;
  readonly overallFeeling: Enum<'overall_feeling'> | null;
  readonly planAccuracy: Enum<'plan_accuracy'> | null;
  readonly changeText: string | null;
  readonly editionYear: number;
}

const RESULT_STATUSES = ['finisher', 'dnf', 'cutoff', 'dns'] as const;
const FEELINGS = ['very_good', 'good', 'difficult', 'very_difficult'] as const;
const ACCURACIES = ['realistic', 'optimistic', 'prudent', 'not_relevant'] as const;

function oneOf<T extends string>(values: readonly T[], value: unknown): T | null {
  return typeof value === 'string' && (values as readonly string[]).includes(value)
    ? (value as T)
    : null;
}

/** Nul pour un sujet qui n'est pas un retour publié. */
export function toCommunityReviewSnapshot(value: unknown): CommunityReviewSnapshot | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.editionYear !== 'number') return null;
  return {
    resultStatus: oneOf(RESULT_STATUSES, raw.resultStatus),
    durationSeconds: typeof raw.durationSeconds === 'number' ? raw.durationSeconds : null,
    overallFeeling: oneOf(FEELINGS, raw.overallFeeling),
    planAccuracy: oneOf(ACCURACIES, raw.planAccuracy),
    changeText: typeof raw.changeText === 'string' ? raw.changeText : null,
    editionYear: raw.editionYear,
  };
}

/** Exactement un sujet ou une réponse. */
export type CommunityTarget =
  | { readonly threadId: string; readonly postId?: undefined }
  | { readonly postId: string; readonly threadId?: undefined };

export interface CommunityThreadSummaryRecord {
  readonly id: string;
  readonly raceId: string | null;
  readonly raceName: string | null;
  readonly category: CommunityCategory;
  readonly title: string;
  readonly waypointId: string | null;
  readonly waypointName: string | null;
  readonly authorLabel: string;
  readonly authorAvatar: CommunityAvatar;
  readonly isMine: boolean;
  readonly status: CommunityContentStatus;
  readonly createdAt: string;
  readonly lastActivityAt: string;
  readonly replyCount: number;
  readonly usefulCount: number;
  readonly usefulByMe: boolean;
  /** L'année d'une édition passée, pour un retour qui en vient ; nulle sinon. */
  readonly editionYear: number | null;
  readonly review: CommunityReviewSnapshot | null;
}

export interface CreateCommunityThreadInput {
  readonly editionId: string;
  readonly category: CommunityCategory;
  readonly title: string;
  readonly body: string;
  readonly raceId: string | null;
  readonly waypointId: string | null;
}

export interface CommunityRepository {
  /** Les sujets d'une édition, du plus récemment actif au plus ancien. */
  listThreads(editionId: string): Promise<readonly CommunityThreadSummaryRecord[]>;
  /**
   * Un sujet et ses réponses, tels que `community_thread_read` les construit :
   * le domaine en valide la forme. Nul quand le sujet n'est plus visible.
   */
  readThread(threadId: string): Promise<unknown>;
  createThread(input: CreateCommunityThreadInput): Promise<string>;
  reply(threadId: string, body: string): Promise<string>;
  /** Rend le nombre de « utile » après le geste. */
  setUseful(target: CommunityTarget, useful: boolean): Promise<number>;
  report(
    target: CommunityTarget,
    reason: CommunityReportReason,
    details: string | null,
  ): Promise<string>;
  deleteContent(target: CommunityTarget): Promise<void>;
  /**
   * La file de modération d'une édition, telle que `community_moderation_queue`
   * la construit (0116) : le domaine en valide la forme. Refusée à qui ne
   * modère pas l'édition.
   */
  moderationQueue(editionId: string): Promise<unknown>;
  /**
   * Masque un contenu, avec le motif montré à son auteur et une précision
   * facultative (0117) ; rend le nombre de signalements clos. Sans motif, seul
   * un contenu déjà masqué ou supprimé se traite : ses signalements se closent.
   */
  hideContent(
    target: CommunityTarget,
    reason: CommunityReportReason | null,
    note: string | null,
  ): Promise<number>;
  /** Remet en ligne un contenu masqué. */
  restoreContent(target: CommunityTarget): Promise<void>;
  /** Garde un contenu en ligne ; rend le nombre de signalements classés sans suite. */
  keepContent(target: CommunityTarget): Promise<number>;
  /** La modération corrige la catégorie d'un sujet (0118). */
  setThreadCategory(threadId: string, category: CommunityCategory): Promise<void>;
}

// Les arguments nuls sont acceptés par la fonction SQL ; les types générés
// ne savent pas le dire (même convention que `aid-stations.ts`).
function targetArgs(target: CommunityTarget): { p_thread_id: string; p_post_id: string } {
  return {
    p_thread_id: (target.threadId ?? null) as string,
    p_post_id: (target.postId ?? null) as string,
  };
}

// Les fonctions de 0116 prennent la cible absente par défaut : on n'envoie que l'autre.
function moderationArgs(target: CommunityTarget): { p_thread_id: string } | { p_post_id: string } {
  return target.threadId === undefined
    ? { p_post_id: target.postId }
    : { p_thread_id: target.threadId };
}

export const communityRepository = defineRepository<CommunityRepository>(
  (context: RepositoryContext) => ({
    async listThreads(editionId) {
      const rows = unwrap(
        await context.client.rpc('community_threads_list', { p_edition_id: editionId }),
        'community_threads_list',
      );
      // Les colonnes d'une fonction `returns table` sont typées non nulles par
      // le générateur ; course et point, eux, sont facultatifs.
      return rows.map((row) => ({
        id: row.id,
        raceId: (row.race_id as string | null) ?? null,
        raceName: (row.race_name as string | null) ?? null,
        category: row.category,
        title: row.title,
        waypointId: (row.waypoint_id as string | null) ?? null,
        waypointName: (row.waypoint_name as string | null) ?? null,
        authorLabel: row.author_label,
        authorAvatar: toCommunityAvatar(row.author_avatar),
        isMine: row.is_mine,
        status: row.status,
        createdAt: row.created_at,
        lastActivityAt: row.last_activity_at,
        replyCount: row.reply_count,
        usefulCount: row.useful_count,
        usefulByMe: row.useful_by_me,
        editionYear: (row.edition_year as number | null) ?? null,
        review: toCommunityReviewSnapshot(row.review),
      }));
    },

    async readThread(threadId) {
      return unwrapMaybe(
        await context.client.rpc('community_thread_read', { p_thread_id: threadId }),
        'community_thread_read',
      );
    },

    async createThread(input) {
      return unwrap(
        await context.client.rpc('create_community_thread', {
          p_edition_id: input.editionId,
          p_category: input.category,
          p_title: input.title,
          p_body: input.body,
          ...(input.raceId === null ? {} : { p_race_id: input.raceId }),
          ...(input.waypointId === null ? {} : { p_waypoint_id: input.waypointId }),
        }),
        'create_community_thread',
      );
    },

    async reply(threadId, body) {
      return unwrap(
        await context.client.rpc('reply_community_thread', {
          p_thread_id: threadId,
          p_body: body,
        }),
        'reply_community_thread',
      );
    },

    async setUseful(target, useful) {
      return unwrap(
        await context.client.rpc('set_community_useful', {
          ...targetArgs(target),
          p_useful: useful,
        }),
        'set_community_useful',
      );
    },

    async report(target, reason, details) {
      return unwrap(
        await context.client.rpc('report_community_content', {
          ...targetArgs(target),
          p_reason: reason,
          ...(details === null ? {} : { p_details: details }),
        }),
        'report_community_content',
      );
    },

    async deleteContent(target) {
      const result = await context.client.rpc('delete_community_content', targetArgs(target));
      unwrapMaybe(result, 'delete_community_content');
    },

    async moderationQueue(editionId) {
      return unwrap(
        await context.client.rpc('community_moderation_queue', { p_edition_id: editionId }),
        'community_moderation_queue',
      );
    },

    async hideContent(target, reason, note) {
      return unwrap(
        await context.client.rpc('hide_community_content', {
          ...moderationArgs(target),
          ...(reason === null ? {} : { p_reason: reason }),
          ...(note === null ? {} : { p_note: note }),
        }),
        'hide_community_content',
      );
    },

    async restoreContent(target) {
      unwrapMaybe(
        await context.client.rpc('restore_community_content', moderationArgs(target)),
        'restore_community_content',
      );
    },

    async setThreadCategory(threadId, category) {
      unwrapMaybe(
        await context.client.rpc('set_community_thread_category', {
          p_thread_id: threadId,
          p_category: category,
        }),
        'set_community_thread_category',
      );
    },

    async keepContent(target) {
      return unwrap(
        await context.client.rpc('keep_community_content', moderationArgs(target)),
        'keep_community_content',
      );
    },
  }),
);
