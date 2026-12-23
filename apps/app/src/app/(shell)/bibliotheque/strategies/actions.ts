'use server';

import {
  applyStrategyTemplate,
  applyStrategyToOuting,
  DomainError,
  duplicateStrategyTemplate,
  EntitlementError,
  keepStrategyTemplate,
  removeStrategyTemplate,
  renameStrategyTemplate,
  saveStrategyTemplate,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import type { ActionState } from '@/app/actions';
import { conditionsFromForm } from '@/lib/nutrition-conditions';
import { requireSession } from '@/lib/session';
import {
  applyHref,
  outingApplyHref,
  STRATEGY_PATH,
  strategyContext,
  strategyOutingContext,
} from '@/lib/strategies';

/**
 * Gestes de « Mes stratégies » — 04_ENTITLEMENTS §49 ; NUTRITION_ENGINE §71 ;
 * décisions produit du 2026-12-04. Formulaires sans JavaScript : le droit
 * (Pass Saison) et la propriété se décident dans le domaine ; un refus revient sur
 * l'écran avec son code, jamais avec le détail technique.
 */

function codeOf(error: unknown): string {
  if (error instanceof EntitlementError) return 'locked';
  if (error instanceof DomainError) return error.code;
  throw error;
}

/**
 * Garder la stratégie d'une course : depuis la Nutrition (retour dans
 * « Mes stratégies »), ou « Réutiliser cette stratégie » dans Ma saison
 * (directement vers le choix de la course où l'appliquer).
 */
export async function keepStrategyAction(form: FormData): Promise<void> {
  const participantRaceId = String(form.get('participantRaceId') ?? '');
  const then = form.get('then') === 'apply' ? 'apply' : 'library';
  const session = await requireSession(STRATEGY_PATH);
  let target: string;
  try {
    const id = await keepStrategyTemplate(strategyContext(session), {
      participantRaceId,
      name: String(form.get('name') ?? ''),
    });
    target = then === 'apply' ? applyHref(id) : `${STRATEGY_PATH}?gardee=${id}`;
  } catch (error) {
    target = `${STRATEGY_PATH}?erreur=${codeOf(error)}`;
  }
  revalidatePath(STRATEGY_PATH);
  redirect(target);
}

export async function renameStrategyAction(form: FormData): Promise<void> {
  const session = await requireSession(STRATEGY_PATH);
  let target = STRATEGY_PATH;
  try {
    await renameStrategyTemplate(strategyContext(session), {
      templateId: String(form.get('templateId') ?? ''),
      name: String(form.get('name') ?? ''),
    });
  } catch (error) {
    target = `${STRATEGY_PATH}?erreur=${codeOf(error)}`;
  }
  revalidatePath(STRATEGY_PATH);
  redirect(target);
}

/** Retirer : toujours permis ; les courses déjà réglées avec elle ne changent pas. */
export async function removeStrategyAction(form: FormData): Promise<void> {
  const session = await requireSession(STRATEGY_PATH);
  let target = STRATEGY_PATH;
  try {
    await removeStrategyTemplate(strategyContext(session), {
      templateId: String(form.get('templateId') ?? ''),
    });
  } catch (error) {
    target = `${STRATEGY_PATH}?erreur=${codeOf(error)}`;
  }
  revalidatePath(STRATEGY_PATH);
  redirect(target);
}

/** Appliquer, une fois l'avant / après vu : la Nutrition de la course se recalcule. */
export async function applyStrategyAction(form: FormData): Promise<void> {
  const templateId = String(form.get('templateId') ?? '');
  const participantRaceId = String(form.get('participantRaceId') ?? '');
  const session = await requireSession(applyHref(templateId));
  let target: string;
  try {
    await applyStrategyTemplate(strategyContext(session), { templateId, participantRaceId });
    target = `/courses/${participantRaceId}/plan?strategie=appliquee#nutrition`;
  } catch (error) {
    target = `${applyHref(templateId, participantRaceId)}&erreur=${codeOf(error)}`;
  }
  revalidatePath(`/courses/${participantRaceId}/plan`);
  redirect(target);
}

/** Tester une stratégie sur une sortie, une fois l'avant / après vu : sa Nutrition se recalcule. */
export async function applyStrategyToOutingAction(form: FormData): Promise<void> {
  const templateId = String(form.get('templateId') ?? '');
  const outingId = String(form.get('outingId') ?? '');
  const session = await requireSession(outingApplyHref(templateId));
  let target: string;
  try {
    await applyStrategyToOuting(strategyOutingContext(session), { templateId, outingId });
    target = `/sorties/${outingId}/nutrition?strategie=appliquee`;
  } catch (error) {
    target = `${outingApplyHref(templateId, outingId)}&erreur=${codeOf(error)}`;
  }
  revalidatePath(`/sorties/${outingId}/nutrition`);
  redirect(target);
}

function number(form: FormData, name: string): number {
  const raw = String(form.get(name) ?? '')
    .trim()
    .replace(',', '.');
  return raw === '' ? Number.NaN : Number(raw);
}

/**
 * L'éditeur de stratégie (décisions du 2026-12-05) : la modale de la
 * Nutrition, sans course. Une nouvelle stratégie, ou une stratégie gardée
 * réécrite ; aucune course ne change.
 */
export async function saveStrategyTemplateAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const session = await requireSession(STRATEGY_PATH);
  const conditions = conditionsFromForm(form);
  if ('error' in conditions) return { error: conditions.error };
  const templateId = String(form.get('templateId') ?? '');
  const caffeine = String(form.get('caffeineTotalMg') ?? '').trim();
  const mode = String(form.get('placementMode') ?? 'smart');

  try {
    await saveStrategyTemplate(strategyContext(session), {
      templateId: templateId === '' ? null : templateId,
      name: String(form.get('name') ?? ''),
      targets: {
        carbsGPerHour: number(form, 'carbsGPerHour'),
        hydrationMlPerHour: Math.round(number(form, 'hydrationMlPerHour')),
        sodiumMgPerHour: Math.round(number(form, 'sodiumMgPerHour')),
        caffeineTotalMg: caffeine === '' ? null : Math.round(number(form, 'caffeineTotalMg')),
      },
      settings: {
        waterSharePercent: number(form, 'waterSharePercent'),
        density: String(form.get('density') ?? 'auto'),
        aidBuffer: form.get('aidBuffer') === 'on',
        placementMode: mode,
        intervalMinutes: mode === 'interval' ? Math.round(number(form, 'intervalMinutes')) : null,
        reservePercent: number(form, 'reservePercent'),
        caffeineSpread: conditions.caffeineSpread,
      },
      productIds: form.getAll('productIds').map((value) => String(value)),
      containers: {
        flaskCount: Math.round(number(form, 'flaskCount')),
        flaskCapacityMl: Math.round(number(form, 'flaskCapacityMl')),
        bladderMl: form.get('bladder') === 'on' ? Math.round(number(form, 'bladderMl')) : null,
      },
      // Une stratégie n'a pas de plages : elles se placent sur chaque course.
      conditions: conditions.conditions.map(({ ranges: _ranges, ...condition }) => condition),
    });
  } catch (error) {
    if (error instanceof EntitlementError) {
      return { error: 'Créer et modifier une stratégie fait partie du Pass Saison.' };
    }
    if (error instanceof DomainError && error.code === 'validation') {
      return {
        error:
          'productIds' in error.details
            ? 'Un produit choisi n’est plus dans tes produits nutrition.'
            : 'Vérifie le nom et tes objectifs : des nombres positifs, sans unité.',
      };
    }
    if (error instanceof DomainError && error.code === 'not_found') {
      return { error: 'Cette stratégie n’existe plus.' };
    }
    throw error;
  }

  revalidatePath(STRATEGY_PATH);
  return {};
}

/** Dupliquer : « <nom> (copie) », ouverte aussitôt pour la renommer ou la modifier. */
export async function duplicateStrategyAction(form: FormData): Promise<void> {
  const session = await requireSession(STRATEGY_PATH);
  let target: string;
  try {
    const id = await duplicateStrategyTemplate(strategyContext(session), {
      templateId: String(form.get('templateId') ?? ''),
    });
    target = `${STRATEGY_PATH}?copie=${id}#strategie-${id}`;
  } catch (error) {
    target = `${STRATEGY_PATH}?erreur=${codeOf(error)}`;
  }
  revalidatePath(STRATEGY_PATH);
  redirect(target);
}
