import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

import { describe, expect, it } from 'vitest';

import type { OfflineMessage, OfflineReply } from '@/lib/offline-cache';

/**
 * Race Pack hors ligne — 00_PRODUCT_SPEC §40 ; 01_ARCHITECTURE §26 ;
 * 02_DATA_MODEL §37 point 8 ; AC-OFF-01 à 05 (décisions du 2026-12-07).
 *
 * Le service worker (`public/sw.js`) est exécuté tel quel dans un bac à sable,
 * avec un CacheStorage en mémoire et un réseau simulé.
 */

const ORIGIN = 'https://app.pluka.test';
const PACK = '/courses/11111111-1111-4111-8111-111111111111/race-pack';
const OTHER_PACK = '/courses/22222222-2222-4222-8222-222222222222/race-pack';
const RACE_PACK_CACHE = 'pluka-race-pack-v1';
const ASSETS_CACHE = 'pluka-offline-assets-v1';

const READY = '<article data-race-pack-ready="">Race Pack produit le 18 juin à 18:40</article>';
const LOCKED = '<section class="rk-locked">Ta course sur papier, avec le Race Pass.</section>';

function keyOf(request: RequestInfo | URL): string {
  const raw =
    typeof request === 'string' ? request : request instanceof URL ? request.href : request.url;
  return new URL(raw, ORIGIN).pathname;
}

class MemoryCache {
  readonly entries = new Map<string, Response>();
  constructor(private readonly network: (request: RequestInfo) => Promise<Response>) {}

  async put(request: RequestInfo | URL, response: Response) {
    this.entries.set(keyOf(request), response);
  }
  async add(request: RequestInfo | URL) {
    this.entries.set(keyOf(request), await this.network(keyOf(request)));
  }
  async match(request: RequestInfo | URL) {
    return this.entries.get(keyOf(request))?.clone();
  }
  async delete(request: RequestInfo | URL) {
    return this.entries.delete(keyOf(request));
  }
  async keys() {
    return [...this.entries.keys()].map((path) => new Request(`${ORIGIN}${path}`));
  }
}

class MemoryCaches {
  readonly stores = new Map<string, MemoryCache>();
  constructor(private readonly network: (request: RequestInfo) => Promise<Response>) {}

  async open(name: string) {
    const existing = this.stores.get(name);
    if (existing !== undefined) return existing;
    const created = new MemoryCache(this.network);
    this.stores.set(name, created);
    return created;
  }
  async has(name: string) {
    return this.stores.has(name);
  }
  async delete(name: string) {
    return this.stores.delete(name);
  }
  async keys() {
    return [...this.stores.keys()];
  }
}

function page(html: string, url: string): Response {
  const response = new Response(html, { headers: { 'content-type': 'text/html' } });
  Object.defineProperty(response, 'url', { value: url });
  return response;
}

type Handler = (event: Record<string, unknown>) => void;

/** Le service worker, avec un réseau qu'on règle : une page par adresse, ou hors ligne. */
function loadWorker() {
  const network = {
    offline: false,
    pages: new Map<string, () => Response>(),
  };
  const fetcher = async (request: RequestInfo): Promise<Response> => {
    if (network.offline) throw new TypeError('Failed to fetch');
    const path = keyOf(request);
    const make = network.pages.get(path);
    return make === undefined ? new Response(`/* ${path} */`) : make();
  };
  const handlers = new Map<string, Handler>();
  const caches = new MemoryCaches(fetcher);
  const context = {
    self: {
      location: new URL(ORIGIN),
      addEventListener: (type: string, handler: Handler) => handlers.set(type, handler),
      skipWaiting: () => undefined,
      clients: { claim: async () => undefined },
    },
    caches,
    fetch: fetcher,
    Response,
    URL,
    Date,
    Promise,
    Array,
    String,
  };
  const source = readFileSync(fileURLToPath(new URL('../public/sw.js', import.meta.url)), 'utf8');
  vm.runInNewContext(source, context);

  async function send(message: OfflineMessage, origin = ORIGIN): Promise<OfflineReply | null> {
    let waited: Promise<unknown> = Promise.resolve();
    let reply: OfflineReply | null = null;
    handlers.get('message')?.({
      data: message,
      origin,
      ports: [{ postMessage: (data: OfflineReply) => (reply = data) }],
      waitUntil: (promise: Promise<unknown>) => (waited = promise),
    });
    await waited;
    return reply;
  }

  async function navigate(path: string): Promise<Response | null> {
    // `mode: 'navigate'` ne se construit pas : il se pose comme le navigateur le donnerait.
    const request = new Request(`${ORIGIN}${path}`);
    Object.defineProperty(request, 'mode', { value: 'navigate' });
    return dispatch(request);
  }

  async function dispatch(request: Request): Promise<Response | null> {
    let answer: Promise<Response> | Response | null = null;
    handlers.get('fetch')?.({ request, respondWith: (response: Response) => (answer = response) });
    return answer === null ? null : await answer;
  }

  return { network, caches, send, navigate, dispatch };
}

function serve(worker: ReturnType<typeof loadWorker>, path: string, html: string, url = path) {
  worker.network.pages.set(path, () => page(html, `${ORIGIN}${url}`));
}

describe('garder un Race Pack (01 §26)', () => {
  it('garde une copie refaite à l’instant, datée, avec ses seuls fichiers statiques', async () => {
    const worker = loadWorker();
    serve(worker, PACK, READY);

    const reply = await worker.send({
      type: 'save',
      pathname: PACK,
      title: 'Ultra des Aiguilles',
      assets: [
        `${ORIGIN}/_next/static/css/app.css`,
        `${ORIGIN}/api/billing/webhook`,
        'https://ailleurs.test/_next/static/x.js',
      ],
    });

    expect(reply).toEqual({ result: 'saved' });
    const info = await worker.send({ type: 'info', pathname: PACK });
    expect(Number.isNaN(Date.parse(info?.savedAt ?? ''))).toBe(false);
    const saved = await (await worker.caches.open(RACE_PACK_CACHE)).match(PACK);
    expect(saved?.headers.get('x-pluka-title')).toBe(encodeURIComponent('Ultra des Aiguilles'));
    expect([...(await worker.caches.open(ASSETS_CACHE)).entries.keys()]).toEqual([
      '/_next/static/css/app.css',
    ]);
  });

  it('ne garde rien d’autre qu’une page Race Pack', async () => {
    const worker = loadWorker();
    serve(worker, '/courses/x/plan', READY);

    await expect(
      worker.send({ type: 'save', pathname: '/courses/x/plan', title: 'Plan', assets: [] }),
    ).resolves.toEqual({ result: 'failed' });
    expect(worker.caches.stores.get(RACE_PACK_CACHE)?.entries.size ?? 0).toBe(0);
  });

  it('un droit perdu efface la copie au lieu de la remplacer par l’écran verrouillé', async () => {
    const worker = loadWorker();
    serve(worker, PACK, READY);
    await worker.send({ type: 'save', pathname: PACK, title: 'Ultra', assets: [] });
    serve(worker, PACK, LOCKED);

    await expect(
      worker.send({ type: 'save', pathname: PACK, title: 'Ultra', assets: [] }),
    ).resolves.toEqual({ result: 'not_available' });
    await expect(worker.send({ type: 'info', pathname: PACK })).resolves.toEqual({
      savedAt: null,
    });
  });

  it('une session expirée (renvoi vers la connexion) ne devient pas une copie', async () => {
    const worker = loadWorker();
    serve(worker, PACK, `<p>${READY}</p>`, `/connexion?returnTo=${PACK}`);

    await expect(
      worker.send({ type: 'save', pathname: PACK, title: 'Ultra', assets: [] }),
    ).resolves.toEqual({ result: 'not_available' });
  });

  it('sans réseau, la copie existante reste', async () => {
    const worker = loadWorker();
    serve(worker, PACK, READY);
    await worker.send({ type: 'save', pathname: PACK, title: 'Ultra', assets: [] });
    worker.network.offline = true;

    await expect(
      worker.send({ type: 'save', pathname: PACK, title: 'Ultra', assets: [] }),
    ).resolves.toEqual({ result: 'failed' });
    const info = await worker.send({ type: 'info', pathname: PACK });
    expect(info?.savedAt).not.toBeNull();
  });

  it('se retire à la demande, sans toucher aux autres', async () => {
    const worker = loadWorker();
    serve(worker, PACK, READY);
    serve(worker, OTHER_PACK, READY);
    await worker.send({ type: 'save', pathname: PACK, title: 'A', assets: [] });
    await worker.send({ type: 'save', pathname: OTHER_PACK, title: 'B', assets: [] });

    await worker.send({ type: 'remove', pathname: PACK });

    expect((await worker.send({ type: 'info', pathname: PACK }))?.savedAt).toBeNull();
    expect((await worker.send({ type: 'info', pathname: OTHER_PACK }))?.savedAt).not.toBeNull();
  });

  it('n’écoute pas une autre origine', async () => {
    const worker = loadWorker();

    await expect(worker.send({ type: 'purge' }, 'https://ailleurs.test')).resolves.toBeNull();
  });
});

describe('purge et changement de compte (AC-OFF-05)', () => {
  it('la purge efface toutes les copies PLUKA, rien d’autre', async () => {
    const worker = loadWorker();
    serve(worker, PACK, READY);
    await worker.send({ type: 'claim', owner: 'compte-a' });
    await worker.send({ type: 'save', pathname: PACK, title: 'Ultra', assets: [] });
    await worker.caches.open('autre-app');

    await worker.send({ type: 'purge' });

    expect(await worker.caches.keys()).toEqual(['autre-app']);
  });

  it('après la purge, une lecture ne recrée aucun cache vide', async () => {
    const worker = loadWorker();
    serve(worker, PACK, READY);
    await worker.send({ type: 'save', pathname: PACK, title: 'Ultra', assets: [] });
    await worker.send({ type: 'purge' });

    await worker.send({ type: 'info', pathname: PACK });
    await worker.send({ type: 'remove', pathname: PACK });
    worker.network.offline = true;
    await worker.navigate(PACK);
    await worker.navigate('/courses/x/plan');

    expect(await worker.caches.keys()).toEqual([]);
  });

  it('un autre compte sur l’appareil efface les copies du précédent', async () => {
    const worker = loadWorker();
    serve(worker, PACK, READY);
    await worker.send({ type: 'claim', owner: 'compte-a' });
    await worker.send({ type: 'save', pathname: PACK, title: 'Ultra', assets: [] });

    await worker.send({ type: 'claim', owner: 'compte-a' });
    expect((await worker.send({ type: 'info', pathname: PACK }))?.savedAt).not.toBeNull();

    await worker.send({ type: 'claim', owner: 'compte-b' });
    expect((await worker.send({ type: 'info', pathname: PACK }))?.savedAt).toBeNull();
  });
});

describe('hors ligne (AC-OFF-01 à 04)', () => {
  it('sert le réseau d’abord quand il répond, et ne garde rien de lui-même', async () => {
    const worker = loadWorker();
    serve(worker, PACK, 'frais');

    await expect((await worker.navigate(PACK))?.text()).resolves.toBe('frais');
    await worker.navigate('/courses/x/plan');
    expect(worker.caches.stores.get(RACE_PACK_CACHE)?.entries.size ?? 0).toBe(0);
  });

  it('sans réseau, sert la copie gardée du Race Pack', async () => {
    const worker = loadWorker();
    serve(worker, PACK, READY);
    await worker.send({ type: 'save', pathname: PACK, title: 'Ultra', assets: [] });
    worker.network.offline = true;

    await expect((await worker.navigate(`${PACK}?x=1`))?.text()).resolves.toContain(
      'Race Pack produit le',
    );
  });

  it('sans réseau, toute autre page le dit et liste les copies, échappées', async () => {
    const worker = loadWorker();
    serve(worker, PACK, READY);
    await worker.send({
      type: 'save',
      pathname: PACK,
      title: '<script>Ultra</script>',
      assets: [],
    });
    worker.network.offline = true;

    const response = await worker.navigate('/courses/x/plan');
    const html = (await response?.text()) ?? '';

    expect(response?.status).toBe(503);
    expect(html).toContain('Tu es hors ligne');
    expect(html).toContain(`href="${PACK}"`);
    expect(html).toContain('&lt;script&gt;Ultra&lt;/script&gt;');
    expect(html).not.toContain('<script>Ultra');
  });

  it('laisse passer les requêtes non GET, les autres origines et les API', async () => {
    const worker = loadWorker();

    expect(await worker.dispatch(new Request(`${ORIGIN}${PACK}`, { method: 'POST' }))).toBeNull();
    expect(await worker.dispatch(new Request('https://ailleurs.test/x'))).toBeNull();
    expect(await worker.dispatch(new Request(`${ORIGIN}/api/billing/webhook`))).toBeNull();
  });
});
