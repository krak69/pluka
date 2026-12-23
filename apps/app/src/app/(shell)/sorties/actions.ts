'use server';

import {
  addOutingPoint,
  createOuting,
  deleteOuting,
  DomainError,
  EntitlementError,
  OUTING_GPX_MAX_BYTES,
  previewOutingGpx,
  removeOutingPoint,
  updateOuting,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { outingProfilePaths } from '@/lib/outing-profile';
import { outingContext } from '@/lib/outings';
import { requireSession } from '@/lib/session';

/**
 * Gestes de « Mes sorties » — 00_PRODUCT_SPEC §19 ; migration 0120.
 *
 * Le domaine décide du droit (Race Pass, Pass Édition, Pass Saison) et lit le GPX ;
 * le quota s'écrit avec la sortie. Ici, on ne fait que lire le formulaire et
 * dire, en mots simples, ce qui a été refusé.
 */

export interface OutingFormState {
  readonly error?: string;
  readonly fieldErrors?: Readonly<Record<string, string>>;
  readonly done?: boolean;
}

export interface OutingPreviewState {
  readonly error?: string;
  readonly preview?: {
    readonly trackName: string | null;
    readonly distanceKm: number;
    readonly elevationGainM: number;
    readonly elevationLossM: number;
    /** Le profil, déjà tracé : `d` des deux chemins SVG. */
    readonly line: string;
    readonly area: string;
  };
}

const LIST = '/sorties';

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
}

function optional(form: FormData, name: string): string | null {
  const value = text(form, name);
  return value === '' ? null : value;
}

function integer(form: FormData, name: string): number {
  const value = Number.parseInt(text(form, name), 10);
  return Number.isNaN(value) ? 0 : value;
}

/** « 12,5 » comme « 12.5 ». */
function decimal(form: FormData, name: string): number {
  return Number(text(form, name).replace(',', '.'));
}

function durationMinutes(form: FormData): number {
  return integer(form, 'hours') * 60 + integer(form, 'minutes');
}

function conditions(form: FormData) {
  return {
    hot: form.get('hot') === 'on',
    cold: form.get('cold') === 'on',
    night: form.get('night') === 'on',
  };
}

async function gpxText(form: FormData): Promise<string | { readonly error: string }> {
  const file = form.get('gpx');
  if (!(file instanceof File) || file.size === 0) return { error: 'Choisis un fichier GPX.' };
  if (file.size > OUTING_GPX_MAX_BYTES) {
    return { error: `Ce fichier dépasse ${String(OUTING_GPX_MAX_BYTES / 1024 / 1024)} Mo.` };
  }
  return file.text();
}

function failure(error: unknown, scope: string): OutingFormState {
  if (error instanceof EntitlementError) {
    if (error.code === 'QUOTA_EXCEEDED') {
      return {
        error:
          scope === 'création'
            ? 'Tu as utilisé les sorties incluses avec cette course. Le Pass Saison rend les sorties illimitées.'
            : 'Cette sortie ne fait pas partie des deux incluses avec ta course : le Pass Saison permet de modifier toutes tes sorties.',
      };
    }
    return {
      error:
        'Préparer ou modifier une sortie demande un Race Pass ou un Pass Édition (2 sorties liées à ta course), ou le Pass Saison.',
    };
  }

  if (error instanceof DomainError) {
    if (error.code === 'validation') {
      return {
        error: 'Vérifie les champs signalés.',
        fieldErrors: error.details,
      };
    }
    if (error.code === 'not_found') {
      return { error: 'Cette sortie ou cette course est introuvable.' };
    }
  }

  console.error(`sorties : ${scope} refusé`, {
    code: error instanceof DomainError ? error.code : 'inconnu',
  });
  return { error: 'Ce changement n’a pas pu être enregistré. Réessaie dans un instant.' };
}

/** Lit un GPX sans rien écrire, pour montrer la trace avant de créer la sortie. */
export async function previewOutingGpxAction(form: FormData): Promise<OutingPreviewState> {
  await requireSession(LIST);

  const gpx = await gpxText(form);
  if (typeof gpx !== 'string') return { error: gpx.error };

  try {
    const preview = previewOutingGpx({ gpx });
    const paths = outingProfilePaths(preview.profile);
    return {
      preview: {
        trackName: preview.trackName,
        distanceKm: preview.distanceKm,
        elevationGainM: preview.elevationGainM,
        elevationLossM: preview.elevationLossM,
        line: paths?.line ?? '',
        area: paths?.area ?? '',
      },
    };
  } catch (error) {
    if (error instanceof DomainError && error.code === 'validation') {
      return { error: error.details.gpx ?? 'Ce fichier n’est pas une trace GPX lisible.' };
    }
    throw error;
  }
}

export async function createOutingAction(
  _previous: OutingFormState,
  form: FormData,
): Promise<OutingFormState> {
  const session = await requireSession(`${LIST}?nouvelle`);

  const gpx = await gpxText(form);
  if (typeof gpx !== 'string') {
    return { error: 'Vérifie les champs signalés.', fieldErrors: { gpx: gpx.error } };
  }

  const link = text(form, 'link');
  const outingId = text(form, 'outingId');

  try {
    await createOuting(outingContext(session), {
      outingId,
      gpx,
      name: text(form, 'name'),
      plannedDurationMinutes: durationMinutes(form),
      plannedDate: optional(form, 'plannedDate'),
      startTime: optional(form, 'startTime'),
      conditions: conditions(form),
      linkedParticipantRaceId: link === '' || link === 'personal' ? null : link,
    });
  } catch (error) {
    return failure(error, 'création');
  }

  revalidatePath(LIST);
  redirect(`${LIST}/${outingId}`);
}

export async function updateOutingAction(
  _previous: OutingFormState,
  form: FormData,
): Promise<OutingFormState> {
  const outingId = text(form, 'outingId');
  const session = await requireSession(`${LIST}/${outingId}`);

  try {
    await updateOuting(outingContext(session), {
      outingId,
      name: text(form, 'name'),
      plannedDurationMinutes: durationMinutes(form),
      plannedDate: optional(form, 'plannedDate'),
      startTime: optional(form, 'startTime'),
      conditions: conditions(form),
    });
  } catch (error) {
    return failure(error, 'modification');
  }

  revalidatePath(`${LIST}/${outingId}`, 'layout');
  return { done: true };
}

export async function addOutingPointAction(
  _previous: OutingFormState,
  form: FormData,
): Promise<OutingFormState> {
  const outingId = text(form, 'outingId');
  const session = await requireSession(`${LIST}/${outingId}/plan`);

  try {
    await addOutingPoint(outingContext(session), {
      outingId,
      name: text(form, 'name'),
      pointType: text(form, 'pointType'),
      distanceKm: decimal(form, 'distanceKm'),
    });
  } catch (error) {
    return failure(error, 'ajout de point');
  }

  revalidatePath(`${LIST}/${outingId}`, 'layout');
  return { done: true };
}

export async function removeOutingPointAction(form: FormData): Promise<void> {
  const outingId = text(form, 'outingId');
  const session = await requireSession(`${LIST}/${outingId}/plan`);

  try {
    await removeOutingPoint(outingContext(session), {
      outingId,
      pointId: text(form, 'pointId'),
    });
  } catch (error) {
    failure(error, 'retrait de point');
  }

  revalidatePath(`${LIST}/${outingId}`, 'layout');
}

export async function deleteOutingAction(form: FormData): Promise<void> {
  const outingId = text(form, 'outingId');
  const session = await requireSession(`${LIST}/${outingId}`);

  try {
    await deleteOuting(outingContext(session), { outingId });
  } catch (error) {
    failure(error, 'suppression');
    revalidatePath(`${LIST}/${outingId}`);
    return;
  }

  revalidatePath(LIST);
  redirect(LIST);
}
