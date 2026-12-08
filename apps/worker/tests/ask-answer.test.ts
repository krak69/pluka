import type { AIGroundedAnswerRequest, AIGroundedAnswerResult, AIProvider } from '@pluka/contracts';
import { ASK_NOT_FOUND_TEXT, type AskContext } from '@pluka/sources';
import { describe, expect, it } from 'vitest';

import {
  ASK_UNAVAILABLE_TEXT,
  handleAskMessage,
  isAskMessage,
  personalContextOf,
} from '../src/jobs/ask-answer.js';
import { permanent, transient } from '../src/errors.js';
import type {
  AskAccess,
  AskPersonalRecord,
  AskStore,
  QueueMessage,
  WorkerPorts,
} from '../src/ports.js';

/**
 * Job `ask.answer` — Demander à PLUKA, migration 0138 ; AC-ASK-01 à 03.
 * Fournisseur IA simulé ; données SIMULÉES.
 */

const MESSAGE_ID = '00000000-0000-4000-8000-0000000000a1';

const CONTEXT: AskContext & { answerStatus: string } = {
  answerStatus: 'pending',
  question: 'Les bâtons sont-ils autorisés ?',
  race: {
    name: 'Trail test',
    distanceKm: 42,
    startDatetime: '2027-06-12T05:00:00Z',
    timezone: 'Europe/Paris',
  },
  facts: [
    {
      factVersionId: 'v1',
      category: 'rules',
      factKey: 'rules/poles',
      value: 'Autorisés',
      trustLevel: 'official',
    },
  ],
  chunks: [],
};

function message(readCount = 1): QueueMessage {
  return {
    msgId: 1,
    readCount,
    payload: { messageId: MESSAGE_ID, idempotencyKey: `ask.answer:${MESSAGE_ID}` },
  };
}

type Recorded = Parameters<AskStore['record']>[1];

function setup(options: {
  context?: (AskContext & { answerStatus: string }) | null;
  answer?: (request: AIGroundedAnswerRequest) => Promise<AIGroundedAnswerResult>;
  noAI?: boolean;
  personal?: AskPersonalRecord | null;
  access?: AskAccess;
  now?: string;
}) {
  const recorded: Recorded[] = [];
  const requests: AIGroundedAnswerRequest[] = [];
  const logs: unknown[] = [];
  const log = (...args: unknown[]) => void logs.push(args);
  const provider: AIProvider = {
    name: 'fake',
    extractStructured: () => Promise.reject(new Error('non utilisé')),
    answerFromEvidence: (request) => {
      requests.push(request);
      return (
        options.answer?.(request) ??
        Promise.resolve({
          answer: {
            status: 'answered',
            text: 'Oui, ils sont autorisés.',
            citedEvidenceIds: ['fact:v1'],
            theme: 'rules',
          },
          model: { provider: 'fake', model: 'modele-test', promptVersion: 'x' },
          usage: { inputTokens: 300, outputTokens: 20 },
        })
      );
    },
  };
  const ports = {
    ai: options.noAI === true ? null : { provider, model: 'modele-test' },
    ask: {
      context: () => Promise.resolve(options.context === undefined ? CONTEXT : options.context),
      personalContext: () => Promise.resolve(options.personal ?? null),
      access: () => Promise.resolve(options.access ?? { personal: false, conditions: false }),
      conditionsEnabled: true,
      now: () => new Date(options.now ?? '2027-06-01T08:00:00Z'),
      record: (_id: string, answer: Recorded) => {
        recorded.push(answer);
        return Promise.resolve();
      },
    },
    logger: { info: log, warn: log, error: log },
  } as unknown as WorkerPorts;
  return { ports, recorded, requests, logs };
}

describe('ask.answer', () => {
  it('reconnaît son message', () => {
    expect(isAskMessage(message())).toBe(true);
    expect(isAskMessage({ msgId: 1, readCount: 1, payload: { messageId: 'x' } })).toBe(false);
  });

  it('AC-ASK-01 — répond depuis les preuves et garde les citations, le modèle et la consommation', async () => {
    const { ports, recorded, requests } = setup({});
    expect(await handleAskMessage(ports, message())).toEqual({
      kind: 'recorded',
      status: 'answered',
    });
    expect(requests[0]?.evidence.map((item) => item.evidenceId)).toEqual(['fact:v1']);
    expect(recorded[0]).toMatchObject({
      status: 'answered',
      citations: [{ factVersionId: 'v1' }],
      model: 'modele-test',
      inputTokens: 300,
      outputTokens: 20,
      theme: 'rules',
    });
  });

  it('AC-ASK-02 — sans preuve et sans fournisseur : « non trouvée », sans thème', async () => {
    const { ports, recorded, requests } = setup({
      context: { ...CONTEXT, facts: [], chunks: [] },
      noAI: true,
    });
    expect(await handleAskMessage(ports, message())).toEqual({
      kind: 'recorded',
      status: 'not_found',
    });
    expect(requests).toHaveLength(0);
    expect(recorded[0]).toMatchObject({
      status: 'not_found',
      text: ASK_NOT_FOUND_TEXT,
      citations: [],
      theme: null,
    });
  });

  it('0139 — sans preuve, le modèle classe la question mais ne peut rien affirmer', async () => {
    const { ports, recorded, requests } = setup({
      context: { ...CONTEXT, facts: [], chunks: [] },
      answer: () =>
        Promise.resolve({
          answer: {
            status: 'answered',
            text: 'Oui, sûrement.',
            citedEvidenceIds: ['fact:v1'],
            theme: 'transport',
          },
          model: { provider: 'fake', model: 'm', promptVersion: 'x' },
          usage: null,
        }),
    });
    await handleAskMessage(ports, message());
    expect(requests[0]?.themes).toContain('transport');
    expect(recorded[0]).toMatchObject({
      status: 'not_found',
      text: ASK_NOT_FOUND_TEXT,
      theme: 'transport',
    });
  });

  it('une réponse qui cite une preuve inconnue devient « non trouvée »', async () => {
    const { ports, recorded } = setup({
      answer: () =>
        Promise.resolve({
          answer: { status: 'answered', text: 'Oui.', citedEvidenceIds: ['fact:autre'] },
          model: { provider: 'fake', model: 'm', promptVersion: 'x' },
          usage: null,
        }),
    });
    await handleAskMessage(ports, message());
    expect(recorded[0]?.status).toBe('not_found');
  });

  it('sans fournisseur configuré : indisponible, rien d’inventé', async () => {
    const { ports, recorded } = setup({ noAI: true });
    expect(await handleAskMessage(ports, message())).toEqual({
      kind: 'recorded',
      status: 'unavailable',
    });
    expect(recorded[0]).toMatchObject({
      status: 'unavailable',
      text: ASK_UNAVAILABLE_TEXT,
      citations: [],
    });
  });

  it('panne passagère : nouvel essai, puis indisponible au troisième', async () => {
    const failing = () => Promise.reject(transient('AI_UNREACHABLE', 'injoignable'));
    const first = setup({ answer: failing });
    expect(await handleAskMessage(first.ports, message(1))).toEqual({
      kind: 'retry',
      code: 'AI_UNREACHABLE',
    });
    expect(first.recorded).toHaveLength(0);

    const last = setup({ answer: failing });
    expect(await handleAskMessage(last.ports, message(3))).toEqual({
      kind: 'recorded',
      status: 'unavailable',
    });
  });

  it('refus définitif du fournisseur : indisponible tout de suite', async () => {
    const { ports, recorded } = setup({
      answer: () => Promise.reject(permanent('AI_RESPONSE_INVALID', 'hors schéma')),
    });
    await handleAskMessage(ports, message(1));
    expect(recorded[0]?.status).toBe('unavailable');
  });

  it('question déjà répondue ou supprimée : rien n’est réécrit', async () => {
    const answered = setup({ context: { ...CONTEXT, answerStatus: 'answered' } });
    expect((await handleAskMessage(answered.ports, message())).kind).toBe('skipped');
    const gone = setup({ context: null });
    expect((await handleAskMessage(gone.ports, message())).kind).toBe('skipped');
    expect([...answered.recorded, ...gone.recorded]).toHaveLength(0);
  });

  it('les journaux ne portent ni la question ni la réponse', async () => {
    const { ports, logs } = setup({});
    await handleAskMessage(ports, message());
    const dump = JSON.stringify(logs);
    expect(dump).not.toContain('bâtons');
    expect(dump).not.toContain('autorisés');
  });
});

// --- Contexte personnel premium — 0144, AC-ASK-04, AC-ASK-05 -------------------

const RECORD: AskPersonalRecord = {
  userId: 'u-1',
  participantRaceId: 'pr-1',
  startDatetime: '2027-06-12T05:00:00Z',
  timezone: 'Europe/Paris',
  plan: {
    racePlanId: 'plan-1',
    version: 2,
    targetDurationSeconds: 9000,
    plannedFinishAt: '2027-06-12T07:30:00Z',
    waypoints: [
      {
        name: 'Col',
        type: 'aid_station',
        distanceKm: 21,
        elevationGainM: 1200,
        plannedArrivalAt: '2027-06-12T06:30:00Z',
        elapsedSeconds: 5400,
        stopSeconds: 0,
        cutoffAt: null,
        cutoffBasis: null,
        marginSeconds: null,
        marginStatus: null,
      },
    ],
  },
  nutrition: [],
  bags: [],
  assistance: [],
  conditions: {
    weatherRunId: 'run-1',
    fetchedAt: '2027-06-10T06:00:00Z',
    points: [],
  },
};

const PREMIUM: AskAccess = { personal: true, conditions: true };

describe('ask.answer — contexte personnel', () => {
  it('AC-ASK-05 — un coureur Free ne fait lire que la course', async () => {
    const { ports, requests } = setup({ personal: RECORD });
    await handleAskMessage(ports, message());

    expect(requests[0]?.evidence.map((item) => item.evidenceId)).toEqual(['fact:v1']);
    expect(requests[0]?.instructions).not.toContain('données de ce coureur');
  });

  it('un coureur premium fait lire son Plan, et la citation personnelle est gardée', async () => {
    const { ports, requests, recorded } = setup({
      personal: RECORD,
      access: PREMIUM,
      now: '2027-05-01T08:00:00Z',
      answer: () =>
        Promise.resolve({
          answer: {
            status: 'answered' as const,
            text: 'Tu passes au col vers 8 h 30.',
            citedEvidenceIds: ['plan:plan-1'],
            theme: 'cutoff',
          },
          model: { provider: 'fake', model: 'modele-test', promptVersion: 'x' },
          usage: null,
        }),
    });
    await handleAskMessage(ports, message());

    expect(requests[0]?.evidence.map((item) => item.evidenceId)).toEqual([
      'fact:v1',
      'plan:plan-1',
      'conditions:plan-1:none',
    ]);
    expect(recorded[0]?.citations).toEqual([{ personal: 'plan', racePlanId: 'plan-1' }]);
  });

  it('AC-ASK-04 — avant J-14, aucune prévision même si un run existe : seulement l’ouverture', () => {
    const personal = personalContextOf(RECORD, PREMIUM, {
      conditionsEnabled: true,
      now: new Date('2027-05-01T08:00:00Z'),
    });

    expect(personal?.conditions).toEqual({ status: 'not_yet', opensOn: '2027-05-29' });
  });

  it('entre J-14 et le départ, la prévision active est lue', () => {
    const personal = personalContextOf(RECORD, PREMIUM, {
      conditionsEnabled: true,
      now: new Date('2027-06-05T08:00:00Z'),
    });

    expect(personal?.conditions).toMatchObject({ status: 'available', weatherRunId: 'run-1' });
  });

  it('sans droit aux Conditions, ou flag éteint, rien n’est dit de la météo', () => {
    const now = new Date('2027-06-05T08:00:00Z');

    expect(
      personalContextOf(
        RECORD,
        { personal: true, conditions: false },
        { conditionsEnabled: true, now },
      )?.conditions,
    ).toBeUndefined();
    expect(
      personalContextOf(RECORD, PREMIUM, { conditionsEnabled: false, now })?.conditions,
    ).toBeUndefined();
  });

  it('sans Plan actif, pas de contexte personnel', () => {
    expect(
      personalContextOf({ ...RECORD, plan: null }, PREMIUM, {
        conditionsEnabled: true,
        now: new Date('2027-06-05T08:00:00Z'),
      }),
    ).toBeUndefined();
  });
});
