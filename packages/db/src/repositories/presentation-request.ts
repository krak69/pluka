import { mapPostgrestError, type PostgrestLikeError } from '../errors.js';
import { defineRepository } from '../repository.js';

/*
 * Demande de présentation organisateur — migrations 0152 et 0177 (date, message facultatif).
 *
 * Une seule fonction, ouverte à `anon` : elle écrit la demande dans une file
 * privée et ne rend que `sent` ou `limited`. Rien ne se lit ici : c'est ce
 * qui permet au site public de l'appeler sans lire la base (01_ARCHITECTURE
 * §4.1).
 */

export interface SubmitPresentationRequestInput {
  readonly clientIp: string | null;
  readonly eventName: string;
  readonly contactName: string;
  readonly contactEmail: string;
  readonly eventDate: string | null;
  readonly expectedParticipants: string | null;
  readonly body: string | null;
}

export interface PresentationRequestRepository {
  /** Met la demande en file. `limited` : la limite de débit est atteinte. */
  submit(input: SubmitPresentationRequestInput): Promise<'sent' | 'limited'>;
}

export const presentationRequestRepository = defineRepository<PresentationRequestRepository>(
  (context) => ({
    async submit(input) {
      const operation = 'submit_presentation_request';
      const result = await context.client.rpc(operation, {
        p_client_ip: input.clientIp ?? '',
        p_event_name: input.eventName,
        p_contact_name: input.contactName,
        p_contact_email: input.contactEmail,
        p_event_date: input.eventDate ?? '',
        p_expected_participants: input.expectedParticipants ?? '',
        p_body: input.body ?? '',
      });

      if (result.error !== null) {
        throw mapPostgrestError(result.error as PostgrestLikeError, operation);
      }
      return result.data === 'limited' ? 'limited' : 'sent';
    },
  }),
);
