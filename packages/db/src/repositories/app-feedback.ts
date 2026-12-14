import { mapPostgrestError, type PostgrestLikeError } from '../errors.js';
import { defineRepository } from '../repository.js';

/*
 * Retour bêta depuis l'app — migration 0155.
 *
 * Une seule fonction, réservée à un compte connecté : le message part en file
 * vers la boîte PLUKA, avec l'adresse du compte. Rien ne se lit ici.
 */

export type AppFeedbackKind = 'bug' | 'idea' | 'other';

export interface SubmitAppFeedbackInput {
  readonly kind: AppFeedbackKind;
  readonly body: string;
  /** Le chemin de l'écran d'où part le retour. */
  readonly page: string | null;
}

export interface AppFeedbackRepository {
  submit(input: SubmitAppFeedbackInput): Promise<'sent' | 'limited'>;
}

export const appFeedbackRepository = defineRepository<AppFeedbackRepository>((context) => ({
  async submit(input) {
    const operation = 'submit_app_feedback';
    const result = await context.client.rpc(operation, {
      p_kind: input.kind,
      p_body: input.body,
      p_page: input.page ?? '',
    });

    if (result.error !== null) {
      throw mapPostgrestError(result.error as PostgrestLikeError, operation);
    }
    return result.data === 'limited' ? 'limited' : 'sent';
  },
}));
