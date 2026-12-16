import type { PlukaClient } from '@pluka/db';

import { transient } from './errors.js';
import type { RaceDiscoveryPorts } from './ports.js';

/**
 * Adaptateur des découvertes assistées — migration 0169.
 *
 * Trois fonctions `worker_*`, réservées à `service_role`. La réclamation est
 * un compare-and-set : une découverte faite, remplacée ou en échec rend `null`.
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

const parisDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' });

export function createRaceDiscoveryPorts(client: PlukaClient): RaceDiscoveryPorts {
  return {
    async begin(discoveryId) {
      const operation = 'worker_begin_race_discovery';
      const data = unwrapRpc(
        await rpc(client).rpc(operation, { p_discovery_id: discoveryId }),
        operation,
      );
      if (data === null || typeof data !== 'object') return null;

      const row = data as { siteUrl?: unknown; raceName?: unknown };
      if (typeof row.siteUrl !== 'string' || typeof row.raceName !== 'string') return null;
      return { siteUrl: row.siteUrl, raceName: row.raceName };
    },

    async complete(input) {
      const operation = 'worker_complete_race_discovery';
      unwrapRpc(
        await rpc(client).rpc(operation, {
          p_discovery_id: input.discoveryId,
          p_proposal: input.proposal,
          p_model: input.model,
          p_prompt_version: input.promptVersion,
          p_input_hash: input.inputHash,
          p_pages_read: input.pagesRead,
        }),
        operation,
      );
    },

    async fail(discoveryId, errorCode) {
      const operation = 'worker_fail_race_discovery';
      unwrapRpc(
        await rpc(client).rpc(operation, { p_discovery_id: discoveryId, p_error_code: errorCode }),
        operation,
      );
    },

    today: () => parisDay.format(new Date()),
  };
}
