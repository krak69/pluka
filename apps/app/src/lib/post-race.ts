import {
  createEntitlementRepositories,
  createNutritionRepositories,
  createParticipationRepositories,
  postRaceReviewRepository,
} from '@pluka/db';
import {
  DomainError,
  getPostRaceReview,
  type PostRaceContext,
  type PostRaceView,
} from '@pluka/domain';
import { notFound } from 'next/navigation';

import { formatDuration } from '@/lib/plan-format';
import { requireSession, type Session } from '@/lib/session';
import { createDataClient } from '@/lib/supabase/data';

/**
 * Le bilan après-course — 00_PRODUCT_SPEC §23 ; prototype, `postVals` ;
 * décisions du 2026-12-04. Le contexte du domaine, et le vocabulaire des
 * questions : les libellés du prototype, sur les valeurs de la base.
 */

export function postRaceContext(session: Session): PostRaceContext {
  const client = createDataClient(session.accessToken);
  const participation = createParticipationRepositories({ client });
  return {
    repositories: {
      ...createEntitlementRepositories({ client }),
      participantRaces: participation.participantRaces,
      participantRaceSettings: participation.participantRaceSettings,
      races: participation.races,
      nutrition: createNutritionRepositories({ client }).nutrition,
      postRaceReviews: postRaceReviewRepository({ client }),
    },
    actor: { userId: session.userId },
    now: () => new Date(),
  };
}

/** Le bilan d'une course du coureur ; celle d'un autre est un 404. */
export async function readPostRace(participantRaceId: string): Promise<PostRaceView> {
  const session = await requireSession(`/courses/${participantRaceId}/apres-course`);
  try {
    return await getPostRaceReview(postRaceContext(session), { participantRaceId });
  } catch (error) {
    if (error instanceof DomainError && ['not_found', 'validation'].includes(error.code)) {
      notFound();
    }
    throw error;
  }
}

export interface Choice {
  readonly value: string;
  readonly label: string;
}

export const RESULT_CHOICES: readonly Choice[] = [
  { value: 'finisher', label: 'Finisher' },
  { value: 'dnf', label: 'Abandon' },
  { value: 'cutoff', label: 'Hors délai' },
  { value: 'dns', label: 'Non-partant' },
];

export const FEELING_CHOICES: readonly Choice[] = [
  { value: 'very_good', label: 'Très bien' },
  { value: 'good', label: 'Bien' },
  { value: 'difficult', label: 'Difficile' },
  { value: 'very_difficult', label: 'Très difficile' },
];

export const PLAN_CHOICES: readonly Choice[] = [
  { value: 'realistic', label: 'Oui' },
  { value: 'optimistic', label: 'Un peu optimiste' },
  { value: 'prudent', label: 'Un peu prudent' },
  { value: 'not_relevant', label: 'Pas vraiment' },
];

export const NUTRITION_CHOICES: readonly Choice[] = [
  { value: 'adapted', label: 'Oui' },
  { value: 'adjust', label: 'À ajuster' },
  { value: 'not_followed', label: 'Je ne l’ai pas suivi' },
];

export const ASSISTANCE_CHOICES: readonly Choice[] = [
  { value: 'worked', label: 'Oui' },
  { value: 'partial', label: 'Partiellement' },
  { value: 'failed', label: 'Non' },
];

/** Le libellé d'une réponse, ou nul sans réponse. */
export function choiceLabel(choices: readonly Choice[], value: string | null): string | null {
  return choices.find((choice) => choice.value === value)?.label ?? null;
}

/**
 * Un chrono saisi : `12:41:08` ou `12:41`. Nul pour une saisie vide ou qui
 * n'est pas un temps ; les heures dépassent 24 pour un ultra de plusieurs jours.
 */
export function parseChrono(value: string): number | null | 'invalid' {
  const text = value.trim();
  if (text === '') return null;
  const match = /^(\d{1,3})[:h ]\s*([0-5]\d)(?::([0-5]\d))?$/.exec(text);
  if (match === null) return 'invalid';
  const total = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] ?? 0);
  return total > 0 ? total : 'invalid';
}

/** `12:41:08` — le chrono comme on l'écrit sur un résultat. */
export function formatChrono(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return `${String(hours)}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

/**
 * L'écart à l'objectif, « +12 min » ou « −1 h 05 » : une comparaison, pas un
 * verdict (prototype : « PLUKA n'analyse pas ta performance »).
 */
export function gapLabel(actualSeconds: number, targetSeconds: number): string {
  const gap = Math.round((actualSeconds - targetSeconds) / 60) * 60;
  if (gap === 0) return 'Pile à l’objectif';
  return `${gap > 0 ? '+' : '−'}${formatDuration(Math.abs(gap))}`;
}

/** Le jour du départ, en toutes lettres : « samedi 20 juin ». */
export function startDayLabel(day: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));
}

export const POST_RACE_ERRORS = {
  statut: 'Choisis comment s’est terminée ta course.',
  chrono: 'Écris ton temps sous la forme 12:41:08, ou 12:41.',
  droit:
    'Le bilan complet fait partie du Race Pass et de PLUKA+ : ton accès ne le comprend plus. Rien n’a été enregistré.',
  tot: 'Ton bilan s’ouvrira le jour du départ.',
  long: 'Un de tes textes est trop long.',
} as const;

export type PostRaceErrorCode = keyof typeof POST_RACE_ERRORS;

export function postRaceError(code: string | undefined): string | null {
  return code !== undefined && code in POST_RACE_ERRORS
    ? POST_RACE_ERRORS[code as PostRaceErrorCode]
    : null;
}
