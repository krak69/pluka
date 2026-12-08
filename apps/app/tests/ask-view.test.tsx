import type { AskMessageView } from '@pluka/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AskThread, distinctCitations } from '@/components/ask-view';

/** Demander à PLUKA — 00 §22.3, AC-ASK-03 : la réponse dit d'où elle vient. Données SIMULÉES. */

const QUESTION: AskMessageView = {
  id: 'q1',
  role: 'user',
  content: 'Les bâtons sont-ils autorisés ?',
  answerStatus: 'answered',
  replyToMessageId: null,
  createdAt: '2026-12-07T08:00:00Z',
  citations: [],
};

const ANSWER: AskMessageView = {
  id: 'a1',
  role: 'assistant',
  content: 'Oui, sur tout le parcours.',
  answerStatus: null,
  replyToMessageId: 'q1',
  createdAt: '2026-12-07T08:00:05Z',
  citations: [
    {
      sourceType: 'pdf',
      title: 'Règlement 2027',
      url: 'https://exemple.test/reglement.pdf',
      date: '2026-11-02',
      pageStart: 4,
      pageEnd: 5,
      sectionLabel: 'Article 9',
      excerpt: null,
      trustLevel: 'official',
      personalSource: null,
      planVersion: null,
      planGeneratedAt: null,
      forecastFetchedAt: null,
    },
  ],
};

const PERSONAL = {
  sourceType: null,
  title: null,
  url: null,
  date: null,
  pageStart: null,
  pageEnd: null,
  sectionLabel: null,
  excerpt: null,
  trustLevel: null,
  planVersion: 4,
  planGeneratedAt: '2026-12-01T08:00:00Z',
  forecastFetchedAt: null,
} as const;

describe('AskThread', () => {
  it('la réponse cite sa source : document, pages, article, date, et « Officielle »', () => {
    const html = renderToStaticMarkup(<AskThread messages={[QUESTION, ANSWER]} />);
    expect(html).toContain('Règlement 2027');
    expect(html).toContain('Document PDF · pages 4 à 5 · Article 9 · 2 novembre 2026');
    expect(html).toContain('Officielle');
    expect(html).toContain('rel="noopener noreferrer"');
  });

  it('une question en attente le dit', () => {
    const html = renderToStaticMarkup(
      <AskThread messages={[{ ...QUESTION, answerStatus: 'pending' }]} />,
    );
    expect(html).toContain('role="status"');
    expect(html).toContain('PLUKA cherche');
  });

  it('une réponse sans source n’affiche pas de bloc Sources', () => {
    const html = renderToStaticMarkup(
      <AskThread
        messages={[QUESTION, { ...ANSWER, content: 'Je n’ai pas trouvé…', citations: [] }]}
      />,
    );
    expect(html).not.toContain('Sources');
  });

  it('deux faits du même document ne s’affichent qu’une fois', () => {
    const [citation] = ANSWER.citations;
    if (citation === undefined) throw new Error('fixture');
    const html = renderToStaticMarkup(
      <AskThread
        messages={[
          QUESTION,
          {
            ...ANSWER,
            citations: [citation, citation, { ...citation, pageStart: 6, pageEnd: 6 }],
          },
        ]}
      />,
    );
    expect(html.match(/class="ak-citation"/g)).toHaveLength(2);
    expect(distinctCitations([citation, citation])).toHaveLength(1);
  });

  it('0144 — une citation personnelle dit la version du Plan et mène au Plan, sans badge', () => {
    const html = renderToStaticMarkup(
      <AskThread
        participantRaceId="pr-1"
        messages={[
          QUESTION,
          {
            ...ANSWER,
            citations: [
              { ...PERSONAL, personalSource: 'plan' },
              {
                ...PERSONAL,
                personalSource: 'conditions',
                forecastFetchedAt: '2027-06-10T06:00:00Z',
              },
            ],
          },
        ]}
      />,
    );
    expect(html).toContain('Ton Plan');
    expect(html).toContain('Plan version 4 du 1 décembre 2026');
    expect(html).toContain('href="/courses/pr-1/plan"');
    expect(html).toContain('prévision du 10 juin 2027');
    expect(html).toContain('href="/courses/pr-1/plan/conditions"');
    expect(html).not.toContain('Officielle');
  });
});
