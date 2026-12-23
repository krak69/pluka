'use server';

import {
  disableOutingNutrition,
  DomainError,
  EntitlementError,
  saveOutingNutrition,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';

import type { ActionState } from '@/app/actions';
import { outingNutritionContext } from '@/lib/nutrition';
import { requireSession } from '@/lib/session';

/**
 * Nutrition d'une sortie — 00_PRODUCT_SPEC §19.3 ; migration 0121.
 *
 * La modale des objectifs est celle d'une course, plus légère. Le client
 * n'envoie que des nombres et des choix ; le droit (celui de modifier la
 * sortie) et la propriété se décident dans le domaine et la base.
 */

function number(form: FormData, name: string): number {
  const raw = String(form.get(name) ?? '')
    .trim()
    .replace(',', '.');
  return raw === '' ? Number.NaN : Number(raw);
}

function pathOf(outingId: string): string {
  return `/sorties/${outingId}/nutrition`;
}

export async function saveOutingNutritionAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const outingId = String(form.get('outingId') ?? '');
  const session = await requireSession(pathOf(outingId));
  const caffeine = String(form.get('caffeineTotalMg') ?? '').trim();

  try {
    await saveOutingNutrition(outingNutritionContext(session), {
      outingId,
      carbsGPerHour: number(form, 'carbsGPerHour'),
      hydrationMlPerHour: Math.round(number(form, 'hydrationMlPerHour')),
      sodiumMgPerHour: Math.round(number(form, 'sodiumMgPerHour')),
      caffeineTotalMg: caffeine === '' ? null : Math.round(number(form, 'caffeineTotalMg')),
      waterSharePercent: number(form, 'waterSharePercent'),
      // L'étape « produits » de la modale envoie toujours sa sélection, même vide.
      productIds: form.getAll('productIds').map((value) => String(value)),
      containers: {
        flaskCount: Math.round(number(form, 'flaskCount')),
        flaskCapacityMl: Math.round(number(form, 'flaskCapacityMl')),
        bladderMl: form.get('bladder') === 'on' ? Math.round(number(form, 'bladderMl')) : null,
      },
    });
  } catch (error) {
    if (error instanceof EntitlementError) {
      return {
        error:
          error.code === 'QUOTA_EXCEEDED'
            ? 'Cette sortie ne fait pas partie des deux incluses avec ta course : le Pass Saison ouvre la Nutrition de toutes tes sorties.'
            : 'Régler la Nutrition d’une sortie demande le Race Pass de sa course, ou le Pass Saison.',
      };
    }
    if (error instanceof DomainError && error.code === 'validation') {
      return { error: 'Vérifie tes objectifs : des nombres positifs, sans unité.' };
    }
    if (error instanceof DomainError && error.code === 'invalid_state') {
      return {
        error:
          'Les heures de passage de ta sortie n’ont pas pu être calculées : la Nutrition se cale sur elles.',
      };
    }
    console.error('nutrition de sortie : réglage refusé', {
      code: error instanceof DomainError ? error.code : 'inconnu',
    });
    return { error: 'Tes objectifs n’ont pas pu être enregistrés. Réessaie dans un instant.' };
  }

  revalidatePath(pathOf(outingId));
  return {};
}

/** Toujours permis : on ne retient pas un coureur dans une fonctionnalité. */
export async function disableOutingNutritionAction(form: FormData): Promise<void> {
  const outingId = String(form.get('outingId') ?? '');
  const session = await requireSession(pathOf(outingId));
  await disableOutingNutrition(outingNutritionContext(session), { outingId }).catch(
    (error: unknown) => {
      console.error('nutrition de sortie : désactivation refusée', {
        code: error instanceof DomainError ? error.code : 'inconnu',
      });
    },
  );
  revalidatePath(pathOf(outingId));
}
