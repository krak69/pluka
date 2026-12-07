/**
 * Race Pack hors ligne, côté page — 00_PRODUCT_SPEC §40 ; 01_ARCHITECTURE §26 ;
 * 02_DATA_MODEL §37 point 8 ; AC-OFF-01 à 05 (décisions du 2026-12-07).
 *
 * Le service worker (`public/sw.js`) est le seul à toucher aux copies gardées
 * sur l'appareil. La page lui parle par message : garder, retirer ou dater un
 * Race Pack, tout effacer, ou annoncer le compte connecté.
 *
 * Ce qui est gardé, et seulement cela : la copie d'un Race Pack que le coureur
 * a demandé à garder, et les fichiers statiques qui l'affichent. Pas de
 * chiffrement applicatif : la clé vivrait sur le même appareil que les données.
 * La protection tient à trois règles — la copie est demandée, elle s'efface à
 * la déconnexion et au changement de compte, et elle dit toujours sa date.
 */

export type OfflineMessage =
  | {
      readonly type: 'save';
      readonly pathname: string;
      readonly title: string;
      readonly assets: readonly string[];
    }
  | { readonly type: 'remove'; readonly pathname: string }
  | { readonly type: 'info'; readonly pathname: string }
  | { readonly type: 'purge' }
  | { readonly type: 'claim'; readonly owner: string };

export interface OfflineReply {
  readonly result?: 'saved' | 'not_available' | 'failed' | 'removed' | 'purged' | 'claimed';
  readonly savedAt?: string | null;
}

/** Le service worker actif, s'il y en a un ; jamais d'attente sur un enregistrement absent. */
async function activeWorker(): Promise<ServiceWorker | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration('/');
  return registration?.active ?? null;
}

export function offlineSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'caches' in window;
}

/** Envoie un message au service worker et attend sa réponse ; nul sans service worker. */
export async function askOfflineWorker(message: OfflineMessage): Promise<OfflineReply | null> {
  const worker = await activeWorker();
  if (worker === null) return null;

  return new Promise((resolve) => {
    const channel = new MessageChannel();
    const timer = window.setTimeout(() => resolve(null), 30_000);
    channel.port1.onmessage = (event: MessageEvent<OfflineReply>) => {
      window.clearTimeout(timer);
      resolve(event.data);
    };
    worker.postMessage(message, [channel.port2]);
  });
}

/** Les fichiers statiques que la page a chargés, à garder avec elle. */
export function pageAssets(): readonly string[] {
  const loaded = performance
    .getEntriesByType('resource')
    .map((entry) => entry.name)
    .filter((url) => url.startsWith(`${window.location.origin}/_next/static/`));
  const declared = [
    ...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]'),
  ].map((link) => link.href);
  const scripts = [...document.querySelectorAll<HTMLScriptElement>('script[src]')].map(
    (script) => script.src,
  );
  return [...new Set([...declared, ...scripts, ...loaded])];
}
