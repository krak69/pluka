import { DbError, type PresentationRequestRepository } from '@pluka/db';
import { z } from 'zod';

import { parseCommand, validationError } from '../errors.js';

/**
 * Demande de présentation d'un organisateur, depuis pluka.run/organisateurs
 * (migrations 0152 et 0177).
 *
 * Les champs suivent le brief SEO du 2026-12-22 : nom, e-mail, événement,
 * date, nombre approximatif d'inscrits, message facultatif.
 *
 * La demande est mise en file ; le worker l'envoie à la boîte PLUKA, avec
 * l'adresse de l'organisateur en `Reply-To`, puis l'efface. Rien n'en est
 * gardé comme prospect.
 */

export interface PresentationRequestContext {
  readonly repositories: { readonly presentationRequests: PresentationRequestRepository };
}

const optionalText = (schema: z.ZodString) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    schema.nullable(),
  );

export const submitPresentationRequestCommandSchema = z.object({
  /** L'adresse IP de la requête, lue par le site ; jamais stockée telle quelle (0052). */
  clientIp: z.string().max(64).nullable(),
  eventName: z
    .string()
    .trim()
    .min(1, 'indiquez le nom de l’événement')
    .max(160, '160 caractères au plus'),
  contactName: z
    .string()
    .trim()
    .min(1, 'indiquez votre nom et votre fonction')
    .max(160, '160 caractères au plus'),
  contactEmail: z.string().trim().max(254).email('adresse e-mail invalide'),
  /** Date de la prochaine édition, saisie libre (« mi-juin ») : PLUKA ne la calcule pas. */
  eventDate: optionalText(z.string().trim().max(40, '40 caractères au plus')),
  /** Saisie libre, transmise telle quelle : PLUKA ne la calcule pas. */
  expectedParticipants: optionalText(z.string().trim().max(40, '40 caractères au plus')),
  body: optionalText(z.string().trim().max(5000, '5 000 caractères au plus')),
});

/** `limited` : trop de demandes depuis cette adresse, pour l'heure. */
export async function submitPresentationRequest(
  context: PresentationRequestContext,
  input: unknown,
): Promise<'sent' | 'limited'> {
  const useCase = 'submitPresentationRequest';
  const command = parseCommand(submitPresentationRequestCommandSchema, input, useCase);

  try {
    return await context.repositories.presentationRequests.submit(command);
  } catch (error) {
    if (error instanceof DbError && error.code === 'constraint_violation') {
      throw validationError(useCase, 'demande invalide');
    }
    throw error;
  }
}
