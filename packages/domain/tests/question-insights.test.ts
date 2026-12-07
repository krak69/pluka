import { DbError, type QuestionInsightsRepository } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import { getQuestionInsights, questionInsightsOf } from '../src/index.js';

/** Questions participants agrégées — migration 0139 ; AC-B2B-Q-01 à 04. Données SIMULÉES. */

const RACE = '00000000-0000-4000-8000-000000000013';

describe('questionInsightsOf', () => {
  it('garde les lignes d’au moins 10 participants, et rien d’autre', () => {
    const view = questionInsightsOf({
      windowDays: 7,
      minimumGroup: 10,
      generatedAt: '2026-12-07T10:00:00Z',
      themes: [
        { theme: 'equipment', participantCount: 11 },
        { theme: 'aid', participantCount: 9 },
        { theme: 'inventé', participantCount: 40 },
      ],
      documented: [
        { factId: 'f1', theme: 'equipment', participantCount: 11, value: 'Veste', official: true },
      ],
      missing: [{ theme: 'transport', participantCount: 10 }],
    });
    expect(view.themes).toEqual([{ theme: 'equipment', participantCount: 11 }]);
    expect(view.documented[0]).toMatchObject({ factId: 'f1', value: 'Veste', official: true });
    expect(view.missing).toEqual([{ theme: 'transport', participantCount: 10 }]);
  });

  it('un payload vide donne une vue vide', () => {
    expect(questionInsightsOf(null)).toMatchObject({ themes: [], documented: [], missing: [] });
  });
});

describe('getQuestionInsights', () => {
  it('une course d’une autre organisation : refus', async () => {
    const repository: QuestionInsightsRepository = {
      forRace: () =>
        Promise.reject(
          new DbError({
            code: 'permission_denied',
            operation: 'organizer_question_insights',
            message: 'x',
          }),
        ),
    };
    await expect(
      getQuestionInsights({ repositories: { questionInsights: repository } }, { raceId: RACE }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});
