import {
  createEntitlementRepositories,
  createNutritionRepositories,
  createParticipationRepositories,
  postRaceReviewRepository,
  racePlanRepository,
  seasonRepository,
} from '@pluka/db';
import type { SeasonContext, SeasonRace, SeasonRaceState } from '@pluka/domain';

import { formatDuration } from '@/lib/plan-format';
import { formatChrono, RESULT_CHOICES, choiceLabel } from '@/lib/post-race';
import type { Session } from '@/lib/session';
import { createDataClient } from '@/lib/supabase/data';

/**
 * Ma saison — 00_PRODUCT_SPEC §11 ; prototype, `seasonRaces` ; décisions du
 * 2026-12-04. Le contexte du domaine et ce que dit chaque ligne.
 */

export function seasonContext(session: Session): SeasonContext {
  const client = createDataClient(session.accessToken);
  const participation = createParticipationRepositories({ client });
  return {
    repositories: {
      ...createEntitlementRepositories({ client }),
      participantRaces: participation.participantRaces,
      races: participation.races,
      racePlans: racePlanRepository({ client }),
      nutrition: createNutritionRepositories({ client }).nutrition,
      postRaceReviews: postRaceReviewRepository({ client }),
      season: seasonRepository({ client }),
    },
    actor: { userId: session.userId },
    now: () => new Date(),
  };
}

export const STATE_LABELS: Record<SeasonRaceState, string> = {
  to_prepare: 'À préparer',
  preparing: 'En préparation',
  ready: 'Prête',
  finished: 'Terminée',
  dnf: 'DNF',
  dns: 'DNS',
};

/** Le jour et le mois du départ, dans le fuseau de la course : « 23 », « mars ». */
export function startParts(race: Pick<SeasonRace, 'startDatetime' | 'timezone'>): {
  readonly day: string;
  readonly month: string;
} {
  const date = new Date(race.startDatetime);
  return {
    day: new Intl.DateTimeFormat('fr-FR', { day: '2-digit', timeZone: race.timezone }).format(date),
    month: new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: race.timezone }).format(
      date,
    ),
  };
}

function days(race: SeasonRace, now: Date): number {
  const day = (instant: Date) =>
    new Intl.DateTimeFormat('en-CA', { timeZone: race.timezone }).format(instant);
  return Math.round(
    (Date.parse(`${day(new Date(race.startDatetime))}T00:00:00Z`) -
      Date.parse(`${day(now)}T00:00:00Z`)) /
      86_400_000,
  );
}

/**
 * La ligne sous le nom : distance, D+, puis le résultat d'une course close,
 * ou l'échéance et l'objectif d'une course à venir.
 */
export function raceMeta(race: SeasonRace, now: Date): string {
  const parts = [
    `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(race.distanceKm)} km`,
  ];
  if (race.elevationGainM !== null) {
    parts.push(`${new Intl.NumberFormat('fr-FR').format(race.elevationGainM)} m D+`);
  }
  if (race.result !== null) {
    const status = choiceLabel(RESULT_CHOICES, race.result.status);
    parts.push(
      race.result.durationSeconds === null
        ? (status ?? '')
        : `${status ?? ''} en ${formatChrono(race.result.durationSeconds)}`,
    );
  } else if (!race.raceDayReached) {
    const left = days(race, now);
    parts.push(left === 1 ? 'demain' : `dans ${String(left)} jours`);
    if (race.targetDurationSeconds !== null) {
      parts.push(`objectif ${formatDuration(race.targetDurationSeconds)}`);
    }
  }
  return parts.join(' · ');
}

/** Ce que dit la mémoire d'une course, en une ligne. */
export function memoryLine(memory: Exclude<SeasonRace['memory'], 'locked' | null>): string {
  const parts: string[] = [];
  if (memory.note !== null) {
    parts.push(
      memory.note.kind === 'change'
        ? `Tu changerais : « ${memory.note.text} »`
        : `Tu referais : « ${memory.note.text} »`,
    );
  }
  if (memory.nutrition !== null) {
    const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
    parts.push(
      `Stratégie Nutrition : ${number.format(memory.nutrition.carbsGPerHour)} g/h, ${number.format(
        memory.nutrition.hydrationMlPerHour,
      )} ml/h, ${number.format(memory.nutrition.sodiumMgPerHour)} mg de sodium/h`,
    );
  }
  return parts.join(' · ');
}
