import type {
  NutritionSettingsRecord,
  PostRaceReviewRecord,
  SavePostRaceReviewInput,
} from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  DomainError,
  EntitlementError,
  getPostRaceReview,
  savePostRaceReview,
  type PostRaceContext,
} from '../src/index.js';
import {
  createFakeEntitlementRepositories,
  entitlementBaseState,
  grantEntitlement,
} from './fixtures/entitlement-repositories.js';
import {
  createFakeParticipationRepositories,
  participationBaseState,
  RUNNER_A,
  RUNNER_B,
  seedParticipation,
} from './fixtures/participation-repositories.js';

/**
 * Le bilan après-course — 00_PRODUCT_SPEC §23 ; 04_ENTITLEMENTS §47, §54 ;
 * AC-POST-01, AC-POST-02, AC-POST-04 ; décisions du 2026-12-04. La course
 * part le samedi 20 juin 2026 à 6 h, heure de Paris (4 h UTC).
 */

const AFTER = new Date('2026-06-20T18:00:00.000Z');

const ADVANCED = {
  overallFeeling: 'good',
  planAccuracy: 'optimistic',
  nutritionFeedback: 'adjust',
  assistanceFeedback: null,
  equipmentFeedback: '  Bâtons indispensables  ',
  repeatSameText: '',
  changeText: 'Partir moins vite',
  privateNote: 'Genou gauche à surveiller',
} as const;

function setup(
  options: {
    now?: Date;
    userId?: string;
    rights?: 'race_pass' | 'none';
    status?: 'active' | 'archived' | 'finished';
    review?: Partial<PostRaceReviewRecord> | null;
    strategy?: boolean;
    assistance?: boolean;
  } = {},
) {
  const participation = participationBaseState();
  const race = seedParticipation(participation, {
    userId: RUNNER_A,
    status: options.status ?? 'active',
  });
  participation.settings.push({
    participantRaceId: race.id,
    targetDurationSeconds: 5 * 3600,
    assistanceStatus: options.assistance === true ? 'enabled' : 'to_define',
    nutritionEnabled: true,
    nutritionWaypointsVisible: true,
    repereVisible: false,
    notificationsEnabled: true,
  });
  const state = entitlementBaseState(participation);
  if ((options.rights ?? 'race_pass') === 'race_pass') {
    grantEntitlement(state, { kind: 'race_pass', userId: RUNNER_A, participantRaceId: race.id });
  }

  const saves: SavePostRaceReviewInput[] = [];
  const review: PostRaceReviewRecord | null =
    options.review === undefined || options.review === null
      ? null
      : {
          id: 'review-1',
          participantRaceId: race.id,
          resultStatus: 'finisher',
          actualDurationSeconds: 5 * 3600 + 720,
          overallFeeling: null,
          planAccuracy: null,
          nutritionFeedback: null,
          assistanceFeedback: null,
          equipmentFeedback: null,
          repeatSameText: null,
          changeText: null,
          privateNote: null,
          helpedMost: [],
          plukaFeedback: null,
          updatedAt: '2026-06-20T19:00:00.000Z',
          ...options.review,
        };

  const repositories = createFakeParticipationRepositories(participation);
  const context = {
    repositories: {
      ...createFakeEntitlementRepositories(state),
      participantRaces: repositories.participantRaces,
      participantRaceSettings: repositories.participantRaceSettings,
      races: repositories.races,
      nutrition: {
        findLatest: async () =>
          options.strategy === true ? ({ enabled: true } as NutritionSettingsRecord) : null,
      },
      postRaceReviews: {
        findByParticipantRace: async () => review,
        save: async (input: SavePostRaceReviewInput) => {
          saves.push(input);
          return 'review-1';
        },
      },
    },
    actor: { userId: options.userId ?? RUNNER_A },
    now: () => options.now ?? AFTER,
  } as unknown as PostRaceContext;

  return { context, saves, participantRaceId: race.id };
}

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error('attendu : un refus');
    },
    (error: unknown) => error,
  );
}

describe('Bilan après-course — quand il s’ouvre', () => {
  it('le jour du départ dans le fuseau de la course, pas la veille au soir', async () => {
    // 23 h 00 à Paris le 19 juin : la course n'est pas encore là.
    const eve = setup({ now: new Date('2026-06-19T21:00:00.000Z') });
    expect(
      await getPostRaceReview(eve.context, { participantRaceId: eve.participantRaceId }),
    ).toMatchObject({ status: 'too_early', startDay: '2026-06-20' });

    // 0 h 30 à Paris le 20 juin, encore le 19 en UTC : le bilan s'ouvre.
    const night = setup({ now: new Date('2026-06-19T22:30:00.000Z') });
    expect(
      await getPostRaceReview(night.context, { participantRaceId: night.participantRaceId }),
    ).toMatchObject({ status: 'open' });
  });

  it('avant le départ, rien ne s’enregistre', async () => {
    const { context, saves, participantRaceId } = setup({
      now: new Date('2026-06-19T21:00:00.000Z'),
    });
    const error = await rejection(
      savePostRaceReview(context, {
        participantRaceId,
        resultStatus: 'finisher',
        actualDurationSeconds: 18000,
      }),
    );
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('invalid_state');
    expect(saves).toEqual([]);
  });
});

describe('Bilan après-course — ce qu’il montre', () => {
  it('l’objectif du coureur, son droit, et les questions que sa course appelle', async () => {
    const { context, participantRaceId } = setup({ strategy: true, assistance: false });
    expect(await getPostRaceReview(context, { participantRaceId })).toMatchObject({
      raceName: 'publique',
      targetDurationSeconds: 18000,
      canEditAdvanced: true,
      ask: { nutrition: true, assistance: false },
      review: null,
    });
  });

  it('sans Race Pass ni Pass Saison, le module complet ne s’écrit pas', async () => {
    const { context, participantRaceId } = setup({ rights: 'none', assistance: true });
    expect(await getPostRaceReview(context, { participantRaceId })).toMatchObject({
      canEditAdvanced: false,
      ask: { nutrition: false, assistance: true },
    });
  });

  it('une réponse déjà donnée reste posée, même si la course n’a plus de Nutrition', async () => {
    const { context, participantRaceId } = setup({ review: { nutritionFeedback: 'adapted' } });
    expect(await getPostRaceReview(context, { participantRaceId })).toMatchObject({
      ask: { nutrition: true },
      review: { nutritionFeedback: 'adapted' },
    });
  });

  it('un terminé ou un abandon se relit et se corrige (AC-POST-04)', async () => {
    const { context, participantRaceId } = setup({ status: 'finished', review: {} });
    expect(await getPostRaceReview(context, { participantRaceId })).toMatchObject({
      status: 'open',
      review: { resultStatus: 'finisher' },
    });
  });
});

describe('Bilan après-course — ce qui s’enregistre', () => {
  it('statut et temps, pour tout coureur ; le reste n’est pas touché', async () => {
    const { context, saves, participantRaceId } = setup({ rights: 'none' });
    expect(
      await savePostRaceReview(context, {
        participantRaceId,
        resultStatus: 'cutoff',
        actualDurationSeconds: 19800,
      }),
    ).toBe('review-1');
    expect(saves).toEqual([
      {
        participantRaceId,
        resultStatus: 'cutoff',
        actualDurationSeconds: 19800,
        advanced: null,
        helpedMost: null,
      },
    ]);
  });

  it('« le plus aidé », pour tout coureur, sans doublon (0130)', async () => {
    const { context, saves, participantRaceId } = setup({ rights: 'none' });
    await savePostRaceReview(context, {
      participantRaceId,
      resultStatus: 'finisher',
      actualDurationSeconds: 19800,
      helpedMost: ['plan', 'nutrition', 'plan'],
    });
    expect(saves[0]?.helpedMost).toEqual(['plan', 'nutrition']);
    expect(saves[0]?.advanced).toBeNull();
    await expect(
      savePostRaceReview(context, {
        participantRaceId,
        resultStatus: 'finisher',
        actualDurationSeconds: 19800,
        helpedMost: ['meteo'],
      }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('le module complet, avec Race Pass : textes nettoyés, vides à nul', async () => {
    const { context, saves, participantRaceId } = setup();
    await savePostRaceReview(context, {
      participantRaceId,
      resultStatus: 'finisher',
      actualDurationSeconds: 18720,
      advanced: ADVANCED,
    });
    expect(saves[0]?.advanced).toEqual({
      ...ADVANCED,
      equipmentFeedback: 'Bâtons indispensables',
      repeatSameText: null,
    });
  });

  it('le module complet sans droit est refusé, et rien n’est écrit', async () => {
    const { context, saves, participantRaceId } = setup({ rights: 'none' });
    const error = await rejection(
      savePostRaceReview(context, {
        participantRaceId,
        resultStatus: 'finisher',
        actualDurationSeconds: 18720,
        advanced: ADVANCED,
      }),
    );
    expect(error).toBeInstanceOf(EntitlementError);
    expect((error as EntitlementError).capability).toBe('postrace.edit_advanced');
    expect(saves).toEqual([]);
  });

  it('un non-partant n’a pas de temps', async () => {
    const { context, saves, participantRaceId } = setup();
    await savePostRaceReview(context, {
      participantRaceId,
      resultStatus: 'dns',
      actualDurationSeconds: 3600,
    });
    expect(saves[0]?.actualDurationSeconds).toBeNull();
  });

  it('des valeurs hors du questionnaire sont refusées', async () => {
    const { context, saves, participantRaceId } = setup();
    for (const input of [
      { participantRaceId, resultStatus: 'won', actualDurationSeconds: null },
      { participantRaceId, resultStatus: 'finisher', actualDurationSeconds: -60 },
      { participantRaceId, resultStatus: 'finisher', actualDurationSeconds: 31 * 24 * 3600 },
      {
        participantRaceId,
        resultStatus: 'finisher',
        actualDurationSeconds: null,
        advanced: { ...ADVANCED, privateNote: 'x'.repeat(4001) },
      },
    ]) {
      const error = await rejection(savePostRaceReview(context, input));
      expect((error as DomainError).code).toBe('validation');
    }
    expect(saves).toEqual([]);
  });
});

describe('Bilan après-course — à qui il appartient (AC-POST-02)', () => {
  it('un autre coureur ne le lit ni ne l’écrit', async () => {
    const { context, saves, participantRaceId } = setup({ userId: RUNNER_B });
    for (const attempt of [
      getPostRaceReview(context, { participantRaceId }),
      savePostRaceReview(context, {
        participantRaceId,
        resultStatus: 'finisher',
        actualDurationSeconds: 18000,
      }),
    ]) {
      expect(((await rejection(attempt)) as DomainError).code).toBe('not_found');
    }
    expect(saves).toEqual([]);
  });

  it('une participation retirée n’a plus de bilan', async () => {
    const { context, participantRaceId } = setup({ status: 'archived' });
    expect(
      ((await rejection(getPostRaceReview(context, { participantRaceId }))) as DomainError).code,
    ).toBe('not_found');
  });
});
