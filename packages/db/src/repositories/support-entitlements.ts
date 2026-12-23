import { DbError, mapPostgrestError, type PostgrestLikeError } from '../errors.js';
import { defineRepository, type RepositoryContext } from '../repository.js';
import type { PlukaClient } from '../types.js';

/*
 * Droits accordés par le support — migration 0161, 04_ENTITLEMENTS §95-96.
 *
 * Chaque fonction SQL porte la garde admin PLUKA (Support exclu), vérifie la
 * portée et écrit le journal ; ce repository ne décide rien.
 */

export type SupportEntitlementKind = 'race_pass' | 'plus';

export interface SupportEntitlementGrant {
  readonly userId: string;
  readonly kind: SupportEntitlementKind;
  /** La participation visée par un Race Pass ; nulle pour le Pass Saison. */
  readonly participantRaceId: string | null;
  readonly endsAt: string;
  readonly reason: string;
}

export interface SupportEntitlementRepository {
  /** Rend l'identifiant du droit créé. */
  grant(grant: SupportEntitlementGrant): Promise<string>;
  setEnd(entitlementId: string, endsAt: string): Promise<void>;
  revoke(entitlementId: string, reason: string): Promise<void>;
}

interface RpcCapableClient {
  rpc(name: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
}

async function invoke(
  client: PlukaClient,
  operation: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const result = await (client as unknown as RpcCapableClient).rpc(operation, args);

  if (result.error !== null && result.error !== undefined) {
    throw mapPostgrestError(result.error as PostgrestLikeError, operation);
  }

  return result.data;
}

export const supportEntitlementRepository = defineRepository<SupportEntitlementRepository>(
  (context) => ({
    async grant(grant) {
      const operation = 'admin_grant_support_entitlement';
      const data = await invoke(context.client, operation, {
        p_user_id: grant.userId,
        p_kind: grant.kind,
        p_participant_race_id: grant.participantRaceId,
        p_ends_at: grant.endsAt,
        p_reason: grant.reason,
      });

      if (typeof data !== 'string') {
        throw new DbError({
          code: 'unknown',
          operation,
          message: 'la fonction devait rendre l’identifiant du droit',
        });
      }
      return data;
    },

    async setEnd(entitlementId, endsAt) {
      await invoke(context.client, 'admin_set_support_entitlement_end', {
        p_entitlement_id: entitlementId,
        p_ends_at: endsAt,
      });
    },

    async revoke(entitlementId, reason) {
      await invoke(context.client, 'admin_revoke_support_entitlement', {
        p_entitlement_id: entitlementId,
        p_reason: reason,
      });
    },
  }),
);

export interface SupportEntitlementRepositories {
  readonly supportEntitlements: SupportEntitlementRepository;
}

export function createSupportEntitlementRepositories(
  context: RepositoryContext,
): SupportEntitlementRepositories {
  return { supportEntitlements: supportEntitlementRepository(context) };
}
