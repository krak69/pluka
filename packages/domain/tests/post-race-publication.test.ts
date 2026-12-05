import {
  DbError,
  type PostRacePublicationRecord,
  type PostRaceReviewRecord,
  type PublishPostRaceReviewInput,
} from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  DomainError,
  getPostRaceShare,
  publishPostRaceReview,
  withdrawPostRaceReview,
  type PostRacePublicationContext,
} from '../src/index.js';
import {
  createFakeEntitlementRepositories,
  entitlementBaseState,
} from './fixtures/entitlement-repositories.js';
import {
  createFakeParticipationRepositories,
  participationBaseState,
  RUNNER_A,
  RUNNER_B,
  seedParticipation,
} from './fixtures/participation-repositories.js';

/**
 * Partager son bilan — 00_PRODUCT_SPEC §21, §23 ; 03_PRIVACY_RLS §57 ;
 * migration 0129 ; décisions du 2026-12-05.
 */

const REVIEW: PostRaceReviewRecord = {
  id: 'review-1',
  participantRaceId: '',
  resultStatus: 'finisher',
  actualDurationSeconds: 37800,
  overallFeeling: 'good',
  planAccuracy: 'realistic',
  nutritionFeedback: 'adjust',
  assistanceFeedback: null,
  equipmentFeedback: 'Bâtons',
  repeatSameText: 'Gardez des forces pour le col.',
  changeText: 'Partir moins vite.',
  privateNote: 'Genou gauche à surveiller',
  helpedMost: [],
  plukaFeedback: null,
  updatedAt: '2026-06-20T19:00:00.000Z',
};

function setup(
  options: { userId?: string; review?: boolean; publication?: PostRacePublicationRecord } = {},
) {
  const participation = participationBaseState();
  const race = seedParticipation(participation, { userId: RUNNER_A, status: 'finished' });
  const repositories = createFakeParticipationRepositories(participation);
  const published: PublishPostRaceReviewInput[] = [];
  const withdrawn: string[] = [];
  let publication = options.publication ?? null;

  const context = {
    repositories: {
      ...createFakeEntitlementRepositories(entitlementBaseState(participation)),
      participantRaces: repositories.participantRaces,
      participantRaceSettings: repositories.participantRaceSettings,
      races: repositories.races,
      editions: repositories.editions,
      nutrition: { findLatest: async () => null },
      identity: {
        findMine: async () => ({
          email: 'a@test',
          firstName: 'Alice',
          lastName: 'dupont',
          sex: null,
          avatarIllustration: null,
          avatarPath: null,
        }),
      },
      waypoints: {
        listByRace: async () => [
          { id: 'w2', name: 'Col du Test', sortOrder: 2 },
          { id: 'w1', name: 'Départ', sortOrder: 1 },
        ],
      },
      postRaceReviews: {
        findByParticipantRace: async () =>
          options.review === false ? null : { ...REVIEW, participantRaceId: race.id },
        save: async () => 'review-1',
        findPublication: async () => publication,
        publish: async (input: PublishPostRaceReviewInput) => {
          if (publication !== null) {
            throw new DbError({ code: 'conflict', operation: 'publish', message: 'x' });
          }
          published.push(input);
          publication = {
            threadId: 'thread-1',
            status: 'published',
            title: input.title,
            publishedAt: '2026-06-21T08:00:00.000Z',
            showFirstName: input.showFirstName,
            showFinishTime: input.showFinishTime,
            showChange: input.showChange,
          };
          return 'thread-1';
        },
        withdraw: async (id: string) => {
          withdrawn.push(id);
          publication = null;
        },
      },
    },
    actor: { userId: options.userId ?? RUNNER_A },
    now: () => new Date('2026-06-21T08:00:00.000Z'),
  } as unknown as PostRacePublicationContext;

  return { context, race, published, withdrawn };
}

const COMMAND = {
  title: '  Mon 80K  ',
  advice: '  Gardez des forces pour le col.  ',
  showFirstName: false,
  showFinishTime: true,
  showChange: true,
  waypointId: null,
};

describe('préparer son retour', () => {
  it('propose un titre, le conseil tiré de « à refaire », et un aperçu sans la note privée', async () => {
    const { context, race } = setup();
    const view = await getPostRaceShare(context, { participantRaceId: race.id });

    expect(view.state).toBe('ready');
    expect(view.draft).toEqual({
      title: `Mon retour sur ${view.raceName} ${String(view.editionYear)}`,
      advice: 'Gardez des forces pour le col.',
      showFirstName: true,
      showFinishTime: true,
      showChange: false,
    });
    expect(view.preview.namedLabel).toBe('Alice D.');
    expect(view.preview.anonymousLabel).toBe(
      `Participant · ${view.raceName} · édition ${String(view.editionYear)}`,
    );
    expect(JSON.stringify(view)).not.toContain('Genou');
    expect(JSON.stringify(view)).not.toContain('Bâtons');
    expect(view.points.map((point) => point.name)).toEqual(['Départ', 'Col du Test']);
  });

  it('sans bilan, rien à partager', async () => {
    const { context, race } = setup({ review: false });
    expect((await getPostRaceShare(context, { participantRaceId: race.id })).state).toBe(
      'no_review',
    );
  });

  it('pas la course d’un autre', async () => {
    const { context, race } = setup({ userId: RUNNER_B });
    await expect(getPostRaceShare(context, { participantRaceId: race.id })).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});

describe('publier, retirer', () => {
  it('publie le retour choisi, textes nettoyés', async () => {
    const { context, race, published } = setup();
    await publishPostRaceReview(context, { participantRaceId: race.id, ...COMMAND });

    expect(published).toEqual([
      {
        participantRaceId: race.id,
        title: 'Mon 80K',
        advice: 'Gardez des forces pour le col.',
        showFirstName: false,
        showFinishTime: true,
        showChange: true,
        waypointId: null,
      },
    ]);
    expect((await getPostRaceShare(context, { participantRaceId: race.id })).state).toBe(
      'published',
    );
  });

  it('un conseil vide, ou un titre trop court, est refusé', async () => {
    const { context, race, published } = setup();
    await expect(
      publishPostRaceReview(context, { participantRaceId: race.id, ...COMMAND, advice: '  ' }),
    ).rejects.toMatchObject({ code: 'validation' });
    await expect(
      publishPostRaceReview(context, { participantRaceId: race.id, ...COMMAND, title: 'ok' }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(published).toHaveLength(0);
  });

  it('un second retour sur la même course : conflit', async () => {
    const { context, race } = setup();
    await publishPostRaceReview(context, { participantRaceId: race.id, ...COMMAND });
    const error = await publishPostRaceReview(context, {
      participantRaceId: race.id,
      ...COMMAND,
    }).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({ code: 'conflict' });
  });

  it('ni publier ni retirer sur la course d’un autre', async () => {
    const { context, race, published, withdrawn } = setup({ userId: RUNNER_B });
    await expect(
      publishPostRaceReview(context, { participantRaceId: race.id, ...COMMAND }),
    ).rejects.toMatchObject({ code: 'not_found' });
    await expect(
      withdrawPostRaceReview(context, { participantRaceId: race.id }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(published).toHaveLength(0);
    expect(withdrawn).toHaveLength(0);
  });

  it('retirer son retour', async () => {
    const { context, race, withdrawn } = setup();
    await publishPostRaceReview(context, { participantRaceId: race.id, ...COMMAND });
    await withdrawPostRaceReview(context, { participantRaceId: race.id });
    expect(withdrawn).toEqual([race.id]);
    expect((await getPostRaceShare(context, { participantRaceId: race.id })).state).toBe('ready');
  });
});
