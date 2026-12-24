import { DbError, mapPostgrestError, type PostgrestLikeError } from '../errors.js';
import { defineRepository } from '../repository.js';
import type { Json } from '../generated/database.types.js';

/*
 * Guides du site public — migration 0178 (01_ARCHITECTURE §4.1).
 *
 * Deux repositories, deux publics :
 *
 * - `publishedGuidesRepository`, sous la clé publiable : les guides publiés,
 *   seule lecture de la base par `apps/www` ;
 * - `adminGuidesRepository`, sous la session d'un administrateur : chaque
 *   fonction SQL porte sa garde `pluka_admin` et son journal.
 *
 * Le texte (`body`) traverse tel quel : c'est le domaine qui le valide
 * (`guideBodySchema`), à l'écriture comme à la lecture.
 */

export type GuideSource = 'code' | 'editor';
export type GuideStatus = 'draft' | 'published';

/** Une ligne de la liste du site : publiée, ou le seul statut d'un guide du code. */
export interface PublishedGuideSummaryRecord {
  readonly slug: string;
  readonly source: GuideSource;
  readonly status: GuideStatus;
  readonly title: string | null;
  readonly h1: string | null;
  readonly description: string | null;
  readonly relatedLabel: string | null;
  readonly relatedHref: string | null;
  readonly reviewedOn: string | null;
  readonly updatedAt: string | null;
}

export interface PublishedGuideRecord {
  readonly slug: string;
  readonly title: string;
  readonly h1: string;
  readonly description: string;
  readonly body: unknown;
  readonly relatedLabel: string | null;
  readonly relatedHref: string | null;
  readonly reviewedOn: string;
  readonly firstPublishedAt: string;
  readonly updatedAt: string;
}

export interface PublishedGuidesRepository {
  list(): Promise<readonly PublishedGuideSummaryRecord[]>;
  /** `null` pour un brouillon, un guide du code ou une adresse inconnue. */
  get(slug: string): Promise<PublishedGuideRecord | null>;
}

function fail(error: unknown, operation: string): never {
  throw mapPostgrestError(error as PostgrestLikeError, operation);
}

function source(value: string, operation: string): GuideSource {
  if (value === 'code' || value === 'editor') return value;
  throw new DbError({ code: 'unknown', operation, message: `source inconnue : ${value}` });
}

function status(value: string, operation: string): GuideStatus {
  if (value === 'draft' || value === 'published') return value;
  throw new DbError({ code: 'unknown', operation, message: `statut inconnu : ${value}` });
}

export const publishedGuidesRepository = defineRepository<PublishedGuidesRepository>((context) => ({
  async list() {
    const operation = 'list_published_guides';
    const result = await context.client.rpc(operation);
    if (result.error !== null) fail(result.error, operation);

    return (result.data ?? []).map((row) => ({
      slug: row.slug,
      source: source(row.source, operation),
      status: status(row.status, operation),
      title: row.title,
      h1: row.h1,
      description: row.description,
      relatedLabel: row.related_label,
      relatedHref: row.related_href,
      reviewedOn: row.reviewed_on,
      updatedAt: row.updated_at,
    }));
  },

  async get(slug) {
    const operation = 'get_published_guide';
    const result = await context.client.rpc(operation, { p_slug: slug });
    if (result.error !== null) fail(result.error, operation);

    const row = (result.data ?? [])[0];
    if (row === undefined) return null;

    return {
      slug: row.slug,
      title: row.title,
      h1: row.h1,
      description: row.description,
      body: row.body,
      relatedLabel: row.related_label,
      relatedHref: row.related_href,
      reviewedOn: row.reviewed_on,
      firstPublishedAt: row.first_published_at,
      updatedAt: row.updated_at,
    };
  },
}));

export interface AdminGuideSummaryRecord {
  readonly id: string;
  readonly slug: string;
  readonly source: GuideSource;
  readonly status: GuideStatus;
  readonly title: string | null;
  readonly reviewedOn: string | null;
  readonly firstPublishedAt: string | null;
  readonly updatedAt: string;
}

export interface AdminGuideRecord extends AdminGuideSummaryRecord {
  readonly h1: string | null;
  readonly description: string | null;
  readonly body: unknown;
  readonly relatedLabel: string | null;
  readonly relatedHref: string | null;
  readonly publishedAt: string | null;
  readonly createdAt: string;
}

export interface SaveGuideInput {
  readonly guideId: string | null;
  readonly slug: string;
  readonly title: string;
  readonly h1: string;
  readonly description: string;
  readonly body: unknown;
  readonly relatedLabel: string | null;
  readonly relatedHref: string | null;
}

export interface AdminGuidesRepository {
  list(): Promise<readonly AdminGuideSummaryRecord[]>;
  get(guideId: string): Promise<AdminGuideRecord>;
  /** Rend l'identifiant. `conflict` si l'adresse est prise, `invalid_state` si elle est figée. */
  save(input: SaveGuideInput): Promise<string>;
  /** Rend le slug, pour rafraîchir la bonne page du site. */
  setStatus(guideId: string, status: GuideStatus): Promise<string>;
  /** Rend le slug. `invalid_state` pour un guide publié ou du code. */
  remove(guideId: string): Promise<string>;
  /** Dépose une image dans `guide-images` et rend son adresse publique. */
  uploadImage(path: string, file: Blob, contentType: string): Promise<string>;
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

export const adminGuidesRepository = defineRepository<AdminGuidesRepository>((context) => ({
  async list() {
    const operation = 'admin_list_guides';
    const result = await context.client.rpc(operation);
    if (result.error !== null) fail(result.error, operation);

    return (result.data ?? []).map((row) => ({
      id: row.id,
      slug: row.slug,
      source: source(row.source, operation),
      status: status(row.status, operation),
      title: row.title,
      reviewedOn: row.reviewed_on,
      firstPublishedAt: row.first_published_at,
      updatedAt: row.updated_at,
    }));
  },

  async get(guideId) {
    const operation = 'admin_get_guide';
    const result = await context.client.rpc(operation, { p_guide_id: guideId });
    if (result.error !== null) fail(result.error, operation);

    const row = (result.data ?? {}) as Record<string, unknown>;
    const id = text(row.id);
    const slug = text(row.slug);
    const updatedAt = text(row.updatedAt);
    const createdAt = text(row.createdAt);
    if (id === null || slug === null || updatedAt === null || createdAt === null) {
      throw new DbError({
        code: 'unknown',
        operation,
        message: 'la fonction devait rendre un guide',
      });
    }

    return {
      id,
      slug,
      source: source(String(row.source), operation),
      status: status(String(row.status), operation),
      title: text(row.title),
      h1: text(row.h1),
      description: text(row.description),
      body: row.body ?? null,
      relatedLabel: text(row.relatedLabel),
      relatedHref: text(row.relatedHref),
      reviewedOn: text(row.reviewedOn),
      publishedAt: text(row.publishedAt),
      firstPublishedAt: text(row.firstPublishedAt),
      createdAt,
      updatedAt,
    };
  },

  async save(input) {
    const operation = 'admin_save_guide';
    const result = await context.client.rpc(operation, {
      // La fonction accepte un identifiant nul pour créer : le type généré ne le dit pas.
      p_guide_id: input.guideId as string,
      p_slug: input.slug,
      p_title: input.title,
      p_h1: input.h1,
      p_description: input.description,
      p_body: input.body as Json,
      p_related_label: input.relatedLabel as string,
      p_related_href: input.relatedHref as string,
    });
    if (result.error !== null) fail(result.error, operation);
    if (typeof result.data !== 'string') {
      throw new DbError({
        code: 'unknown',
        operation,
        message: 'la fonction devait rendre un identifiant',
      });
    }
    return result.data;
  },

  async setStatus(guideId, nextStatus) {
    const operation = 'admin_set_guide_status';
    const result = await context.client.rpc(operation, {
      p_guide_id: guideId,
      p_status: nextStatus,
    });
    if (result.error !== null) fail(result.error, operation);
    if (typeof result.data !== 'string') {
      throw new DbError({
        code: 'unknown',
        operation,
        message: 'la fonction devait rendre un slug',
      });
    }
    return result.data;
  },

  async remove(guideId) {
    const operation = 'admin_delete_guide';
    const result = await context.client.rpc(operation, { p_guide_id: guideId });
    if (result.error !== null) fail(result.error, operation);
    if (typeof result.data !== 'string') {
      throw new DbError({
        code: 'unknown',
        operation,
        message: 'la fonction devait rendre un slug',
      });
    }
    return result.data;
  },

  async uploadImage(path, file, contentType) {
    const operation = 'upload_guide_image';
    const bucket = context.client.storage.from('guide-images');
    const { error } = await bucket.upload(path, file, { contentType, upsert: false });
    if (error !== null) {
      throw new DbError({ code: 'unknown', operation, message: error.message });
    }
    return bucket.getPublicUrl(path).data.publicUrl;
  },
}));
