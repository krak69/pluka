import { createHash } from 'node:crypto';

import { loadFeatureFlags } from '@pluka/config';

/** Race Pack hors ligne — flag `advanced_offline` (01_ARCHITECTURE §26), coupé par défaut. */
export function offlineEnabled(): boolean {
  return loadFeatureFlags({ FLAG_ADVANCED_OFFLINE: process.env.FLAG_ADVANCED_OFFLINE })
    .advanced_offline;
}

/**
 * Empreinte du compte pour l'appareil : de quoi reconnaître un changement de
 * compte sans écrire l'identifiant lui-même dans le stockage du navigateur.
 */
export function offlineOwner(userId: string): string {
  return createHash('sha256').update(`pluka-offline:${userId}`, 'utf8').digest('hex').slice(0, 32);
}
