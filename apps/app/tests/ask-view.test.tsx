import type { AskMessageView } from '@pluka/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { AskThread } from '@/components/ask-view';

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
    },
  ],
};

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
});
