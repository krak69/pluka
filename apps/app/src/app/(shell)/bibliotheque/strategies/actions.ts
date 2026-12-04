'use server';

import {
  applyStrategyTemplate,
  applyStrategyToOuting,
  DomainError,
  EntitlementError,
  keepStrategyTemplate,
  removeStrategyTemplate,
  renameStrategyTemplate,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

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
 * (PLUKA+) et la propriété se décident dans le domaine ; un refus revient sur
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
