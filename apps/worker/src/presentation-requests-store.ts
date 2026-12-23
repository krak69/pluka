import type { PlukaClient } from '@pluka/db';

import { transient } from './errors.js';
import type { PresentationRequestClaim, PresentationRequestStore } from './ports.js';

/**
 * Adaptateur des demandes de présentation organisateur — migration 0152.
 *
 * Trois fonctions `worker_*`, réservées à `service_role`. Le contenu n'est lu
 * qu'au moment de l'envoi, et effacé dès qu'il est parti ou abandonné.
 */

type RpcClient = {
  rpc(name: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
};

function rpc(client: PlukaClient): RpcClient {
  return client as unknown as RpcClient;
}

function unwrapRpc(result: { data: unknown; error: unknown }, operation: string): unknown {
  if (result.error !== null && result.error !== undefined) {
    throw transient('DB_UNAVAILABLE', `${operation} a échoué`, result.error);
  }

  return result.data;
}

function text(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

const NOT_SENDABLE: PresentationRequestClaim = {
  sendable: false,
  eventName: null,
  contactName: null,
  contactEmail: null,
  eventDate: null,
  expectedParticipants: null,
  body: null,
  attempt: 0,
};

export function createPresentationRequestStore(client: PlukaClient): PresentationRequestStore {
  return {
    async claim(requestId) {
      const operation = 'worker_claim_presentation_request';
      const data = unwrapRpc(
        await rpc(client).rpc(operation, { p_request_id: requestId }),
        operation,
      );
      const row = (Array.isArray(data) ? data[0] : undefined) as
        Record<string, unknown> | undefined;

      if (row === undefined || row['sendable'] !== true) return NOT_SENDABLE;

      return {
        sendable: true,
        eventName: text(row['event_name']),
        contactName: text(row['contact_name']),
        contactEmail: text(row['contact_email']),
        eventDate: text(row['event_date']),
        expectedParticipants: text(row['expected_participants']),
        body: text(row['body']),
        attempt: typeof row['attempt'] === 'number' ? row['attempt'] : 1,
      };
    },

    async complete(requestId) {
      const operation = 'worker_complete_presentation_request';
      unwrapRpc(await rpc(client).rpc(operation, { p_request_id: requestId }), operation);
    },

    async fail(requestId, error, abandon) {
      const operation = 'worker_fail_presentation_request';
      const data = unwrapRpc(
        await rpc(client).rpc(operation, {
          p_request_id: requestId,
          p_error: error,
          p_abandon: abandon,
        }),
        operation,
      );
      return typeof data === 'number' ? data : 0;
    },
  };
}
