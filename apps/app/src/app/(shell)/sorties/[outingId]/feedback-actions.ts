'use server';

import {
  applyOutingFeedbackToRace,
  DomainError,
  EntitlementError,
  saveOutingFeedback,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import type { FeedbackErrorCode } from '@/lib/outing-feedback';
import { outingFeedbackContext } from '@/lib/outings';
import { requireSession } from '@/lib/session';

/**
 * Le retour d'une sortie test et « Appliquer à {course} » — 00_PRODUCT_SPEC
 * §19.5 ; AC-OUT-08. Des formulaires sans JavaScript : chaque envoi revient
 * sur la vue d'ensemble de la sortie, au bloc du retour.
 */

function text(form: FormData, key: string): string | null {
  const value = form.get(key);
  return typeof value === 'string' && value !== '' ? value : null;
}

function back(outingId: string, query: string): never {
  redirect(`/sorties/${encodeURIComponent(outingId)}?${query}#retour`);
}

export async function saveOutingFeedbackAction(form: FormData): Promise<void> {
  const outingId = text(form, 'outingId') ?? '';
  const session = await requireSession(`/sorties/${outingId}`);
  let failure: FeedbackErrorCode | null = null;
  try {
    await saveOutingFeedback(outingFeedbackContext(session), {
      outingId,
      strategyEase: text(form, 'strategyEase'),
      ateEnough: text(form, 'ateEnough'),
      drankEnough: text(form, 'drankEnough'),
      digestion: text(form, 'digestion'),
      notes: text(form, 'notes'),
    });
  } catch (error) {
    if (error instanceof EntitlementError) failure = 'droit';
    else if (error instanceof DomainError && error.code === 'validation') failure = 'vide';
    else throw error;
  }
  if (failure !== null) back(outingId, `retour=1&erreur=${failure}`);
  revalidatePath(`/sorties/${outingId}`);
  back(outingId, 'retour=resultat');
}

function target(form: FormData, key: string): number | undefined {
  if (form.get(`apply-${key}`) !== 'on') return undefined;
  const value = text(form, `value-${key}`);
  return value === null ? undefined : Number(value.replace(',', '.'));
}

export async function applyOutingFeedbackAction(form: FormData): Promise<void> {
  const outingId = text(form, 'outingId') ?? '';
  const session = await requireSession(`/sorties/${outingId}`);
  const carbs = target(form, 'carbs');
  const hydration = target(form, 'hydration');
  const sodium = target(form, 'sodium');
  let failure: FeedbackErrorCode | null = null;
  try {
    await applyOutingFeedbackToRace(outingFeedbackContext(session), {
      outingId,
      ...(carbs === undefined ? {} : { carbsGPerHour: carbs }),
      ...(hydration === undefined ? {} : { hydrationMlPerHour: hydration }),
      ...(sodium === undefined ? {} : { sodiumMgPerHour: sodium }),
      ...(form.get('apply-products') === 'on' ? { products: true } : {}),
    });
  } catch (error) {
    if (error instanceof EntitlementError) failure = 'course';
    else if (error instanceof DomainError && error.code === 'validation') failure = 'aucun';
    else if (error instanceof DomainError && error.code === 'invalid_state') failure = 'plan';
    else throw error;
  }
  if (failure !== null) back(outingId, `retour=resultat&erreur=${failure}`);
  revalidatePath(`/sorties/${outingId}`);
  revalidatePath('/courses', 'layout');
  back(outingId, 'retour=applique');
}
