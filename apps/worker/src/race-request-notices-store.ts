import type { PlukaClient } from '@pluka/db';

import { transient } from './errors.js';
import type { RaceRequestNoticeClaim, RaceRequestNoticeStore } from './ports.js';

/**
 * Adaptateur des avis « ta course est sur PLUKA » — migration 0167.
 *
 * Trois fonctions `worker_*`, réservées à `service_role`.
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

const NOT_SENDABLE: RaceRequestNoticeClaim = {
  sendable: false,
  recipientEmail: null,
  firstName: null,
  raceName: null,
  eventName: null,
  attempt: 0,
};

export function createRaceRequestNoticeStore(client: PlukaClient): RaceRequestNoticeStore {
  return {
    async claim(noticeId) {
      const operation = 'worker_claim_race_request_notice';
      const data = unwrapRpc(
        await rpc(client).rpc(operation, { p_notice_id: noticeId }),
        operation,
      );
      const row = (Array.isArray(data) ? data[0] : undefined) as
        Record<string, unknown> | undefined;

      if (row === undefined || row['sendable'] !== true) return NOT_SENDABLE;

      return {
        sendable: true,
        recipientEmail: text(row['recipient_email']),
        firstName: text(row['first_name']),
        raceName: text(row['race_name']),
        eventName: text(row['event_name']),
        attempt: typeof row['attempt'] === 'number' ? row['attempt'] : 1,
      };
    },

    async complete(noticeId) {
      const operation = 'worker_complete_race_request_notice';
      unwrapRpc(await rpc(client).rpc(operation, { p_notice_id: noticeId }), operation);
    },

    async fail(noticeId, error, abandon) {
      const operation = 'worker_fail_race_request_notice';
      unwrapRpc(
        await rpc(client).rpc(operation, {
          p_notice_id: noticeId,
          p_error: error,
          p_abandon: abandon,
        }),
        operation,
      );
    },
  };
}
