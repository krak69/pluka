'use server';

import {
  DomainError,
  removeMyNutritionProduct,
  setMyNutritionProductFavorite,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';

import { nutritionLibraryContext } from '@/lib/library';
import { requireSession } from '@/lib/session';

/**
 * Gestes de « Mes produits nutrition » (0122). Le droit (Pass Saison) et la
 * propriété se décident dans le domaine et la base ; un refus laisse la page
 * telle quelle, qui ne propose ces gestes qu'à qui peut les faire.
 */

const PATH = '/bibliotheque/produits';

function logRefusal(gesture: string) {
  return (error: unknown) => {
    console.error(`produits nutrition : ${gesture} refusé`, {
      code: error instanceof DomainError ? error.code : 'inconnu',
    });
  };
}

export async function setFavoriteAction(form: FormData): Promise<void> {
  const session = await requireSession(PATH);
  await setMyNutritionProductFavorite(nutritionLibraryContext(session), {
    userProductId: String(form.get('userProductId') ?? ''),
    favorite: form.get('favorite') === 'true',
  }).catch(logRefusal('favori'));
  revalidatePath(PATH);
}

/** Ses stratégies le perdent et se recalculent sans lui ; la page les a nommées avant. */
export async function removeProductAction(form: FormData): Promise<void> {
  const session = await requireSession(PATH);
  await removeMyNutritionProduct(nutritionLibraryContext(session), {
    userProductId: String(form.get('userProductId') ?? ''),
  }).catch(logRefusal('retrait'));
  revalidatePath(PATH);
}
