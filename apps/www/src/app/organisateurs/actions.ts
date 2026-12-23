'use server';

import { presentationRequestRepository } from '@pluka/db';
import { DomainError, submitPresentationRequest } from '@pluka/domain';
import { headers } from 'next/headers';

import type { ContactOutcome } from '@/app/organisateurs/contact-outcome';
import { clientIp, formText, looksAutomated } from '@/lib/form-guard';
import { publicWriteClient } from '@/lib/public-db';

/**
 * Demande de présentation organisateur — migration 0152.
 *
 * La demande est mise en file par `submit_presentation_request` ; le worker
 * l'envoie à la boîte PLUKA, `Reply-To` à l'organisateur, puis l'efface.
 * Un robot démasqué (`looksAutomated`) reçoit la même réponse qu'un envoi
 * réussi.
 */
export async function requestPresentation(
  _previous: ContactOutcome,
  form: FormData,
): Promise<ContactOutcome> {
  if (looksAutomated(form, Date.now())) return { state: 'sent' };

  const values = Object.fromEntries(
    ['event', 'name', 'date', 'participants', 'email', 'message'].map((field) => [
      field,
      formText(form, field),
    ]),
  );
  const context = {
    repositories: {
      presentationRequests: presentationRequestRepository({ client: publicWriteClient() }),
    },
  };

  try {
    const state = await submitPresentationRequest(context, {
      clientIp: clientIp(await headers()),
      eventName: values['event'],
      contactName: values['name'],
      contactEmail: values['email'],
      eventDate: values['date'],
      expectedParticipants: values['participants'],
      body: values['message'],
    });
    return { state };
  } catch (error) {
    if (error instanceof DomainError && error.code === 'validation') {
      return {
        state: 'error',
        message: 'Certaines informations sont à corriger.',
        fieldErrors: error.details,
        values,
      };
    }
    console.error('demande de présentation : erreur non traduite', {
      name: error instanceof Error ? error.name : 'inconnu',
    });
    return {
      state: 'error',
      message: 'Votre demande n’est pas partie. Réessayez dans un instant.',
      values,
    };
  }
}
