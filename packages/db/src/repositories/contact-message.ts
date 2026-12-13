import { mapPostgrestError, type PostgrestLikeError } from '../errors.js';
import { defineRepository } from '../repository.js';

/*
 * Formulaire de contact de pluka.run/contact — migration 0153.
 *
 * Une seule fonction, ouverte à `anon` : elle écrit le message dans une file
 * privée et ne rend que `sent` ou `limited`. Rien ne se lit ici
 * (01_ARCHITECTURE §4.1).
 */

export interface SubmitContactMessageInput {
  readonly clientIp: string | null;
  readonly topic: string;
  readonly senderName: string | null;
  readonly senderEmail: string;
  readonly body: string;
}

export interface ContactMessageRepository {
  /** Met le message en file. `limited` : la limite de débit est atteinte. */
  submit(input: SubmitContactMessageInput): Promise<'sent' | 'limited'>;
}

export const contactMessageRepository = defineRepository<ContactMessageRepository>((context) => ({
  async submit(input) {
    const operation = 'submit_contact_message';
    const result = await context.client.rpc(operation, {
      p_client_ip: input.clientIp ?? '',
      p_topic: input.topic,
      p_sender_name: input.senderName ?? '',
      p_sender_email: input.senderEmail,
      p_body: input.body,
    });

    if (result.error !== null) {
      throw mapPostgrestError(result.error as PostgrestLikeError, operation);
    }
    return result.data === 'limited' ? 'limited' : 'sent';
  },
}));
