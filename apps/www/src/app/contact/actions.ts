'use server';

import { contactMessageRepository } from '@pluka/db';
import { DomainError, submitContactMessage } from '@pluka/domain';
import { headers } from 'next/headers';

import type { ContactMessageOutcome } from '@/app/contact/contact-outcome';
import { clientIp, formText, looksAutomated } from '@/lib/form-guard';
import { publicWriteClient } from '@/lib/public-db';

/**
 * Message de pluka.run/contact — migration 0153.
 *
 * Le message est mis en file par `submit_contact_message` ; le worker
 * l'envoie à la boîte PLUKA, `Reply-To` à l'expéditeur, puis l'efface. Un
 * robot démasqué (`looksAutomated`) reçoit la même réponse qu'un envoi réussi.
 */
export async function sendContactMessage(
  _previous: ContactMessageOutcome,
  form: FormData,
): Promise<ContactMessageOutcome> {
  if (looksAutomated(form, Date.now())) return { state: 'sent' };

  const values = Object.fromEntries(
    ['topic', 'name', 'email', 'message'].map((field) => [field, formText(form, field)]),
  );
  const context = {
    repositories: { contactMessages: contactMessageRepository({ client: publicWriteClient() }) },
  };

  try {
    const state = await submitContactMessage(context, {
      clientIp: clientIp(await headers()),
      topic: values['topic'],
      senderName: values['name'],
      senderEmail: values['email'],
      body: values['message'],
    });
    return state === 'sent' ? { state } : { state, values };
  } catch (error) {
    if (error instanceof DomainError && error.code === 'validation') {
      return {
        state: 'error',
        message: 'Certaines informations sont à corriger.',
        fieldErrors: error.details,
        values,
      };
    }
    console.error('message de contact : erreur non traduite', {
      name: error instanceof Error ? error.name : 'inconnu',
    });
    return {
      state: 'error',
      message: 'Votre message n’est pas parti. Réessayez dans un instant.',
      values,
    };
  }
}
