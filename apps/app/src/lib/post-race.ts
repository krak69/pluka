import {
  accountIdentityRepository,
  createEntitlementRepositories,
  createNutritionRepositories,
  createParticipationRepositories,
  editionRepository,
  postRaceReviewRepository,
  raceWaypointRepository,
} from '@pluka/db';
import {
  DomainError,
  getPostRaceReview,
  getPostRaceShare,
  type PlukaFeedbackContext,
  type PostRaceContext,
  type PostRacePublicationContext,
  type PostRaceShareView,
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

/** « Et PLUKA ? » (0130) : la participation et le bilan, sous la session du coureur. */
export function plukaFeedbackContext(session: Session): PlukaFeedbackContext {
  const client = createDataClient(session.accessToken);
  return {
    repositories: {
      participantRaces: createParticipationRepositories({ client }).participantRaces,
      postRaceReviews: postRaceReviewRepository({ client }),
    },
    actor: { userId: session.userId },
  };
}

/** Partager son bilan (0129) : le bilan, plus l'édition, les points et son prénom. */
export function postRacePublicationContext(session: Session): PostRacePublicationContext {
  const base = postRaceContext(session);
  const client = createDataClient(session.accessToken);
  return {
    ...base,
    repositories: {
      ...base.repositories,
      postRaceReviews: postRaceReviewRepository({ client }),
      editions: editionRepository({ client }),
      waypoints: raceWaypointRepository({ client }),
      identity: accountIdentityRepository({ client }),
    },
  };
}

export function postRaceSharePath(participantRaceId: string): string {
  return `/courses/${participantRaceId}/apres-course/partager`;
}

/** Ce qu'il faut pour partager son bilan ; la course d'un autre est un 404. */
export async function readPostRaceShare(participantRaceId: string): Promise<PostRaceShareView> {
  const session = await requireSession(postRaceSharePath(participantRaceId));
  try {
    return await getPostRaceShare(postRacePublicationContext(session), { participantRaceId });
  } catch (error) {
    if (error instanceof DomainError && ['not_found', 'validation'].includes(error.code)) {
      notFound();
    }
    throw error;
  }
}

export const SHARE_ERRORS = {
  titre: 'Donne un titre de 3 à 140 caractères à ton retour.',
  conseil: 'Écris ton conseil aux futurs participants, 2 000 caractères au plus.',
  deja: 'Un retour est déjà publié pour cette course.',
  bilan: 'Fais d’abord ton bilan.',
  ferme: 'La Communauté n’est pas ouverte pour l’instant.',
} as const;

export type ShareErrorCode = keyof typeof SHARE_ERRORS;

export function shareError(code: string | undefined): string | null {
  return code !== undefined && code in SHARE_ERRORS ? SHARE_ERRORS[code as ShareErrorCode] : null;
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

export {
  ASSISTANCE_CHOICES,
  choiceLabel,
  choiceLabels,
  FEELING_CHOICES,
  formatChrono,
  HELPED_CHOICES,
  IMPROVE_CHOICES,
  NUTRITION_CHOICES,
  PLAN_CHOICES,
  PLUKA_HELP_CHOICES,
  RESULT_CHOICES,
  type Choice,
} from '@/lib/post-race-labels';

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
    'Le bilan complet fait partie du Race Pass et du Pass Saison : ton accès ne le comprend plus. Rien n’a été enregistré.',
  tot: 'Ton bilan s’ouvrira le jour du départ.',
  long: 'Un de tes textes est trop long.',
  pluka: 'Choisis au moins une réponse avant d’envoyer ton retour à PLUKA.',
  'pluka-long': 'Ton message à PLUKA dépasse 2 000 caractères.',
} as const;

export type PostRaceErrorCode = keyof typeof POST_RACE_ERRORS;

export function postRaceError(code: string | undefined): string | null {
  return code !== undefined && code in POST_RACE_ERRORS
    ? POST_RACE_ERRORS[code as PostRaceErrorCode]
    : null;
}
