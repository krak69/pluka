'use client';

import { useEffect } from 'react';

import { askOfflineWorker, offlineSupported } from '@/lib/offline-cache';

/**
 * Le service worker du Race Pack hors ligne, posé dans le shell coureur.
 *
 * Flag `advanced_offline` allumé : il s'enregistre, puis efface les copies d'un
 * autre compte (`owner` est une empreinte du compte connecté). Flag coupé : ce
 * qui était gardé s'efface et il se désinscrit — couper le flag retire vraiment
 * la fonction, sans copie orpheline.
 */
export function OfflineRegistrar({
  enabled,
  owner,
}: {
  readonly enabled: boolean;
  readonly owner: string;
}) {
  useEffect(() => {
    if (!offlineSupported()) return;

    if (enabled) {
      void (async () => {
        await navigator.serviceWorker.register('/sw.js');
        await navigator.serviceWorker.ready;
        await askOfflineWorker({ type: 'claim', owner });
      })().catch(() => undefined);
      return;
    }

    void (async () => {
      await askOfflineWorker({ type: 'purge' });
      const registrations = await navigator.serviceWorker.getRegistrations();
      await Promise.all(registrations.map((registration) => registration.unregister()));
    })().catch(() => undefined);
  }, [enabled, owner]);

  return null;
}

/** Sur l'écran de connexion : personne n'est connecté, rien ne reste gardé (AC-OFF-05). */
export function OfflinePurge() {
  useEffect(() => {
    if (!offlineSupported()) return;
    void askOfflineWorker({ type: 'purge' }).catch(() => undefined);
  }, []);

  return null;
}
