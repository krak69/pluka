import type { PlukaClient } from '@pluka/db';

import { transient } from './errors.js';
import type { ContactMessageClaim, ContactMessageStore } from './ports.js';

/**
 * Adaptateur des messages du formulaire de pluka.run/contact — migration 0153.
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

const NOT_SENDABLE: ContactMessageClaim = {
  sendable: false,
  topic: null,
  senderName: null,
  senderEmail: null,
  body: null,
  attempt: 0,
};

export function createContactMessageStore(client: PlukaClient): ContactMessageStore {
  return {
    async claim(messageId) {
      const operation = 'worker_claim_contact_message';
      const data = unwrapRpc(
        await rpc(client).rpc(operation, { p_message_id: messageId }),
        operation,
      );
      const row = (Array.isArray(data) ? data[0] : undefined) as
        Record<string, unknown> | undefined;

      if (row === undefined || row['sendable'] !== true) return NOT_SENDABLE;

      return {
        sendable: true,
        topic: text(row['topic']),
        senderName: text(row['sender_name']),
        senderEmail: text(row['sender_email']),
        body: text(row['body']),
        attempt: typeof row['attempt'] === 'number' ? row['attempt'] : 1,
      };
    },

    async complete(messageId) {
      const operation = 'worker_complete_contact_message';
      unwrapRpc(await rpc(client).rpc(operation, { p_message_id: messageId }), operation);
    },

    async fail(messageId, error, abandon) {
      const operation = 'worker_fail_contact_message';
      const data = unwrapRpc(
        await rpc(client).rpc(operation, {
          p_message_id: messageId,
          p_error: error,
          p_abandon: abandon,
        }),
        operation,
      );
      return typeof data === 'number' ? data : 0;
    },
  };
}
