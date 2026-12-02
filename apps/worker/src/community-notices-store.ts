import type { PlukaClient } from '@pluka/db';

import { transient } from './errors.js';
import type { CommunityNoticeClaim, CommunityNoticeStore } from './ports.js';

/**
 * Adaptateur des avis de contenu masqué — migration 0119.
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

const NOT_SENDABLE: CommunityNoticeClaim = {
  sendable: false,
  recipientEmail: null,
  firstName: null,
  kind: null,
  threadId: null,
  postId: null,
  threadTitle: null,
  excerpt: null,
  reason: null,
  note: null,
  attempt: 0,
};

export function createCommunityNoticeStore(client: PlukaClient): CommunityNoticeStore {
  return {
    async claim(noticeId) {
      const operation = 'worker_claim_community_notice';
      const data = unwrapRpc(
        await rpc(client).rpc(operation, { p_notice_id: noticeId }),
        operation,
      );
      const row = (Array.isArray(data) ? data[0] : undefined) as
        Record<string, unknown> | undefined;

      if (row === undefined || row['sendable'] !== true) return NOT_SENDABLE;

      const kind = row['kind'];
      return {
        sendable: true,
        recipientEmail: text(row['recipient_email']),
        firstName: text(row['first_name']),
        kind: kind === 'thread' || kind === 'post' ? kind : null,
        threadId: text(row['thread_id']),
        postId: text(row['post_id']),
        threadTitle: text(row['thread_title']),
        excerpt: text(row['excerpt']),
        reason: text(row['reason']),
        note: text(row['note']),
        attempt: typeof row['attempt'] === 'number' ? row['attempt'] : 1,
      };
    },

    async complete(noticeId) {
      const operation = 'worker_complete_community_notice';
      unwrapRpc(await rpc(client).rpc(operation, { p_notice_id: noticeId }), operation);
    },

    async fail(noticeId, error, abandon) {
      const operation = 'worker_fail_community_notice';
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
