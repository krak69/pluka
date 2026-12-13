import { DbError, type ContactMessageRepository } from '@pluka/db';
import { z } from 'zod';

import { parseCommand, validationError } from '../errors.js';

/**
 * Formulaire de contact de pluka.run/contact (migration 0153).
 *
 * Le message est mis en file ; le worker l'envoie à la boîte PLUKA, avec
 * l'adresse de l'expéditeur en `Reply-To`, puis l'efface.
 *
 * Le sujet vient d'une liste fermée, la même que la contrainte de la table :
 * il sert à trier la boîte, aucun traitement n'en dépend.
 */

export const CONTACT_TOPICS = [
  'question',
  'app_issue',
  'race_info',
  'organizer_space',
  'personal_data',
  'report',
  'press',
  'other',
] as const;

export type ContactTopic = (typeof CONTACT_TOPICS)[number];

export interface ContactMessageContext {
  readonly repositories: { readonly contactMessages: ContactMessageRepository };
}

export const submitContactMessageCommandSchema = z.object({
  /** L'adresse IP de la requête, lue par le site ; jamais stockée telle quelle (0052). */
  clientIp: z.string().max(64).nullable(),
  topic: z.enum(CONTACT_TOPICS, { message: 'choisissez un sujet' }),
  senderName: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    z.string().trim().max(120, '120 caractères au plus').nullable(),
  ),
  senderEmail: z.string().trim().max(254).email('adresse e-mail invalide'),
  body: z.string().trim().min(1, 'écrivez votre message').max(5000, '5 000 caractères au plus'),
});

/** `limited` : trop de messages depuis cette adresse, pour l'heure. */
export async function submitContactMessage(
  context: ContactMessageContext,
  input: unknown,
): Promise<'sent' | 'limited'> {
  const useCase = 'submitContactMessage';
  const command = parseCommand(submitContactMessageCommandSchema, input, useCase);

  try {
    return await context.repositories.contactMessages.submit(command);
  } catch (error) {
    if (error instanceof DbError && error.code === 'constraint_violation') {
      throw validationError(useCase, 'message invalide');
    }
    throw error;
  }
}
