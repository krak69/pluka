'use server';

import {
  addOutingEquipment,
  addOutingEquipmentFromLibrary,
  copyRaceEquipmentToOuting,
  DomainError,
  EntitlementError,
  removeOutingEquipment,
  setOutingEquipmentReady,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';

import type { EquipmentActionState } from '@/app/(shell)/courses/[participantRaceId]/preparation/materiel/actions';
import { outingEquipmentContext } from '@/lib/outings';
import { requireSession } from '@/lib/session';

/**
 * Gestes du matériel d'une sortie (00 §19.3 bis, 0123). Le client n'envoie que
 * la sortie, la pièce et l'état voulu : le droit de modifier la sortie
 * (`outing.edit`) se décide dans le domaine.
 */

function field(form: FormData, name: string): string {
  return String(form.get(name) ?? '');
}

function pathOf(outingId: string): string {
  return `/sorties/${outingId}/materiel`;
}

/** Le motif d'un refus, dit au coureur ; le détail technique reste dans les journaux. */
function messageOf(error: unknown): string {
  if (error instanceof EntitlementError) {
    return error.code === 'QUOTA_EXCEEDED'
      ? 'Cette sortie ne fait pas partie des deux incluses avec ta course : le Pass Saison ouvre le matériel de toutes tes sorties.'
      : 'Modifier le matériel de cette sortie demande le Race Pass de sa course, ou le Pass Saison.';
  }
  if (error instanceof DomainError && error.code === 'validation') {
    return 'Donne un nom à cette pièce (120 caractères au plus).';
  }
  console.error('matériel de sortie : geste refusé', {
    code: error instanceof DomainError ? error.code : 'inconnu',
  });
  return 'Ce changement n’a pas pu être enregistré. Réessaie dans un instant.';
}

export async function addOutingEquipmentAction(
  _previous: EquipmentActionState,
  form: FormData,
): Promise<EquipmentActionState> {
  const outingId = field(form, 'outingId');
  const session = await requireSession(pathOf(outingId));
  try {
    const added = await addOutingEquipment(outingEquipmentContext(session), {
      outingId,
      label: field(form, 'label'),
      // Case absente (sans Pass Saison) ou décochée : rien ne rejoint la bibliothèque.
      saveToLibrary: form.get('saveToLibrary') === 'on',
    });
    if (!added) return { error: 'Cette pièce est déjà dans ta liste.' };
  } catch (error) {
    return { error: messageOf(error) };
  }
  revalidatePath(pathOf(outingId));
  return {};
}

export async function setOutingEquipmentAction(form: FormData): Promise<void> {
  const outingId = field(form, 'outingId');
  const session = await requireSession(pathOf(outingId));
  await setOutingEquipmentReady(outingEquipmentContext(session), {
    outingId,
    equipmentId: field(form, 'equipmentId'),
    ready: field(form, 'ready') === 'true',
  }).catch((error: unknown) => {
    messageOf(error);
  });
  revalidatePath(pathOf(outingId));
}

export async function removeOutingEquipmentAction(form: FormData): Promise<void> {
  const outingId = field(form, 'outingId');
  const session = await requireSession(pathOf(outingId));
  await removeOutingEquipment(outingEquipmentContext(session), {
    outingId,
    equipmentId: field(form, 'equipmentId'),
  }).catch((error: unknown) => {
    messageOf(error);
  });
  revalidatePath(pathOf(outingId));
}

/** Ajoute d'un clic une ou plusieurs pièces de « Mon matériel » à la sortie. */
export async function addOutingFromLibraryAction(form: FormData): Promise<void> {
  const outingId = field(form, 'outingId');
  const session = await requireSession(pathOf(outingId));
  await addOutingEquipmentFromLibrary(outingEquipmentContext(session), {
    outingId,
    itemIds: form.getAll('itemId').map(String),
  }).catch((error: unknown) => {
    messageOf(error);
  });
  revalidatePath(pathOf(outingId));
}

/** « Reprendre le matériel de ma course » : une copie, la course n'est pas modifiée. */
export async function copyRaceEquipmentAction(form: FormData): Promise<void> {
  const outingId = field(form, 'outingId');
  const session = await requireSession(pathOf(outingId));
  await copyRaceEquipmentToOuting(outingEquipmentContext(session), { outingId }).catch(
    (error: unknown) => {
      messageOf(error);
    },
  );
  revalidatePath(pathOf(outingId));
}
