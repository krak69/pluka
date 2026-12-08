import { DbError, type AskRepository } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import { DomainError, askConversationOf, askPluka, getAskConversation } from '../src/index.js';

/** Demander à PLUKA — migration 0138 ; AC-ASK-01 à 03. Données SIMULÉES. */

const PARTICIPATION = '00000000-0000-4000-8000-000000000031';
const CONVERSATION = '00000000-0000-4000-8000-000000000121';
const ACTOR = { userId: '00000000-0000-4000-8000-000000000011' };

function repository(
  overrides: Partial<AskRepository> = {},
): AskRepository & { asked: unknown[][] } {
  const asked: unknown[][] = [];
  return {
    asked,
    ask: (...args) => {
      asked.push(args);
      return Promise.resolve({ conversationId: CONVERSATION, messageId: 'm1' });
    },
    conversation: () => Promise.resolve(null),
    ...overrides,
  };
}

const context = (ask: AskRepository) => ({ repositories: { ask }, actor: ACTOR });

describe('askPluka', () => {
  it('nettoie la question et la transmet', async () => {
    const ask = repository();
    await askPluka(context(ask), {
      participantRaceId: PARTICIPATION,
      conversationId: null,
      question: '  Les bâtons ?  ',
    });
    expect(ask.asked[0]).toEqual([PARTICIPATION, null, 'Les bâtons ?']);
  });

  it('refuse une question vide ou trop longue sans appeler la base', async () => {
    const ask = repository();
    for (const question of [' ', 'x'.repeat(501)]) {
      await expect(
        askPluka(context(ask), {
          participantRaceId: PARTICIPATION,
          conversationId: null,
          question,
        }),
      ).rejects.toMatchObject({ code: 'validation' });
    }
    expect(ask.asked).toHaveLength(0);
  });

  it('0146 — la limite du jour atteinte dit quand reposer une question', async () => {
    const limited = repository({
      ask: () =>
        Promise.reject(
          new DbError({
            code: 'invalid_state',
            operation: 'ask_pluka',
            message: 'ASK_DAILY_LIMIT retry_at=2026-12-09T08:20:00Z',
          }),
        ),
    });
    await expect(
      askPluka(context(limited), {
        participantRaceId: PARTICIPATION,
        conversationId: null,
        question: 'Encore une ?',
      }),
    ).rejects.toMatchObject({
      code: 'invalid_state',
      details: { reason: 'daily_limit', retryAt: '2026-12-09T08:20:00Z' },
    });
  });

  it('une question en attente : état invalide ; la participation d’un autre : introuvable', async () => {
    const pending = repository({
      ask: () =>
        Promise.reject(
          new DbError({ code: 'invalid_state', operation: 'ask_pluka', message: 'x' }),
        ),
    });
    await expect(
      askPluka(context(pending), {
        participantRaceId: PARTICIPATION,
        conversationId: CONVERSATION,
        question: 'Et la veste ?',
      }),
    ).rejects.toMatchObject({ code: 'invalid_state' });

    const foreign = repository({
      ask: () =>
        Promise.reject(
          new DbError({ code: 'permission_denied', operation: 'ask_pluka', message: 'x' }),
        ),
    });
    const error = await askPluka(context(foreign), {
      participantRaceId: PARTICIPATION,
      conversationId: null,
      question: 'Et la veste ?',
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('not_found');
  });
});

describe('lecture', () => {
  const PAYLOAD = {
    id: CONVERSATION,
    title: 'Les bâtons ?',
    messages: [
      {
        id: 'q1',
        role: 'user',
        content: 'Les bâtons ?',
        answerStatus: 'answered',
        createdAt: 't1',
        citations: [],
      },
      {
        id: 'a1',
        role: 'assistant',
        content: 'Oui.',
        answerStatus: null,
        replyToMessageId: 'q1',
        createdAt: 't2',
        citations: [
          {
            sourceType: 'pdf',
            title: 'Règlement',
            declaredPublishedAt: null,
            retrievedAt: '2026-11-02T10:00:00Z',
            pageStart: 4,
            pageEnd: 4,
            sectionLabel: 'Article 9',
            excerpt: null,
            trustLevel: 'official',
          },
          {
            sourceType: null,
            title: null,
            personalSource: 'plan',
            planVersion: 3,
            planGeneratedAt: '2026-12-01T08:00:00Z',
            forecastFetchedAt: null,
          },
          { personalSource: 'inconnu' },
        ],
      },
      {
        id: 'q2',
        role: 'user',
        content: 'Et la veste ?',
        answerStatus: 'pending',
        createdAt: 't3',
        citations: [],
      },
      { id: 'x', role: 'system', content: 'interne', createdAt: 't0', citations: [] },
    ],
    conversations: [{ id: CONVERSATION, title: 'Les bâtons ?', updatedAt: 't3' }],
  };

  it('ramène le payload à une vue typée ; la date de capture remplace une date déclarée absente', () => {
    const view = askConversationOf(PAYLOAD);
    expect(view?.messages.map((message) => message.id)).toEqual(['q1', 'a1', 'q2']);
    expect(view?.messages[1]?.citations[0]).toMatchObject({
      title: 'Règlement',
      date: '2026-11-02',
      pageStart: 4,
      trustLevel: 'official',
      personalSource: null,
    });
    // 0144 : une citation personnelle garde sa nature et la version du Plan.
    expect(view?.messages[1]?.citations[1]).toMatchObject({
      personalSource: 'plan',
      planVersion: 3,
      trustLevel: null,
    });
    expect(view?.messages[1]?.citations[2]?.personalSource).toBeNull();
    expect(view?.pending).toBe(true);
  });

  it('aucune conversation : nul', async () => {
    expect(
      await getAskConversation(context(repository()), {
        participantRaceId: PARTICIPATION,
        conversationId: null,
      }),
    ).toBeNull();
    expect(askConversationOf(null)).toBeNull();
  });
});
