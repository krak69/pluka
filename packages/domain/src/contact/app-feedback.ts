import type { AppFeedbackRepository } from '@pluka/db';
import { z } from 'zod';

import { parseCommand } from '../errors.js';

/**
 * Retour bêta depuis l'app (migration 0155) : un problème, une idée, ou autre,
 * envoyé à la boîte PLUKA avec l'adresse du compte connecté.
 */

export interface AppFeedbackContext {
  readonly repositories: { readonly appFeedback: AppFeedbackRepository };
}

export const APP_FEEDBACK_KINDS = ['bug', 'idea', 'other'] as const;

export const submitAppFeedbackCommandSchema = z.object({
  kind: z.enum(APP_FEEDBACK_KINDS, { error: 'choisissez un type de retour' }),
  body: z.string().trim().min(1, 'écrivez votre retour').max(4000, '4 000 caractères au plus'),
  /** Le chemin de l'écran, jamais sa query : elle peut porter un jeton. */
  page: z
    .string()
    .max(300)
    .nullable()
    .transform((value) => (value === null ? null : value.split(/[?#]/)[0] || null)),
});

/** `limited` : trop de retours envoyés depuis ce compte, pour l'heure. */
export async function submitAppFeedback(
  context: AppFeedbackContext,
  input: unknown,
): Promise<'sent' | 'limited'> {
  const command = parseCommand(submitAppFeedbackCommandSchema, input, 'submitAppFeedback');
  return context.repositories.appFeedback.submit(command);
}
