'use server';

import {
  DomainError,
  EntitlementError,
  publishPostRaceReview,
  savePostRaceReview,
  sendPlukaFeedback,
  withdrawPostRaceReview,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { communityEnabled } from '@/lib/community';
import {
  parseChrono,
  plukaFeedbackContext,
  postRaceContext,
  postRacePublicationContext,
  postRaceSharePath,
  type PostRaceErrorCode,
  type ShareErrorCode,
} from '@/lib/post-race';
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

/** Les cases cochées d'une question à plusieurs choix. */
function ticked(form: FormData, key: string): string[] {
  return form.getAll(key).filter((value): value is string => typeof value === 'string');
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
        // Aucune case cochée est une réponse : la question était posée.
        ...(form.get('helpedAsked') === '1' ? { helpedMost: ticked(form, 'helpedMost') } : {}),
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

/**
 * « Et PLUKA ? » — envoyé à part, après le bilan (0130 ; décisions du
 * 2026-12-05). Renvoyer remplace l'envoi précédent.
 */
export async function sendPlukaFeedbackAction(form: FormData): Promise<void> {
  const participantRaceId = text(form, 'participantRaceId') ?? '';
  const self = `/courses/${encodeURIComponent(participantRaceId)}/apres-course`;
  const session = await requireSession(self);

  let failure: PostRaceErrorCode | null = null;
  try {
    await sendPlukaFeedback(plukaFeedbackContext(session), {
      participantRaceId,
      help: text(form, 'plukaHelp'),
      areas: ticked(form, 'plukaAreas'),
      text: text(form, 'plukaText'),
    });
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    if (error.code === 'validation') failure = 'text' in error.details ? 'pluka-long' : 'pluka';
    else if (error.code === 'invalid_state') failure = 'statut';
    else throw error;
  }

  if (failure !== null) redirect(`${self}?pluka=modifier&erreur=${failure}#pluka`);
  redirect(`${self}?pluka=envoye#pluka`);
}

/**
 * Publier son retour aux futurs participants, après l'aperçu (0129 ; décisions
 * du 2026-12-05). Sans JavaScript, le formulaire envoie ses cases cochées.
 */
export async function publishPostRaceAction(form: FormData): Promise<void> {
  const participantRaceId = text(form, 'participantRaceId') ?? '';
  const share = postRaceSharePath(encodeURIComponent(participantRaceId));
  const session = await requireSession(share);

  let failure: ShareErrorCode | null = communityEnabled() ? null : 'ferme';
  let threadId: string | null = null;
  if (failure === null) {
    try {
      threadId = await publishPostRaceReview(postRacePublicationContext(session), {
        participantRaceId,
        title: text(form, 'title') ?? '',
        advice: text(form, 'advice') ?? '',
        showFirstName: form.get('showFirstName') === '1',
        showFinishTime: form.get('showFinishTime') === '1',
        showChange: form.get('showChange') === '1',
        waypointId: text(form, 'waypointId'),
      });
    } catch (error) {
      if (!(error instanceof DomainError)) throw error;
      if (error.code === 'validation') failure = 'title' in error.details ? 'titre' : 'conseil';
      else if (error.code === 'conflict') failure = 'deja';
      else if (error.code === 'invalid_state') failure = 'bilan';
      else throw error;
    }
  }

  if (failure !== null || threadId === null) redirect(`${share}?erreur=${failure ?? 'bilan'}`);
  revalidatePath('/communaute', 'layout');
  redirect(`${share}?publie=1`);
}

/** Retirer son retour, de son édition comme des suivantes. */
export async function withdrawPostRaceAction(form: FormData): Promise<void> {
  const participantRaceId = text(form, 'participantRaceId') ?? '';
  const share = postRaceSharePath(encodeURIComponent(participantRaceId));
  const session = await requireSession(share);
  await withdrawPostRaceReview(postRacePublicationContext(session), { participantRaceId });
  revalidatePath('/communaute', 'layout');
  redirect(`${share}?retire=1`);
}
