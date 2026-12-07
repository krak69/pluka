/*
 * PLUKA — service worker du Race Pack hors ligne (00_PRODUCT_SPEC §40 ;
 * 01_ARCHITECTURE §26 ; 02_DATA_MODEL §37 point 8 ; AC-OFF-01 à 05 ;
 * décisions du 2026-12-07).
 *
 * Il est le seul à toucher aux copies gardées sur l'appareil. La page lui
 * demande, par message, de garder, retirer ou dater un Race Pack, de tout
 * effacer, ou de vérifier que les copies sont bien celles du compte connecté
 * (src/lib/offline-cache.ts). Il ne met jamais rien en cache de lui-même.
 *
 * Quand le réseau manque :
 * - une page Race Pack gardée est resservie telle qu'elle a été copiée ;
 * - un fichier statique de Next aussi ;
 * - toute autre page affiche « Tu es hors ligne » et la liste des copies.
 * Le reste (requêtes non GET, autres origines, API) passe sans lui.
 */

const RACE_PACK_CACHE = 'pluka-race-pack-v1';
const ASSETS_CACHE = 'pluka-offline-assets-v1';
const META_CACHE = 'pluka-offline-meta-v1';
const OWNER_ENTRY = '/__pluka-offline-owner';
const TITLE_HEADER = 'x-pluka-title';
const SAVED_AT_HEADER = 'x-pluka-saved-at';
/** Posé par la page quand le Race Pack est complet : un écran verrouillé ne se garde pas. */
const READY_MARKER = 'data-race-pack-ready';
const RACE_PACK_PATH = /^\/courses\/[^/]+\/race-pack$/;
const KNOWN_CACHES = [RACE_PACK_CACHE, ASSETS_CACHE, META_CACHE];

/**
 * Un cache existant, pour le lire : `caches.open` en créerait un vide, et une
 * simple lecture ferait réapparaître des caches que la déconnexion a effacés.
 */
async function existing(name) {
  return (await caches.has(name)) ? caches.open(name) : null;
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Un cache d'une version précédente ne sert plus à rien : il s'efface.
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => name.startsWith('pluka-') && !KNOWN_CACHES.includes(name))
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

// ------------------------------------------------------------
// Les copies, à la demande de la page
// ------------------------------------------------------------

async function removeRacePack(pathname) {
  const pages = await existing(RACE_PACK_CACHE);
  await pages?.delete(pathname);
}

/** Tout ce que PLUKA garde hors ligne sur cet appareil (AC-OFF-05). */
async function purge() {
  const names = await caches.keys();
  await Promise.all(
    names.filter((name) => name.startsWith('pluka-')).map((name) => caches.delete(name)),
  );
}

/**
 * Une copie refaite à l'instant : la page est redemandée au serveur, qui
 * revérifie la session et le droit. Une session expirée (renvoi vers la
 * connexion) ou un droit perdu (écran verrouillé) ne remplacent pas une copie :
 * la copie s'efface.
 */
async function saveRacePack({ pathname, title, assets }) {
  if (typeof pathname !== 'string' || !RACE_PACK_PATH.test(pathname)) return 'failed';

  let response;
  try {
    response = await fetch(pathname, { cache: 'no-store', credentials: 'same-origin' });
  } catch {
    return 'failed';
  }
  const html = response.ok ? await response.text() : '';
  const landed = response.url ? new URL(response.url, self.location.origin).pathname : pathname;
  if (!html.includes(READY_MARKER) || landed !== pathname) {
    await removeRacePack(pathname);
    return 'not_available';
  }

  const pages = await caches.open(RACE_PACK_CACHE);
  await pages.put(
    pathname,
    new Response(html, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        [SAVED_AT_HEADER]: new Date().toISOString(),
        // Un en-tête ne porte que de l'ASCII.
        [TITLE_HEADER]: encodeURIComponent(String(title ?? 'Race Pack')),
      },
    }),
  );

  // Les fichiers statiques de la page (styles, scripts, polices) : ni session ni donnée.
  const files = await caches.open(ASSETS_CACHE);
  await Promise.all(
    (Array.isArray(assets) ? assets : [])
      .filter((url) => {
        const parsed = new URL(url, self.location.origin);
        return (
          parsed.origin === self.location.origin && parsed.pathname.startsWith('/_next/static/')
        );
      })
      .map((url) => files.add(url).catch(() => undefined)),
  );
  return 'saved';
}

async function savedAt(pathname) {
  const pages = await existing(RACE_PACK_CACHE);
  const saved = await pages?.match(pathname);
  return saved?.headers.get(SAVED_AT_HEADER) ?? null;
}

/**
 * Le compte connecté sur l'appareil. Un autre que le précédent : les copies du
 * précédent s'effacent avant toute chose. `owner` est une empreinte, pas l'id.
 */
async function claim(owner) {
  const meta = await existing(META_CACHE);
  const previous = await meta?.match(OWNER_ENTRY);
  const known = previous === undefined ? null : await previous.text();
  if (known !== null && known !== owner) await purge();
  const fresh = await caches.open(META_CACHE);
  await fresh.put(OWNER_ENTRY, new Response(String(owner)));
}

async function handle(message) {
  switch (message?.type) {
    case 'save':
      return { result: await saveRacePack(message) };
    case 'remove':
      await removeRacePack(message.pathname);
      return { result: 'removed' };
    case 'info':
      return { savedAt: await savedAt(message.pathname) };
    case 'purge':
      await purge();
      return { result: 'purged' };
    case 'claim':
      await claim(message.owner);
      return { result: 'claimed' };
    default:
      return { result: 'unknown' };
  }
}

self.addEventListener('message', (event) => {
  // Seule une page de l'app parle au service worker.
  if (event.origin !== undefined && event.origin !== '' && event.origin !== self.location.origin) {
    return;
  }
  const port = event.ports?.[0];
  event.waitUntil(
    handle(event.data)
      .catch(() => ({ result: 'failed' }))
      .then((reply) => port?.postMessage(reply)),
  );
});

// ------------------------------------------------------------
// Hors ligne
// ------------------------------------------------------------

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function offlinePage() {
  const pages = await existing(RACE_PACK_CACHE);
  const keys = pages === null ? [] : await pages.keys();
  const items = await Promise.all(
    keys.map(async (request) => {
      const saved = await pages.match(request);
      const title = decodeURIComponent(saved?.headers.get(TITLE_HEADER) ?? 'Race Pack');
      const at = saved?.headers.get(SAVED_AT_HEADER);
      const when =
        at === null || at === undefined
          ? ''
          : ` — copie du ${new Date(at).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' })}`;
      const path = new URL(request.url).pathname;
      return `<li><a href="${escapeHtml(path)}">${escapeHtml(title)}</a>${escapeHtml(when)}</li>`;
    }),
  );
  const list =
    items.length === 0
      ? '<p>Aucun Race Pack n’est gardé sur cet appareil.</p>'
      : `<p>Race Packs gardés sur cet appareil :</p><ul>${items.join('')}</ul>`;
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Hors ligne · PLUKA</title><style>body{margin:0;padding:24px;font-family:system-ui,sans-serif;background:#F2F0E9;color:#0E1A17;line-height:1.5}a{color:#14342C;font-weight:600}</style></head><body><h1>Tu es hors ligne</h1>${list}<p>Ces copies ne se mettent pas à jour sans réseau.</p></body></html>`;
  return new Response(html, {
    status: 503,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}

async function networkThen(request, cacheName, key) {
  try {
    return await fetch(request);
  } catch (error) {
    const cache = await existing(cacheName);
    const saved = await cache?.match(key, { ignoreSearch: true });
    if (saved !== undefined) return saved;
    if (request.mode === 'navigate') return offlinePage();
    throw error;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    if (RACE_PACK_PATH.test(url.pathname)) {
      event.respondWith(networkThen(request, RACE_PACK_CACHE, url.pathname));
      return;
    }
    event.respondWith(fetch(request).catch(() => offlinePage()));
    return;
  }

  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(networkThen(request, ASSETS_CACHE, request));
  }
});
