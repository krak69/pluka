'use server';

import { acknowledgeOfficialChanges } from '@pluka/domain';
import { revalidatePath } from 'next/cache';

import type { ActionState } from '@/app/actions';
import { officialChangeContext } from '@/lib/official-changes';
import { requireSession } from '@/lib/session';

/**
 * « J'ai pris connaissance » — migration 0149.
 *
 * Le coureur referme lui-même, comme l'alerte de départ : la consultation ne se
 * déduit pas d'un simple affichage. Rien d'autre ne change — ni Plan, ni
 * Nutrition, ni Préparation (SOURCES_EXTRACTION §46).
 */
export async function acknowledgeOfficialChangesAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const value = form.get('participantRaceId');
  const participantRaceId = typeof value === 'string' ? value : '';
  const session = await requireSession(`/courses/${participantRaceId}/course`);

  try {
    await acknowledgeOfficialChanges(officialChangeContext(session), { participantRaceId });
  } catch {
    return { error: 'Ce n’a pas pu être enregistré. Réessaie dans un instant.' };
  }

  revalidatePath(`/courses/${participantRaceId}/course`);
  revalidatePath('/');
  return {};
}
