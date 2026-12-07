import { DbError, type QuestionInsightsRepository } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import { getQuestionInsights, publishRaceAnswer, questionInsightsOf } from '../src/index.js';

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
    expect(view.missing).toEqual([
      { theme: 'transport', participantCount: 10, answerPublishedAt: null },
    ]);
  });

  it('un payload vide donne une vue vide', () => {
    expect(questionInsightsOf(null)).toMatchObject({ themes: [], documented: [], missing: [] });
  });
});

describe('getQuestionInsights', () => {
  it('une course d’une autre organisation : refus', async () => {
    const repository: QuestionInsightsRepository = {
      publishAnswer: () => Promise.reject(new Error('inutilisé')),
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

describe('publishRaceAnswer', () => {
  function fake(answer: () => Promise<string>) {
    const calls: unknown[] = [];
    const repository: QuestionInsightsRepository = {
      forRace: () => Promise.resolve({}),
      publishAnswer: (input) => {
        calls.push(input);
        return answer();
      },
    };
    return { context: { repositories: { questionInsights: repository } }, calls };
  }

  it('AC-B2B-Q-05 — publie la réponse rognée, dans la catégorie du thème', async () => {
    const { context, calls } = fake(() => Promise.resolve('f1'));
    expect(
      await publishRaceAnswer(context, {
        raceId: RACE,
        theme: 'transport',
        text: '  Navette à 5 h.  ',
      }),
    ).toEqual({ factId: 'f1' });
    expect(calls).toEqual([{ raceId: RACE, category: 'transport', text: 'Navette à 5 h.' }]);
  });

  it('le matériel garde son formulaire ; une réponse vide est refusée', async () => {
    const { context, calls } = fake(() => Promise.resolve('f1'));
    await expect(
      publishRaceAnswer(context, { raceId: RACE, theme: 'equipment', text: 'Veste.' }),
    ).rejects.toMatchObject({ code: 'validation' });
    await expect(
      publishRaceAnswer(context, { raceId: RACE, theme: 'transport', text: '  ' }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(calls).toHaveLength(0);
  });

  it('un rôle en lecture seule : refus', async () => {
    const { context } = fake(() =>
      Promise.reject(
        new DbError({ code: 'permission_denied', operation: 'publish_race_answer', message: 'x' }),
      ),
    );
    await expect(
      publishRaceAnswer(context, { raceId: RACE, theme: 'transport', text: 'Navette à 5 h.' }),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});
