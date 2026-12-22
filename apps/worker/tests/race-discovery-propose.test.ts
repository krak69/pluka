import type { AIStructuredExtractionRequest } from '@pluka/contracts';
import type { Capture, RaceProposal, RaceProposalAnswer } from '@pluka/sources';
import { describe, expect, it } from 'vitest';

import { permanent } from '../src/errors.js';
import {
  handleRaceDiscoveryMessage,
  isRaceDiscoveryMessage,
} from '../src/jobs/race-discovery-propose.js';
import type { QueueMessage, RaceDiscoveryCompletion, WorkerPorts } from '../src/ports.js';

/** Job `source.propose` — migration 0169, SOURCES_EXTRACTION §11.2. */

const DISCOVERY = '00000000-0000-4000-8000-000000000169';
const SITE = 'https://trail.example/';

const PAGE = [
  '<h1>Trail des Gônes 2027</h1>',
  '<p>Le Trail des Gônes aura lieu le dimanche 13 juin 2027.</p>',
  '<p>Grand Trail : 42 km et 2 100 m D+, départ à 7h00.</p>',
].join('');

function html(body: string, url = SITE): Capture {
  return {
    bytes: new TextEncoder().encode(
      `<html><head><title>Trail</title></head><body>${body}</body></html>`,
    ),
    finalUrl: url,
    httpStatus: 200,
    contentType: 'text/html',
  };
}

const ANSWER: RaceProposalAnswer = {
  eventName: { value: 'Trail des Gônes', page: 1, quote: 'Trail des Gônes 2027' },
  edition: {
    startDate: {
      value: '2027-06-13',
      page: 1,
      quote: 'Le Trail des Gônes aura lieu le dimanche 13 juin 2027.',
    },
    endDate: null,
  },
  races: [
    {
      name: { value: 'Grand Trail', page: 1, quote: 'Grand Trail : 42 km' },
      distanceKm: { value: '42', page: 1, quote: 'Grand Trail : 42 km' },
      // Inventée : la page dit 2 100 m.
      elevationGainM: { value: '2500', page: 1, quote: '2 100 m D+' },
      startDate: null,
      startTime: { value: '07:00', page: 1, quote: 'départ à 7h00' },
    },
  ],
};

function setup(options: {
  readonly begin?: { siteUrl: string; raceName: string } | null;
  readonly ai?: 'none' | ((request: AIStructuredExtractionRequest<unknown>) => Promise<unknown>);
  readonly fetch?: (url: string) => Promise<Capture>;
}) {
  const completed: RaceDiscoveryCompletion[] = [];
  const failed: string[] = [];
  const requests: AIStructuredExtractionRequest<unknown>[] = [];
  const log = () => undefined;

  const extract = typeof options.ai === 'function' ? options.ai : async () => ANSWER;

  const ports = {
    sources: {
      fetch: (url: string) =>
        options.fetch?.(url) ??
        (url.endsWith('robots.txt')
          ? Promise.reject(new Error('404'))
          : Promise.resolve(html(PAGE))),
    },
    raceDiscoveries: {
      begin: () =>
        Promise.resolve(
          options.begin === undefined
            ? { siteUrl: SITE, raceName: 'Trail des Gônes' }
            : options.begin,
        ),
      complete: (input: RaceDiscoveryCompletion) => {
        completed.push(input);
        return Promise.resolve();
      },
      fail: (_id: string, code: string) => {
        failed.push(code);
        return Promise.resolve();
      },
      today: () => '2026-12-16',
    },
    ai:
      options.ai === 'none'
        ? null
        : {
            model: 'modele-test',
            provider: {
              name: 'test',
              extractStructured: async (request: AIStructuredExtractionRequest<unknown>) => {
                requests.push(request);
                return {
                  data: await extract(request),
                  model: {
                    provider: 'test',
                    model: 'modele-test',
                    promptVersion: 'abcdef0123456789',
                  },
                  usage: null,
                };
              },
              answerFromEvidence: () => Promise.reject(new Error('inutile')),
            },
          },
    logger: { info: log, warn: log, error: log },
  } as unknown as WorkerPorts;

  return { ports, completed, failed, requests };
}

function message(readCount = 1): QueueMessage {
  return { msgId: 1, readCount, payload: { raceDiscoveryId: DISCOVERY } };
}

describe('job source.propose', () => {
  it('se reconnaît à raceDiscoveryId', () => {
    expect(isRaceDiscoveryMessage(message())).toBe(true);
    expect(isRaceDiscoveryMessage({ msgId: 1, readCount: 1, payload: { discoveryId: 'x' } })).toBe(
      false,
    );
  });

  it('range une proposition contrôlée : la valeur sans preuve est écartée', async () => {
    const { ports, completed } = setup({});

    const outcome = await handleRaceDiscoveryMessage(ports, message());

    expect(outcome).toEqual({ kind: 'proposed', races: 1, rejected: 1 });
    expect(completed).toHaveLength(1);
    const proposal = completed[0]?.proposal as RaceProposal;
    expect(proposal.edition.startDate?.value).toBe('2027-06-13');
    expect(proposal.races[0]?.distanceKm?.value).toBe(42);
    expect(proposal.races[0]?.elevationGainM).toBeNull();
    expect(completed[0]).toMatchObject({
      discoveryId: DISCOVERY,
      model: 'modele-test',
      pagesRead: 1,
      promptVersion: 'race-proposal-1.3.0#abcdef012345',
    });
    expect(completed[0]?.inputHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('ne transmet à l’IA que le nom de la course et le texte du site', async () => {
    const { ports, requests } = setup({});

    await handleRaceDiscoveryMessage(ports, message());

    expect(requests).toHaveLength(1);
    expect(requests[0]?.input).toContain('Course demandée : Trail des Gônes');
    expect(requests[0]?.input).toContain('Grand Trail : 42 km');
    expect(requests[0]?.input).not.toContain('<p>');
  });

  it('relève le menu une fois, sur la première page lue', async () => {
    const nav = '<nav><a href="https://trail.example/epreuves">42KM - GRAND TRAIL</a></nav>';
    const { ports, requests } = setup({
      fetch: (url) =>
        url.endsWith('robots.txt')
          ? Promise.reject(new Error('404'))
          : Promise.resolve(html(`${nav}${PAGE}`, url)),
    });

    await handleRaceDiscoveryMessage(ports, message());

    const input = String(requests[0]?.input);
    expect(input).toContain('Menu du site :\n42KM - GRAND TRAIL');
    expect(input.split('Menu du site :')).toHaveLength(2);
    expect(input.split('<<<PAGE').length).toBeGreaterThan(2);
  });

  it('ne refait pas une découverte terminée', async () => {
    const { ports, requests } = setup({ begin: null });

    expect(await handleRaceDiscoveryMessage(ports, message())).toEqual({ kind: 'already_done' });
    expect(requests).toEqual([]);
  });

  it('sans IA configurée, échoue sans rien proposer', async () => {
    const { ports, failed, completed } = setup({ ai: 'none' });

    expect(await handleRaceDiscoveryMessage(ports, message())).toEqual({
      kind: 'abandoned',
      code: 'AI_NOT_CONFIGURED',
    });
    expect(failed).toEqual(['AI_NOT_CONFIGURED']);
    expect(completed).toEqual([]);
  });

  it('une réponse refusée par l’adaptateur est un échec visible', async () => {
    const { ports, failed } = setup({
      ai: () => Promise.reject(permanent('AI_INVALID_RESPONSE', 'hors schéma')),
    });

    expect(await handleRaceDiscoveryMessage(ports, message())).toEqual({
      kind: 'abandoned',
      code: 'AI_INVALID_RESPONSE',
    });
    expect(failed).toEqual(['AI_INVALID_RESPONSE']);
  });

  it('une panne passagère du site se reprend', async () => {
    const { ports, failed } = setup({
      fetch: () => Promise.reject(new Error('réseau')),
    });

    expect(await handleRaceDiscoveryMessage(ports, message(1))).toMatchObject({ kind: 'retry' });
    expect(failed).toEqual([]);
  });
});
