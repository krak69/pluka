import { guideBodySchema, type GuideBody } from '@pluka/contracts';
import {
  DbError,
  type AdminGuideRecord,
  type AdminGuideSummaryRecord,
  type AdminGuidesRepository,
  type PublishedGuideSummaryRecord,
  type PublishedGuidesRepository,
} from '@pluka/db';
import { z } from 'zod';

import type { Actor } from '../authorization/organization-role.js';
import {
  DomainError,
  conflictError,
  forbiddenError,
  invalidStateError,
  notFoundError,
  parseCommand,
  validationError,
} from '../errors.js';
import { guideImages } from './content.js';

/**
 * Guides du site public — migration 0178, décision de Clément du 2026-12-24.
 *
 * La garde (`pluka_admin`) et le journal sont dans les fonctions SQL. Ce
 * module valide un guide à la frontière : son texte contre la liste blanche
 * de `guideBodySchema`, ses images contre le bucket `guide-images`, ses liens
 * et son référencement. Le site relit le texte contre la même liste.
 */

export interface AdminGuidesContext {
  readonly repositories: { readonly guides: AdminGuidesRepository };
  /** Non consulté : la base lit l'acteur dans le jeton. */
  readonly actor: Actor;
}

export const GUIDE_SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Chemin public des images d'un guide : seules celles déposées ici s'affichent. */
export const GUIDE_IMAGES_PATH = '/storage/v1/object/public/guide-images/';

export const GUIDE_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const;
export const GUIDE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const optionalText = z
  .string()
  .trim()
  .transform((value) => (value === '' ? null : value))
  .nullable()
  .optional()
  .transform((value) => value ?? null);

export const saveGuideCommandSchema = z
  .object({
    guideId: z.uuid().nullable(),
    slug: z
      .string()
      .trim()
      .min(3, 'l’adresse compte au moins 3 caractères')
      .max(80, 'l’adresse compte au plus 80 caractères')
      .regex(GUIDE_SLUG_PATTERN, 'l’adresse s’écrit en minuscules, chiffres et tirets'),
    title: z.string().trim().min(10, 'le titre compte au moins 10 caractères').max(90),
    h1: z.string().trim().min(10, 'le titre de la page compte au moins 10 caractères').max(140),
    description: z
      .string()
      .trim()
      .min(50, 'la description compte au moins 50 caractères')
      .max(220, 'la description compte au plus 220 caractères'),
    body: guideBodySchema,
    relatedLabel: optionalText,
    relatedHref: optionalText,
  })
  .superRefine((command, ctx) => {
    if ((command.relatedLabel === null) !== (command.relatedHref === null)) {
      ctx.addIssue({
        code: 'custom',
        path: ['relatedHref'],
        message: 'la page liée a un libellé et une adresse, ou aucun des deux',
      });
    }
    if (command.relatedHref !== null && !/^\/[a-z0-9/-]*$/.test(command.relatedHref)) {
      ctx.addIssue({
        code: 'custom',
        path: ['relatedHref'],
        message: 'une page du site, comme /nutrition',
      });
    }
    for (const image of guideImages(command.body)) {
      if (!image.src.includes(GUIDE_IMAGES_PATH)) {
        ctx.addIssue({
          code: 'custom',
          path: ['body'],
          message:
            'une image se dépose depuis l’éditeur : les images d’autres sites ne s’affichent pas',
        });
        break;
      }
    }
  });

export type SaveGuideCommand = z.infer<typeof saveGuideCommandSchema>;

const guideIdSchema = z.object({ guideId: z.uuid() });

export const setGuideStatusCommandSchema = guideIdSchema.extend({
  status: z.enum(['draft', 'published']),
});

function translate(error: unknown, useCase: string, refusal: string): unknown {
  if (!(error instanceof DbError)) return error;
  const translated: Partial<Record<DbError['code'], DomainError>> = {
    permission_denied: forbiddenError(useCase),
    not_found: notFoundError(useCase, 'guide'),
    invalid_state: invalidStateError(useCase, refusal),
    conflict: conflictError(useCase, 'un guide porte déjà cette adresse', {
      slug: 'un guide porte déjà cette adresse',
    }),
  };
  return translated[error.code] ?? error;
}

export async function listGuides(
  context: AdminGuidesContext,
): Promise<readonly AdminGuideSummaryRecord[]> {
  try {
    return await context.repositories.guides.list();
  } catch (error) {
    throw translate(error, 'listGuides', 'lecture refusée');
  }
}

/** Un guide de l'administration, son texte relu contre la liste blanche. */
export interface AdminGuide extends Omit<AdminGuideRecord, 'body'> {
  readonly body: GuideBody | null;
}

export async function getGuide(context: AdminGuidesContext, input: unknown): Promise<AdminGuide> {
  const useCase = 'getGuide';
  const { guideId } = parseCommand(guideIdSchema, input, useCase);
  let record: AdminGuideRecord;
  try {
    record = await context.repositories.guides.get(guideId);
  } catch (error) {
    throw translate(error, useCase, 'lecture refusée');
  }
  return { ...record, body: record.body === null ? null : guideBodySchema.parse(record.body) };
}

export async function saveGuide(
  context: AdminGuidesContext,
  input: unknown,
): Promise<{ readonly guideId: string }> {
  const useCase = 'saveGuide';
  const command = parseCommand(saveGuideCommandSchema, input, useCase);
  try {
    const guideId = await context.repositories.guides.save(command);
    return { guideId };
  } catch (error) {
    throw translate(error, useCase, 'l’adresse d’un guide déjà publié ne change plus');
  }
}

export async function setGuideStatus(
  context: AdminGuidesContext,
  input: unknown,
): Promise<{ readonly slug: string }> {
  const useCase = 'setGuideStatus';
  const command = parseCommand(setGuideStatusCommandSchema, input, useCase);
  try {
    return { slug: await context.repositories.guides.setStatus(command.guideId, command.status) };
  } catch (error) {
    throw translate(error, useCase, 'changement de statut refusé');
  }
}

export async function deleteGuide(
  context: AdminGuidesContext,
  input: unknown,
): Promise<{ readonly slug: string }> {
  const useCase = 'deleteGuide';
  const { guideId } = parseCommand(guideIdSchema, input, useCase);
  try {
    return { slug: await context.repositories.guides.remove(guideId) };
  } catch (error) {
    throw translate(
      error,
      useCase,
      'seul un brouillon écrit dans l’administration se supprime : dépubliez d’abord',
    );
  }
}

const EXTENSIONS: Readonly<Record<(typeof GUIDE_IMAGE_TYPES)[number], string>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/avif': 'avif',
};

/**
 * Dépose une image et rend son adresse publique. Le nom du fichier vient
 * d'un identifiant aléatoire, jamais du nom envoyé.
 */
export async function uploadGuideImage(
  context: AdminGuidesContext,
  file: Blob,
  randomId: string,
): Promise<{ readonly url: string }> {
  const useCase = 'uploadGuideImage';
  const type = file.type as (typeof GUIDE_IMAGE_TYPES)[number];
  if (!(GUIDE_IMAGE_TYPES as readonly string[]).includes(type)) {
    throw validationError(useCase, 'format refusé', { file: 'une image JPEG, PNG, WebP ou AVIF' });
  }
  if (file.size === 0 || file.size > GUIDE_IMAGE_MAX_BYTES) {
    throw validationError(useCase, 'taille refusée', { file: 'une image de 5 Mo au plus' });
  }
  if (!/^[0-9a-f-]{36}$/.test(randomId)) {
    throw validationError(useCase, 'identifiant invalide');
  }
  try {
    const url = await context.repositories.guides.uploadImage(
      `${randomId}.${EXTENSIONS[type]}`,
      file,
      type,
    );
    return { url };
  } catch (error) {
    throw translate(error, useCase, 'dépôt refusé');
  }
}

// ============================================================
// Lecture du site public
// ============================================================

export interface PublishedGuidesContext {
  readonly repositories: { readonly publishedGuides: PublishedGuidesRepository };
}

export interface PublishedEditorGuide {
  readonly slug: string;
  readonly title: string;
  readonly h1: string;
  readonly description: string;
  readonly body: GuideBody;
  readonly related: { readonly label: string; readonly href: string } | null;
  readonly reviewedOn: string;
  readonly firstPublishedAt: string;
  readonly updatedAt: string;
}

export async function listPublishedGuides(
  context: PublishedGuidesContext,
): Promise<readonly PublishedGuideSummaryRecord[]> {
  return context.repositories.publishedGuides.list();
}

/**
 * Un guide publié de l'éditeur, ou `null`. Un texte qui ne passe plus la
 * liste blanche lève une erreur : rien n'est affiché à moitié.
 */
export async function getPublishedGuide(
  context: PublishedGuidesContext,
  slug: string,
): Promise<PublishedEditorGuide | null> {
  if (!GUIDE_SLUG_PATTERN.test(slug)) return null;
  const record = await context.repositories.publishedGuides.get(slug);
  if (record === null) return null;
  const body = guideBodySchema.parse(record.body);
  return {
    slug: record.slug,
    title: record.title,
    h1: record.h1,
    description: record.description,
    body,
    related:
      record.relatedLabel !== null && record.relatedHref !== null
        ? { label: record.relatedLabel, href: record.relatedHref }
        : null,
    reviewedOn: record.reviewedOn,
    firstPublishedAt: record.firstPublishedAt,
    updatedAt: record.updatedAt,
  };
}
