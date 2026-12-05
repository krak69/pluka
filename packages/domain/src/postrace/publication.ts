import { z } from 'zod';

import {
  DbError,
  type AccountIdentityRepository,
  type EditionRepository,
  type OverallFeeling,
  type PlanAccuracy,
  type PostRacePublicationRecord,
  type PostRaceReviewRepository,
  type RaceWaypointRepository,
  type ResultStatus,
} from '@pluka/db';

import {
  conflictError,
  forbiddenError,
  invalidStateError,
  notFoundError,
  parseCommand,
  validationError,
} from '../errors.js';
import type { PostRaceContext } from './review.js';

/**
 * Partager son bilan — 00_PRODUCT_SPEC §21, §23 ; 03_PRIVACY_RLS §54, §57,
 * §93 ; migration 0129 ; décisions du 2026-12-05.
 *
 * Le bilan reste privé. Le coureur en tire, s'il le veut, un retour pour les
 * futurs participants : un titre, un conseil écrit pour eux, et ce qu'il
 * choisit d'y montrer — son prénom, son chrono, « ce que je changerais ». Le
 * ressenti et la justesse du Plan viennent du bilan, quand il les a remplis.
 * La note privée, la Nutrition, l'Assistance et le matériel ne sont jamais
 * publiés.
 *
 * Le retour se lit dans la communauté de son édition et dans celles des
 * éditions suivantes du même événement ; il reste après l'effacement à 12
 * mois, jusqu'à ce que le coureur le retire. Tout coureur qui a fait son bilan
 * le partage, Free compris : aucun droit premium ici.
 */

export interface PostRacePublicationContext extends PostRaceContext {
  readonly repositories: PostRaceContext['repositories'] & {
    readonly postRaceReviews: Pick<
      PostRaceReviewRepository,
      'findByParticipantRace' | 'save' | 'findPublication' | 'publish' | 'withdraw'
    >;
    readonly editions: Pick<EditionRepository, 'findById'>;
    readonly waypoints: Pick<RaceWaypointRepository, 'listByRace'>;
    readonly identity: Pick<AccountIdentityRepository, 'findMine'>;
  };
}

export const POST_RACE_SHARE_TITLE_MAX = 140;
export const POST_RACE_SHARE_ADVICE_MAX = 2000;

export interface PostRaceShareView {
  readonly participantRaceId: string;
  readonly raceName: string;
  readonly editionYear: number;
  /** `no_review` : le bilan n'est pas encore fait ; `published` : un retour est en ligne. */
  readonly state: 'no_review' | 'ready' | 'published';
  readonly publication: PostRacePublicationRecord | null;
  /** Ce que le formulaire propose au départ. */
  readonly draft: {
    readonly title: string;
    readonly advice: string;
    readonly showFirstName: boolean;
    readonly showFinishTime: boolean;
    readonly showChange: boolean;
  };
  /** De quoi montrer l'aperçu tel qu'il sera publié. */
  readonly preview: {
    /** « Prénom N. », comme la Communauté l'affiche. */
    readonly namedLabel: string;
    readonly anonymousLabel: string;
    readonly resultStatus: ResultStatus | null;
    readonly durationSeconds: number | null;
    readonly overallFeeling: OverallFeeling | null;
    readonly planAccuracy: PlanAccuracy | null;
    readonly changeText: string | null;
  };
  /** Les points de la course, pour rattacher le retour à l'un d'eux. */
  readonly points: readonly { readonly id: string; readonly name: string }[];
}

const participantRaceQuery = z.object({ participantRaceId: z.uuid() }).strict();

const publishCommand = z
  .object({
    participantRaceId: z.uuid(),
    title: z
      .string()
      .trim()
      .min(3, 'Trois caractères au moins.')
      .max(POST_RACE_SHARE_TITLE_MAX, `${String(POST_RACE_SHARE_TITLE_MAX)} caractères au plus.`),
    advice: z
      .string()
      .trim()
      .min(1, 'Écris ton conseil aux futurs participants.')
      .max(POST_RACE_SHARE_ADVICE_MAX, `${String(POST_RACE_SHARE_ADVICE_MAX)} caractères au plus.`),
    showFirstName: z.boolean(),
    showFinishTime: z.boolean(),
    showChange: z.boolean(),
    waypointId: z.uuid().nullable(),
  })
  .strict();

export type PublishPostRaceReviewCommand = z.input<typeof publishCommand>;

/** « Prénom N. », comme `community_author_label` (0114). */
function namedLabel(firstName: string | null, lastName: string | null): string {
  const first = firstName?.trim() ?? '';
  if (first === '') return 'Participant';
  const initial = lastName?.trim().charAt(0).toUpperCase() ?? '';
  return initial === '' ? first : `${first} ${initial}.`;
}

/** Comme `review_anonymous_label` (0129). */
function anonymousLabel(raceName: string, year: number): string {
  return `Participant · ${raceName} · édition ${String(year)}`;
}

async function loadParticipation(
  context: PostRacePublicationContext,
  participantRaceId: string,
  useCase: string,
) {
  const participation = await context.repositories.participantRaces.findById(participantRaceId);
  // Le bilan d'un autre n'existe pas pour ce coureur (03_PRIVACY_RLS §56).
  if (
    participation === null ||
    participation.userId !== context.actor.userId ||
    participation.status === 'archived'
  ) {
    throw notFoundError(useCase, 'Participation');
  }
  const race = await context.repositories.races.findById(participation.raceId);
  if (race === null) throw notFoundError(useCase, 'Course');
  const edition = await context.repositories.editions.findById(race.editionId);
  if (edition === null) throw notFoundError(useCase, 'Édition');
  return { race, edition };
}

/** Ce qu'il faut pour préparer, prévisualiser ou retirer son retour. */
export async function getPostRaceShare(
  context: PostRacePublicationContext,
  input: unknown,
): Promise<PostRaceShareView> {
  const useCase = 'getPostRaceShare';
  const { participantRaceId } = parseCommand(participantRaceQuery, input, useCase);
  const { race, edition } = await loadParticipation(context, participantRaceId, useCase);

  const [review, publication, identity, waypoints] = await Promise.all([
    context.repositories.postRaceReviews.findByParticipantRace(participantRaceId),
    context.repositories.postRaceReviews.findPublication(participantRaceId),
    context.repositories.identity.findMine(context.actor.userId),
    context.repositories.waypoints.listByRace(race.id),
  ]);

  const durationSeconds = review?.actualDurationSeconds ?? null;
  const changeText = review?.changeText ?? null;

  return {
    participantRaceId,
    raceName: race.name,
    editionYear: edition.year,
    state: review === null ? 'no_review' : publication === null ? 'ready' : 'published',
    publication,
    draft: {
      title: `Mon retour sur ${race.name} ${String(edition.year)}`,
      // Ce qu'il referait est le plus proche d'un conseil ; il le réécrit à sa guise.
      advice: review?.repeatSameText ?? '',
      showFirstName: true,
      showFinishTime: durationSeconds !== null,
      showChange: false,
    },
    preview: {
      namedLabel: namedLabel(identity?.firstName ?? null, identity?.lastName ?? null),
      anonymousLabel: anonymousLabel(race.name, edition.year),
      resultStatus: review?.resultStatus ?? null,
      durationSeconds,
      overallFeeling: review?.overallFeeling ?? null,
      planAccuracy: review?.planAccuracy ?? null,
      changeText,
    },
    points: [...waypoints]
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((waypoint) => ({ id: waypoint.id, name: waypoint.name })),
  };
}

function translate(error: unknown, useCase: string): unknown {
  if (!(error instanceof DbError)) return error;
  const cause = error.cause as { readonly message?: unknown } | undefined;
  const reason = typeof cause?.message === 'string' ? cause.message : null;
  switch (error.code) {
    case 'conflict':
      return conflictError(useCase, 'un retour est déjà publié pour cette course');
    case 'not_found':
      return invalidStateError(useCase, 'fais d’abord ton bilan');
    case 'permission_denied':
      return forbiddenError(useCase);
    case 'constraint_violation':
      return validationError(useCase, 'retour hors des longueurs admises');
    default:
      if (reason === 'INVALID_WAYPOINT') {
        return validationError(useCase, 'point hors de la course', {
          waypointId: 'Ce point ne fait pas partie de la course.',
        });
      }
      return error;
  }
}

/** Publier son retour, après l'aperçu. Rend l'identifiant du sujet. */
export async function publishPostRaceReview(
  context: PostRacePublicationContext,
  input: unknown,
): Promise<string> {
  const useCase = 'publishPostRaceReview';
  const command = parseCommand(publishCommand, input, useCase);
  await loadParticipation(context, command.participantRaceId, useCase);
  try {
    return await context.repositories.postRaceReviews.publish(command);
  } catch (error) {
    throw translate(error, useCase);
  }
}

/** Retirer son retour, de son édition comme des suivantes. */
export async function withdrawPostRaceReview(
  context: PostRacePublicationContext,
  input: unknown,
): Promise<void> {
  const useCase = 'withdrawPostRaceReview';
  const { participantRaceId } = parseCommand(participantRaceQuery, input, useCase);
  await loadParticipation(context, participantRaceId, useCase);
  try {
    await context.repositories.postRaceReviews.withdraw(participantRaceId);
  } catch (error) {
    throw translate(error, useCase);
  }
}
