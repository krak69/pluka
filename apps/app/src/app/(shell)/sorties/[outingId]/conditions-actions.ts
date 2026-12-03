'use server';

import { requestOutingConditionsRefresh, type ConditionsRefreshOutcome } from '@pluka/domain';

import { conditionsEnabled } from '@/lib/conditions';
import { outingConditionsContext } from '@/lib/outings';
import { requireSession } from '@/lib/session';

/**
 * Demande une prévision pour les Conditions d'une sortie — WEATHER_CONDITIONS
 * §31, §103 ; 0124.
 *
 * Appelée par la Vue d'ensemble quand la prévision manque, a vieilli ou ne
 * décrit plus la sortie : le domaine revérifie la fenêtre J-14, le droit et la
 * fraîcheur, et ne demande rien d'inutile. Le fournisseur n'est appelé que par
 * le worker.
 */
export async function requestOutingConditionsRefreshAction(
  outingId: string,
): Promise<ConditionsRefreshOutcome | { readonly result: 'disabled' }> {
  // Flag coupé : la fonctionnalité n'existe pas dans cette release, ce n'est pas une question de droits.
  if (!conditionsEnabled()) return { result: 'disabled' };
  const session = await requireSession(`/sorties/${outingId}`);
  return requestOutingConditionsRefresh(outingConditionsContext(session), { outingId });
}
