'use server';

import { DomainError, EntitlementError, savePostRaceReview } from '@pluka/domain';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { parseChrono, postRaceContext, type PostRaceErrorCode } from '@/lib/post-race';
import { requireSession } from '@/lib/session';

/**
 * Enregistrer le bilan après-course — 00_PRODUCT_SPEC §23 ; décisions du
 * 2026-12-04. Un formulaire sans JavaScript : l'envoi revient sur le bilan.
 * Le module complet n'est envoyé que si l'écran l'a proposé ; le domaine
 * revérifie le droit.
 */

function text(form: FormData, key: string): string | null {
  const value = form.get(key);
  return typeof value === 'string' && value !== '' ? value : null;
}

export async function savePostRaceAction(form: FormData): Promise<void> {
  const participantRaceId = text(form, 'participantRaceId') ?? '';
  const self = `/courses/${encodeURIComponent(participantRaceId)}/apres-course`;
  const session = await requireSession(self);

  const resultStatus = text(form, 'resultStatus');
  const chrono = parseChrono(text(form, 'chrono') ?? '');
  let failure: PostRaceErrorCode | null =
    resultStatus === null
      ? 'statut'
      : chrono === 'invalid' && resultStatus !== 'dns'
        ? 'chrono'
        : null;

  if (failure === null) {
    try {
      await savePostRaceReview(postRaceContext(session), {
        participantRaceId,
        resultStatus,
        actualDurationSeconds: chrono === 'invalid' ? null : chrono,
        ...(form.get('advanced') === '1'
          ? {
              advanced: {
                overallFeeling: text(form, 'overallFeeling'),
                planAccuracy: text(form, 'planAccuracy'),
                nutritionFeedback: text(form, 'nutritionFeedback'),
                assistanceFeedback: text(form, 'assistanceFeedback'),
                equipmentFeedback: text(form, 'equipmentFeedback'),
                repeatSameText: text(form, 'repeatSameText'),
                changeText: text(form, 'changeText'),
                privateNote: text(form, 'privateNote'),
              },
            }
          : {}),
      });
    } catch (error) {
      if (error instanceof EntitlementError) failure = 'droit';
      else if (error instanceof DomainError && error.code === 'invalid_state') failure = 'tot';
      else if (error instanceof DomainError && error.code === 'validation') failure = 'long';
      else throw error;
    }
  }

  if (failure !== null) redirect(`${self}?modifier=1&erreur=${failure}#bilan`);
  // Le statut de la participation a changé : l'Accueil, le sélecteur et Ma
  // saison le relisent.
  revalidatePath('/', 'layout');
  redirect(`${self}?enregistre=1`);
}
