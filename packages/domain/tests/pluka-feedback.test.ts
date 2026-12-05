import { DbError, type PlukaFeedbackInput, type RunnerFeedbackRecord } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  getRunnerFeedbackReport,
  sendPlukaFeedback,
  summarizeRunnerFeedback,
  type PlukaFeedbackContext,
  type RunnerFeedbackContext,
} from '../src/index.js';
import {
  createFakeParticipationRepositories,
  participationBaseState,
  RUNNER_A,
  RUNNER_B,
  seedParticipation,
} from './fixtures/participation-repositories.js';

/**
 * « Et PLUKA ? » et les retours coureurs — 00_PRODUCT_SPEC §23 ; migration
 * 0130 ; décisions du 2026-12-05.
 */

function setup(options: { userId?: string; review?: boolean } = {}) {
  const participation = participationBaseState();
  const race = seedParticipation(participation, { userId: RUNNER_A, status: 'finished' });
  const sent: PlukaFeedbackInput[] = [];
  const context: PlukaFeedbackContext = {
    repositories: {
      participantRaces: createFakeParticipationRepositories(participation).participantRaces,
      postRaceReviews: {
        sendPlukaFeedback: async (input) => {
          if (options.review === false) {
            throw new DbError({ code: 'not_found', operation: 'send', message: 'NOT_FOUND' });
          }
          sent.push(input);
        },
      },
    },
    actor: { userId: options.userId ?? RUNNER_A },
  };
  return { context, race, sent };
}

describe('Et PLUKA ?', () => {
  it('envoie la réponse du coureur, texte nettoyé, sans doublon', async () => {
    const { context, race, sent } = setup();
    await sendPlukaFeedback(context, {
      participantRaceId: race.id,
      help: 'a_little',
      areas: ['mobile', 'plan', 'mobile'],
      text: '  Le Plan sur téléphone est petit.  ',
    });
    expect(sent).toEqual([
      {
        participantRaceId: race.id,
        help: 'a_little',
        areas: ['mobile', 'plan'],
        text: 'Le Plan sur téléphone est petit.',
      },
    ]);
  });

  it('sans aucune réponse, rien n’est envoyé', async () => {
    const { context, race, sent } = setup();
    await expect(
      sendPlukaFeedback(context, { participantRaceId: race.id, help: null, areas: [], text: '  ' }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(sent).toHaveLength(0);
  });

  it('une valeur hors de la liste est refusée', async () => {
    const { context, race } = setup();
    await expect(
      sendPlukaFeedback(context, {
        participantRaceId: race.id,
        help: 'enormement',
        areas: [],
        text: null,
      }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('pas sur la course d’un autre', async () => {
    const { context, race, sent } = setup({ userId: RUNNER_B });
    await expect(
      sendPlukaFeedback(context, {
        participantRaceId: race.id,
        help: 'a_lot',
        areas: [],
        text: null,
      }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(sent).toHaveLength(0);
  });

  it('sans bilan : d’abord le bilan', async () => {
    const { context, race } = setup({ review: false });
    await expect(
      sendPlukaFeedback(context, {
        participantRaceId: race.id,
        help: 'a_lot',
        areas: [],
        text: null,
      }),
    ).rejects.toMatchObject({ code: 'invalid_state' });
  });
});

const ROW: RunnerFeedbackRecord = {
  eventName: 'Les 9 clochers',
  raceName: 'Les 5 clochers',
  editionYear: 2026,
  raceDay: '2026-10-10',
  helpedMost: [],
  plukaHelp: null,
  improveAreas: [],
  text: null,
  sentOn: null,
};

describe('Retours coureurs, pour l’équipe PLUKA', () => {
  it('compte les réponses, du plus cité au moins cité', () => {
    const totals = summarizeRunnerFeedback([
      { ...ROW, helpedMost: ['plan', 'nutrition'] },
      {
        ...ROW,
        helpedMost: ['nutrition'],
        plukaHelp: 'a_lot',
        improveAreas: ['mobile'],
        sentOn: '2026-10-11',
      },
      { ...ROW, plukaHelp: 'not_really', improveAreas: ['mobile', 'plan'], sentOn: '2026-10-12' },
    ]);
    expect(totals).toEqual({
      responses: 3,
      plukaSent: 2,
      help: { a_lot: 1, a_little: 0, not_really: 1 },
      helpedMost: [
        { value: 'nutrition', count: 2 },
        { value: 'plan', count: 1 },
      ],
      improveAreas: [
        { value: 'mobile', count: 2 },
        { value: 'plan', count: 1 },
      ],
    });
  });

  it('par course, et les mots libres du plus récent au plus ancien, sans identité', async () => {
    const rows: RunnerFeedbackRecord[] = [
      { ...ROW, text: 'Merci', sentOn: '2026-10-11', plukaHelp: 'a_lot' },
      { ...ROW, raceName: 'Les 2 clochers', text: 'Plus de cartes', sentOn: '2026-10-13' },
      { ...ROW, raceName: 'Trail d’été', raceDay: '2026-06-01', helpedMost: ['plan'] },
    ];
    const context: RunnerFeedbackContext = {
      repositories: { runnerFeedback: { list: async () => rows } },
    };
    const report = await getRunnerFeedbackReport(context);
    expect(report.overall.responses).toBe(3);
    expect(report.races.map((race) => race.raceName)).toEqual([
      'Les 5 clochers',
      'Les 2 clochers',
      'Trail d’été',
    ]);
    expect(report.comments.map((comment) => comment.text)).toEqual(['Plus de cartes', 'Merci']);
  });

  it('refusé à qui n’est pas de l’équipe PLUKA', async () => {
    const context: RunnerFeedbackContext = {
      repositories: {
        runnerFeedback: {
          list: async () => {
            throw new DbError({ code: 'permission_denied', operation: 'x', message: 'x' });
          },
        },
      },
    };
    await expect(getRunnerFeedbackReport(context)).rejects.toMatchObject({ code: 'forbidden' });
  });
});
