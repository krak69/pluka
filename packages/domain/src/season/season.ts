import { z } from 'zod';

import type {
  EntitlementRepositories,
  NutritionRepository,
  ParticipantRaceRepository,
  PostRaceReviewRecord,
  PostRaceReviewRepository,
  RacePlanRepository,
  RaceRepository,
  ResultStatus,
  SeasonRepository,
} from '@pluka/db';

import type { Actor } from '../authorization/organization-role.js';
import type { Capability } from '../entitlements/capabilities.js';
import { can } from '../entitlements/resolver.js';
import { resolveEntitlements } from '../entitlements/use-cases.js';
import { invalidStateError, notFoundError, parseCommand } from '../errors.js';

/**
 * Ma saison — 00_PRODUCT_SPEC §11 ; 04_ENTITLEMENTS §50 ; décisions du
 * 2026-12-04.
 *
 * Les courses du coureur par année civile de départ, la plus récente en haut.
 * Pour tous : leur état, leur résultat, et où reprendre. Avec le Pass Saison
 * (`season.memory`) : sous chaque course passée, ce qu'il en a retenu — ce
 * qu'il changerait (à défaut, ce qu'il referait) et les cibles de sa
 * stratégie Nutrition. Jamais la note privée, qui reste dans le bilan.
 *
 * L'état d'une course active se lit : « Prête » si le coureur l'a déclaré,
 * sinon « En préparation » s'il a un Plan, sinon « À préparer ». PLUKA ne
 * décide pas qu'il est prêt.
 */

export interface SeasonContext {
  readonly repositories: EntitlementRepositories & {
    readonly participantRaces: Pick<ParticipantRaceRepository, 'listForUser' | 'findById'>;
    readonly races: Pick<RaceRepository, 'findById'>;
    readonly racePlans: Pick<RacePlanRepository, 'findActive'>;
    readonly nutrition: Pick<NutritionRepository, 'findLatest'>;
    readonly postRaceReviews: Pick<PostRaceReviewRepository, 'listForParticipantRaces'>;
    readonly season: SeasonRepository;
  };
  readonly actor: Actor;
  readonly now: () => Date;
  readonly disabledCapabilities?: ReadonlySet<Capability>;
}

export type SeasonRaceState = 'to_prepare' | 'preparing' | 'ready' | 'finished' | 'dnf' | 'dns';

export interface SeasonMemory {
  /** Ce qu'il changerait, à défaut ce qu'il referait pareil. */
  readonly note: { readonly kind: 'change' | 'repeat'; readonly text: string } | null;
  readonly nutrition: {
    readonly carbsGPerHour: number;
    readonly hydrationMlPerHour: number;
    readonly sodiumMgPerHour: number;
  } | null;
}

export interface SeasonRace {
  readonly participantRaceId: string;
  readonly name: string;
  readonly startDatetime: string;
  readonly timezone: string;
  readonly distanceKm: number;
  readonly elevationGainM: number | null;
  readonly state: SeasonRaceState;
  /** Le jour du départ est venu, dans le fuseau de la course. */
  readonly raceDayReached: boolean;
  readonly hasPlan: boolean;
  readonly targetDurationSeconds: number | null;
  readonly result: {
    readonly status: ResultStatus;
    readonly durationSeconds: number | null;
  } | null;
  /**
   * Ce que le coureur en a retenu ; `locked` sans Pass Saison, quand il y aurait
   * quelque chose à retenir ; nul sinon.
   */
  readonly memory: SeasonMemory | 'locked' | null;
}

export interface SeasonYear {
  readonly year: number;
  readonly races: readonly SeasonRace[];
  readonly counts: {
    readonly total: number;
    /** Terminées, abandons et non-partants : la participation est close. */
    readonly closed: number;
    readonly preparing: number;
    readonly toPrepare: number;
  };
}

export interface SeasonView {
  readonly years: readonly SeasonYear[];
  readonly memoryOpen: boolean;
}

function civilDay(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(instant);
}

function memoryOf(
  review: PostRaceReviewRecord | undefined,
  strategy: Awaited<ReturnType<NutritionRepository['findLatest']>>,
): SeasonMemory | null {
  const note =
    review?.changeText != null
      ? { kind: 'change' as const, text: review.changeText }
      : review?.repeatSameText != null
        ? { kind: 'repeat' as const, text: review.repeatSameText }
        : null;
  const nutrition =
    strategy === null || !strategy.enabled
      ? null
      : {
          carbsGPerHour: strategy.carbsGPerHour,
          hydrationMlPerHour: strategy.hydrationMlPerHour,
          sodiumMgPerHour: strategy.sodiumMgPerHour,
        };
  return note === null && nutrition === null ? null : { note, nutrition };
}

/** Les saisons du coureur, de la plus récente à la plus ancienne. */
export async function getSeason(context: SeasonContext): Promise<SeasonView> {
  const { repositories } = context;
  const entries = (await repositories.participantRaces.listForUser(context.actor.userId)).filter(
    (entry) => entry.status !== 'archived',
  );
  const [entitlements, reviews] = await Promise.all([
    resolveEntitlements(context, {}),
    repositories.postRaceReviews.listForParticipantRaces(
      entries.map((entry) => entry.participantRaceId),
    ),
  ]);
  const memoryOpen = can(entitlements, 'season.memory').allowed;
  const reviewOf = new Map(reviews.map((review) => [review.participantRaceId, review]));
  const now = context.now();

  const races = await Promise.all(
    entries.map(async (entry): Promise<(SeasonRace & { readonly year: number }) | null> => {
      const [participation, race, plan] = await Promise.all([
        repositories.participantRaces.findById(entry.participantRaceId),
        repositories.races.findById(entry.raceId),
        repositories.racePlans.findActive(entry.participantRaceId).catch(() => null),
      ]);
      if (participation === null || race === null) return null;

      const startDay = civilDay(new Date(race.startDatetime), race.timezone);
      const raceDayReached = startDay <= civilDay(now, race.timezone);
      const state: SeasonRaceState =
        participation.status === 'finished' ||
        participation.status === 'dnf' ||
        participation.status === 'dns'
          ? participation.status
          : participation.preparationState === 'ready'
            ? 'ready'
            : plan !== null
              ? 'preparing'
              : 'to_prepare';
      const review = reviewOf.get(entry.participantRaceId);

      // La mémoire d'une course commence le jour du départ.
      let memory: SeasonRace['memory'] = null;
      if (raceDayReached) {
        if (memoryOpen) {
          const strategy = await repositories.nutrition
            .findLatest(entry.participantRaceId)
            .catch(() => null);
          memory = memoryOf(review, strategy);
        } else if (review !== undefined) {
          memory = 'locked';
        }
      }

      return {
        year: Number(startDay.slice(0, 4)),
        participantRaceId: entry.participantRaceId,
        name: race.name,
        startDatetime: race.startDatetime,
        timezone: race.timezone,
        distanceKm: race.distanceKm,
        elevationGainM: race.elevationGainM,
        state,
        raceDayReached,
        hasPlan: plan !== null,
        targetDurationSeconds: plan?.targetDurationSeconds ?? null,
        result:
          review === undefined
            ? null
            : { status: review.resultStatus, durationSeconds: review.actualDurationSeconds },
        memory,
      };
    }),
  );

  const byYear = new Map<number, SeasonRace[]>();
  for (const race of races) {
    if (race === null) continue;
    const { year, ...rest } = race;
    byYear.set(year, [...(byYear.get(year) ?? []), rest]);
  }

  return {
    memoryOpen,
    years: [...byYear.entries()]
      .sort(([left], [right]) => right - left)
      .map(([year, list]) => {
        const sorted = [...list].sort((left, right) =>
          left.startDatetime.localeCompare(right.startDatetime),
        );
        return {
          year,
          races: sorted,
          counts: {
            total: sorted.length,
            closed: sorted.filter((race) => ['finished', 'dnf', 'dns'].includes(race.state)).length,
            preparing: sorted.filter((race) => race.state === 'preparing' || race.state === 'ready')
              .length,
            toPrepare: sorted.filter((race) => race.state === 'to_prepare').length,
          },
        };
      }),
  };
}

const readyCommand = z.object({ participantRaceId: z.uuid(), ready: z.boolean() }).strict();

/**
 * « Je suis prêt » ou « Pas encore », sur une course active dont le jour
 * n'est pas venu.
 */
export async function setPreparationReady(context: SeasonContext, input: unknown): Promise<void> {
  const useCase = 'setPreparationReady';
  const command = parseCommand(readyCommand, input, useCase);
  const participation = await context.repositories.participantRaces.findById(
    command.participantRaceId,
  );
  if (participation === null || participation.userId !== context.actor.userId) {
    throw notFoundError(useCase, 'Participation');
  }
  if (participation.status !== 'active') {
    throw invalidStateError(useCase, 'La course est close');
  }
  await context.repositories.season.setPreparationReady(command.participantRaceId, command.ready);
}
