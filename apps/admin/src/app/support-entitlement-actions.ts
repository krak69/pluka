'use server';

import {
  grantSupportEntitlement,
  revokeSupportEntitlement,
  setSupportEntitlementEnd,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';

import type { ActionState } from '@/app/actions';
import { actionFailure, supportEntitlementContext } from '@/lib/admin';
import { requireSession } from '@/lib/session';

/**
 * Droits accordés par le support — migration 0161, 04_ENTITLEMENTS §95-96.
 * La base garde le geste à l'admin PLUKA et l'inscrit au journal ; l'action ne
 * fait que transmettre l'intention depuis la fiche utilisateur.
 */

function text(form: FormData, field: string): string {
  const value = form.get(field);
  return typeof value === 'string' ? value : '';
}

function pageOf(form: FormData): string {
  return `/utilisateurs/${text(form, 'userId')}`;
}

export async function grantSupportEntitlementAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const page = pageOf(form);
  const kind = text(form, 'kind');
  const participantRaceId = text(form, 'participantRaceId');

  try {
    await grantSupportEntitlement(supportEntitlementContext(await requireSession(page)), {
      userId: text(form, 'userId'),
      kind,
      ...(kind === 'race_pass' && participantRaceId !== '' ? { participantRaceId } : {}),
      endsOn: text(form, 'endsOn'),
      reason: text(form, 'reason'),
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(page);
  return { done: kind === 'plus' ? 'Pass Saison accordé.' : 'Race Pass accordé.' };
}

export async function setSupportEntitlementEndAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const page = pageOf(form);

  try {
    await setSupportEntitlementEnd(supportEntitlementContext(await requireSession(page)), {
      entitlementId: text(form, 'entitlementId'),
      endsOn: text(form, 'endsOn'),
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(page);
  return { done: 'Date de fin changée.' };
}

export async function revokeSupportEntitlementAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const page = pageOf(form);

  try {
    await revokeSupportEntitlement(supportEntitlementContext(await requireSession(page)), {
      entitlementId: text(form, 'entitlementId'),
      reason: text(form, 'reason'),
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(page);
  return {};
}
