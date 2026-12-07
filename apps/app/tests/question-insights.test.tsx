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
  missing: [{ theme: 'transport', participantCount: 11 }],
};

function render(view: QuestionInsightsView): string {
  return renderToStaticMarkup(
    <QuestionInsights
      raceName={null}
      insights={view}
      informationHref="/org/o/course/informations"
      sourcesHref="/org/o/course/sources"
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
});
