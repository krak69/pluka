'use server';

import { DomainError, setPreparationReady } from '@pluka/domain';
import { revalidatePath } from 'next/cache';

import { seasonContext } from '@/lib/season';
import { requireSession } from '@/lib/session';

/**
 * « Je suis prêt » / « Pas encore » — 00_PRODUCT_SPEC §11 ; décisions du
 * 2026-12-04. Un formulaire sans JavaScript : Ma saison se relit sur place.
 * Pas de redirection vers `/saison#…` : la même page avec une seule ancre
 * n'est pas renavigée, et l'écran ne se mettait pas à jour.
 */
export async function setPreparationReadyAction(form: FormData): Promise<void> {
  const session = await requireSession('/saison');
  const participantRaceId = String(form.get('participantRaceId') ?? '');
  try {
    await setPreparationReady(seasonContext(session), {
      participantRaceId,
      ready: form.get('ready') === '1',
    });
  } catch (error) {
    // Une course close entre-temps : Ma saison relue le montre.
    if (!(error instanceof DomainError)) throw error;
  }
  revalidatePath('/saison');
}
