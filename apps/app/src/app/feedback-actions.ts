'use server';

import { DomainError, submitAppFeedback } from '@pluka/domain';

import { feedbackContext } from '@/lib/feedback';
import { getSession } from '@/lib/session';

/**
 * Retour bêta depuis l'app — migration 0155.
 *
 * Le message part à hello@pluka.run par le worker, avec l'adresse du compte
 * connecté ; la base la lit elle-même, rien n'est pris du formulaire.
 */

export type FeedbackOutcome =
  | { readonly state: 'idle' }
  | { readonly state: 'sent' }
  | { readonly state: 'limited' }
  | { readonly state: 'error'; readonly message: string };

export async function sendAppFeedback(
  _previous: FeedbackOutcome,
  form: FormData,
): Promise<FeedbackOutcome> {
  const session = await getSession();
  if (session === null) {
    return { state: 'error', message: 'La session a expiré : une reconnexion est nécessaire.' };
  }

  const text = (name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value : '';
  };

  try {
    const state = await submitAppFeedback(feedbackContext(session), {
      kind: text('kind'),
      body: text('body'),
      page: text('page') || null,
    });
    return { state };
  } catch (error) {
    if (error instanceof DomainError && error.code === 'validation') {
      return {
        state: 'error',
        message: error.details?.['body'] ?? 'Un type de retour et quelques mots sont nécessaires.',
      };
    }
    console.error('retour bêta : erreur non traduite', {
      code: error instanceof DomainError ? error.code : 'inconnu',
    });
    return { state: 'error', message: 'L’envoi a échoué. Nouvel essai possible dans un instant.' };
  }
}
