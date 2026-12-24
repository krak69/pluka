'use server';

import { deleteGuide, saveGuide, setGuideStatus, uploadGuideImage } from '@pluka/domain';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import type { ActionState } from '@/app/actions';
import { actionFailure, adminGuidesContext } from '@/lib/admin';
import { file, text } from '@/lib/form';
import { requireSession } from '@/lib/session';
import { refreshSiteGuides, type SiteRefresh } from '@/lib/site-revalidate';

/**
 * Guides du site public — migration 0178, décision du 2026-12-24.
 *
 * Même contrat que les autres gestes de la console : une intention, un acteur,
 * un use case. La garde `pluka_admin` et le journal sont en base ; le domaine
 * valide le texte. Après chaque écriture, le site est prié de rafraîchir ses
 * guides (`refreshSiteGuides`).
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function guideIdOf(form: FormData): string | null {
  const raw = text(form, 'guideId');
  return raw !== undefined && UUID.test(raw) ? raw : null;
}

function notice(code: string, refresh: SiteRefresh): string {
  return refresh === 'done' ? `fait=${code}` : `fait=${code}&site=plus-tard`;
}

async function context(returnTo: string) {
  return adminGuidesContext(await requireSession(returnTo));
}

/** Créer ou modifier un guide de l'éditeur ; le succès revient au guide. */
export async function saveGuideAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const guideId = guideIdOf(form);
  const returnTo = guideId === null ? '/guides/nouveau' : `/guides/${guideId}`;

  let body: unknown;
  try {
    body = JSON.parse(text(form, 'body') ?? '');
  } catch {
    return { error: 'Le texte du guide est illisible : rechargez la page.' };
  }

  let savedId: string;
  try {
    ({ guideId: savedId } = await saveGuide(await context(returnTo), {
      guideId,
      slug: text(form, 'slug') ?? '',
      title: text(form, 'title') ?? '',
      h1: text(form, 'h1') ?? '',
      description: text(form, 'description') ?? '',
      body,
      relatedLabel: text(form, 'relatedLabel') ?? null,
      relatedHref: text(form, 'relatedHref') ?? null,
    }));
  } catch (error) {
    return actionFailure(error);
  }

  const refresh = await refreshSiteGuides();
  revalidatePath('/guides');
  revalidatePath(`/guides/${savedId}`);
  redirect(
    `/guides/${savedId}?${notice(guideId === null ? 'guide-cree' : 'guide-enregistre', refresh)}`,
  );
}

/** Publier ou dépublier, pour les deux sources. */
export async function setGuideStatusAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const guideId = guideIdOf(form);
  const status = text(form, 'status');

  try {
    await setGuideStatus(await context(guideId === null ? '/guides' : `/guides/${guideId}`), {
      guideId,
      status,
    });
  } catch (error) {
    return actionFailure(error);
  }

  const refresh = await refreshSiteGuides();
  revalidatePath('/guides');
  revalidatePath(`/guides/${guideId ?? ''}`);
  redirect(
    `/guides/${guideId ?? ''}?${notice(status === 'published' ? 'guide-publie' : 'guide-depublie', refresh)}`,
  );
}

/** Supprimer un brouillon de l'éditeur. */
export async function deleteGuideAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const guideId = guideIdOf(form);

  try {
    await deleteGuide(await context('/guides'), { guideId });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath('/guides');
  redirect('/guides?fait=guide-supprime');
}

export type ImageUploadResult = { readonly url: string } | { readonly error: string };

/** Déposer une image depuis l'éditeur ; l'éditeur l'insère avec son texte alternatif. */
export async function uploadGuideImageAction(form: FormData): Promise<ImageUploadResult> {
  const image = file(form, 'image');
  if (image === undefined) return { error: 'Choisissez une image.' };

  try {
    return await uploadGuideImage(await context('/guides'), image, crypto.randomUUID());
  } catch (error) {
    const failure = actionFailure(error);
    return { error: failure.fieldErrors?.['file'] ?? failure.error ?? 'Dépôt refusé.' };
  }
}
