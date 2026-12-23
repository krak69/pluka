import { z } from 'zod';

import {
  HELPED_MOST_VALUES,
  type EntitlementRepositories,
  type NutritionRepository,
  type ParticipantRaceRepository,
  type ParticipantRaceSettingsRepository,
  type PostRaceAdvancedAnswers,
  type PostRaceReviewRecord,
  type PostRaceReviewRepository,
  type RaceRepository,
} from '@pluka/db';

import type { Actor } from '../authorization/organization-role.js';
import type { Capability } from '../entitlements/capabilities.js';
import { EntitlementError } from '../entitlements/errors.js';
import { can } from '../entitlements/resolver.js';
import { resolveEntitlements } from '../entitlements/use-cases.js';
import { invalidStateError, notFoundError, parseCommand } from '../errors.js';

/**
 * Le bilan après-course — 00_PRODUCT_SPEC §23 ; 04_ENTITLEMENTS §47, §51,
 * §54 ; 02_DATA_MODEL §9.3, §19.2 ; AC-POST-01 à AC-POST-04 ; migration 0126 ;
 * décisions du 2026-12-04.
 *
 * Il s'ouvre le jour du départ, dans le fuseau de la course. Tout coureur
 * enregistre son statut de fin et son temps ; le reste — ressenti, Plan,
 * Nutrition, Assistance, matériel, à refaire, à changer, note privée — est le
 * module complet, `postrace.edit_advanced` (Race Pass, Pass Saison). Un accès
 * terminé garde ce qu'il a écrit, en lecture (§54). « Qu'est-ce qui t'a le
 * plus aidé ? » est posé à tous (0130, décisions du 2026-12-05).
 *
 * Le statut du bilan devient celui de la participation : la base écrit les
 * deux ensemble. PLUKA ne juge pas la course : il montre l'objectif et
 * l'écart, le coureur dit lui-même si son Plan était réaliste.
 */

export interface PostRaceContext {
  readonly repositories: EntitlementRepositories & {
    readonly participantRaces: Pick<ParticipantRaceRepository, 'findById'>;
    readonly participantRaceSettings: Pick<
      ParticipantRaceSettingsRepository,
      'findByParticipantRace'
    >;
    readonly races: Pick<RaceRepository, 'findById'>;
    /** Lue pour savoir si la course avait une stratégie Nutrition. */
    readonly nutrition: Pick<NutritionRepository, 'findLatest'>;
    readonly postRaceReviews: Pick<PostRaceReviewRepository, 'findByParticipantRace' | 'save'>;
  };
  readonly actor: Actor;
  readonly now: () => Date;
  readonly disabledCapabilities?: ReadonlySet<Capability>;
}

export interface PostRaceView {
  readonly participantRaceId: string;
  readonly raceName: string;
  readonly startDatetime: string;
  readonly timezone: string;
  /** `too_early` : le jour du départ n'est pas venu. */
  readonly status: 'too_early' | 'open';
  /** Le jour du départ, dans le fuseau de la course (`YYYY-MM-DD`). */
  readonly startDay: string;
  /** L'objectif de durée du coureur, s'il en a choisi un. */
  readonly targetDurationSeconds: number | null;
  /** Le module complet s'écrit. */
  readonly canEditAdvanced: boolean;
  /** Les questions qui n'ont de sens que si la course les avait. */
  readonly ask: { readonly nutrition: boolean; readonly assistance: boolean };
  readonly review: PostRaceReviewRecord | null;
}

const CAPABILITY: Capability = 'postrace.edit_advanced';
/** Au-delà de trente jours, ce n'est plus le temps d'une course. */
const MAX_DURATION_SECONDS = 30 * 24 * 3600;

const participantRaceQuery = z.object({ participantRaceId: z.uuid() }).strict();

function note(max: number) {
  return z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((value) => (value === null || value === '' ? null : value));
}

const advancedSchema = z
  .object({
    overallFeeling: z.enum(['very_good', 'good', 'difficult', 'very_difficult']).nullable(),
    planAccuracy: z.enum(['realistic', 'optimistic', 'prudent', 'not_relevant']).nullable(),
    nutritionFeedback: z.enum(['adapted', 'adjust', 'not_followed']).nullable(),
    assistanceFeedback: z.enum(['worked', 'partial', 'failed', 'not_used']).nullable(),
    equipmentFeedback: note(2000),
    repeatSameText: note(2000),
    changeText: note(2000),
    privateNote: note(4000),
  })
  .strict();

const saveCommand = z
  .object({
    participantRaceId: z.uuid(),
    resultStatus: z.enum(['finisher', 'dnf', 'cutoff', 'dns']),
    actualDurationSeconds: z.number().int().positive().max(MAX_DURATION_SECONDS).nullable(),
    /** Absent : les réponses du module complet ne changent pas. */
    advanced: advancedSchema.optional(),
    /** Absent : inchangé. Posé à tous, Free compris. */
    helpedMost: z.array(z.enum(HELPED_MOST_VALUES)).max(HELPED_MOST_VALUES.length).optional(),
  })
  .strict();

export type SavePostRaceReviewCommand = z.input<typeof saveCommand>;

/** Le jour civil d'un instant, dans un fuseau donné. */
function civilDay(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(instant);
}

async function loadScope(context: PostRaceContext, participantRaceId: string, useCase: string) {
  const participation = await context.repositories.participantRaces.findById(participantRaceId);
  // Un membre d'organisation lit les participations de sa course : le bilan
  // n'est jamais le sien (AC-POST-02, 03_PRIVACY_RLS §56).
  if (
    participation === null ||
    participation.userId !== context.actor.userId ||
    participation.status === 'archived'
  ) {
    throw notFoundError(useCase, 'Participation');
  }
  const race = await context.repositories.races.findById(participation.raceId);
  if (race === null) throw notFoundError(useCase, 'Course');
  const startDay = civilDay(new Date(race.startDatetime), race.timezone);
  const today = civilDay(context.now(), race.timezone);
  return { race, startDay, open: startDay <= today };
}

/** Le bilan d'une course du coureur, ou ce qu'il faut pour le remplir. */
export async function getPostRaceReview(
  context: PostRaceContext,
  input: unknown,
): Promise<PostRaceView> {
  const useCase = 'getPostRaceReview';
  const { participantRaceId } = parseCommand(participantRaceQuery, input, useCase);
  const { race, startDay, open } = await loadScope(context, participantRaceId, useCase);

  const [review, settings, strategy, entitlements] = await Promise.all([
    context.repositories.postRaceReviews.findByParticipantRace(participantRaceId),
    context.repositories.participantRaceSettings.findByParticipantRace(participantRaceId),
    context.repositories.nutrition.findLatest(participantRaceId).catch(() => null),
    resolveEntitlements(context, { participantRaceId }),
  ]);

  return {
    participantRaceId,
    raceName: race.name,
    startDatetime: race.startDatetime,
    timezone: race.timezone,
    status: open ? 'open' : 'too_early',
    startDay,
    targetDurationSeconds: settings?.targetDurationSeconds ?? null,
    canEditAdvanced: can(entitlements, CAPABILITY).allowed,
    ask: {
      nutrition: (strategy !== null && strategy.enabled) || review?.nutritionFeedback != null,
      assistance: settings?.assistanceStatus === 'enabled' || review?.assistanceFeedback != null,
    },
    review,
  };
}

/**
 * Enregistrer, ou corriger, le bilan. Sans `advanced`, seuls le statut et le
 * temps changent ; avec, il faut le module complet.
 */
export async function savePostRaceReview(
  context: PostRaceContext,
  input: unknown,
): Promise<string> {
  const useCase = 'savePostRaceReview';
  const command = parseCommand(saveCommand, input, useCase);
  const { open } = await loadScope(context, command.participantRaceId, useCase);
  if (!open) throw invalidStateError(useCase, 'La course n’a pas encore eu lieu');

  let advanced: PostRaceAdvancedAnswers | null = null;
  if (command.advanced !== undefined) {
    const entitlements = await resolveEntitlements(context, {
      participantRaceId: command.participantRaceId,
    });
    const decision = can(entitlements, CAPABILITY);
    if (!decision.allowed) throw new EntitlementError(CAPABILITY, decision);
    advanced = command.advanced;
  }

  return context.repositories.postRaceReviews.save({
    participantRaceId: command.participantRaceId,
    resultStatus: command.resultStatus,
    // Un non-partant n'a pas de temps.
    actualDurationSeconds: command.resultStatus === 'dns' ? null : command.actualDurationSeconds,
    advanced,
    helpedMost: command.helpedMost === undefined ? null : [...new Set(command.helpedMost)],
  });
}
