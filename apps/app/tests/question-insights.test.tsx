import type { QuestionInsightsView } from '@pluka/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { QuestionInsights } from '@/components/question-insights';

/** Ce que vos participants cherchent — 00 §34, AC-B2B-Q-03/04. Données SIMULÉES. */

const VIEW: QuestionInsightsView = {
  windowDays: 7,
  minimumGroup: 10,
  generatedAt: '2026-12-07T10:00:00Z',
  themes: [
    { theme: 'equipment', participantCount: 22 },
    { theme: 'transport', participantCount: 11 },
  ],
  documented: [
    {
      factId: 'f1',
      theme: 'equipment',
      participantCount: 22,
      value: 'Veste imperméable',
      official: true,
    },
  ],
  missing: [{ theme: 'transport', participantCount: 11, answerPublishedAt: null }],
};

const ANSWER = {
  organizationId: '00000000-0000-4000-8000-000000000001',
  selection: 'evenement=e&edition=2027',
  raceId: '00000000-0000-4000-8000-000000000013',
  equipmentHref: '/org/o/course/epreuves?volet=materiel',
};

function render(view: QuestionInsightsView, answer: typeof ANSWER | null = null): string {
  return renderToStaticMarkup(
    <QuestionInsights
      raceName={null}
      insights={view}
      informationHref="/org/o/course/informations"
      sourcesHref="/org/o/course/sources"
      answer={answer}
    />,
  );
}

describe('QuestionInsights', () => {
  it('thèmes, information manquante, information beaucoup demandée', () => {
    const html = render(VIEW);
    expect(html).toContain('Matériel');
    expect(html).toContain('22 participants');
    expect(html).toContain('Information manquante');
    expect(html).toContain('11 participants n’ont pas trouvé de réponse publiée');
    expect(html).toContain('Matériel · Veste imperméable');
    // §34.3 : un constat, jamais un reproche.
    expect(html).toContain('Cette information continue de générer beaucoup de questions.');
    expect(html).toContain('href="/org/o/course/sources"');
  });

  it('pas assez de questions : le seuil est dit', () => {
    const html = render({ ...VIEW, themes: [], documented: [], missing: [] });
    expect(html).toContain('à partir de 10 participants');
  });

  it('AC-B2B-Q-05 — un éditeur peut publier une réponse officielle depuis une information manquante', () => {
    const html = render(VIEW, ANSWER);
    expect(html).toContain('Publier une réponse officielle');
    expect(html).toContain('name="theme" value="transport"');
    expect(html).toContain('name="raceId" value="00000000-0000-4000-8000-000000000013"');
  });

  it('en lecture seule, pas de formulaire', () => {
    expect(render(VIEW)).not.toContain('Publier une réponse officielle');
  });

  it('une réponse publiée depuis : la ligne le dit, sans formulaire', () => {
    const html = render(
      {
        ...VIEW,
        missing: [
          { theme: 'transport', participantCount: 11, answerPublishedAt: '2026-12-06T09:00:00Z' },
        ],
      },
      ANSWER,
    );
    expect(html).toContain('publiée depuis le 6 décembre');
    expect(html).not.toContain('Publier une réponse officielle');
  });

  it('matériel : renvoie vers son formulaire', () => {
    const html = render(
      { ...VIEW, missing: [{ theme: 'equipment', participantCount: 11, answerPublishedAt: null }] },
      ANSWER,
    );
    expect(html).toContain('Ajouter au matériel');
    expect(html).not.toContain('Publier une réponse officielle');
  });
});
