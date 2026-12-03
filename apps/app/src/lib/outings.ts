import {
  createEntitlementRepositories,
  createLibraryRepositories,
  createOutingRepositories,
  createParticipationRepositories,
  createPreparationRepositories,
  createRaceInformationRepositories,
  outingConditionsRepository,
  outingEquipmentRepository,
} from '@pluka/db';
import {
  DomainError,
  getMyOuting,
  getMyOutingPaceNotes,
  getOutingConditions,
  getOutingEquipment,
  getOutingNutrition,
  type OutingConditionsContext,
  type OutingConditionsView,
  type OutingContext,
  type OutingDetail,
  type OutingEquipmentContext,
  type OutingEquipmentView,
  type OutingNutritionView,
  type OutingPaceNote,
} from '@pluka/domain';
import { notFound } from 'next/navigation';
import { cache } from 'react';

import { outingNutritionContext } from '@/lib/nutrition';
import { requireSession, type Session } from '@/lib/session';
import { createDataClient } from '@/lib/supabase/data';

/**
 * Contexte des use cases de « Mes sorties », sous la session du coureur. La RLS
 * borne chaque sortie à son propriétaire (03_PRIVACY_RLS §39) ; le droit de
 * créer ou de modifier (Race Pass, accès offert, PLUKA+) se décide dans le
 * domaine ; le quota s'écrit avec la sortie (0120).
 */
export function outingContext(session: Session): OutingContext {
  const client = createDataClient(session.accessToken);

  return {
    repositories: {
      ...createParticipationRepositories({ client }),
      ...createEntitlementRepositories({ client }),
      ...createOutingRepositories({ client }),
    },
    actor: { userId: session.userId },
    now: () => new Date(),
  };
}

/**
 * Une sortie, lue une fois par requête : le layout (en-tête, onglets) et la
 * page la demandent tous deux.
 */
export const loadOuting = cache(
  async (accessToken: string, userId: string, outingId: string): Promise<OutingDetail> =>
    getMyOuting(outingContext({ accessToken, userId, email: null }), { outingId }),
);

/**
 * La sortie d'une page de `/sorties/[outingId]`. Introuvable — inexistante, ou
 * celle d'un autre —, elle rend un 404, jamais un « interdit »
 * (03_PRIVACY_RLS §120).
 */
export async function readOuting(outingId: string): Promise<OutingDetail> {
  const session = await requireSession(`/sorties/${outingId}`);
  try {
    return await loadOuting(session.accessToken, session.userId, outingId);
  } catch (error) {
    if (
      error instanceof DomainError &&
      (error.code === 'not_found' || error.code === 'validation')
    ) {
      notFound();
    }
    throw error;
  }
}

/**
 * Les PaceNotes d'une sortie, calculées à la lecture. Nulles sans durée ou
 * quand le moteur ne peut pas la répartir : la page n'affiche alors pas la
 * carte. La sortie a déjà été lue par la page : celle d'un autre est un 404.
 */
export async function readOutingPaceNotes(
  outingId: string,
): Promise<readonly OutingPaceNote[] | null> {
  const session = await requireSession(`/sorties/${outingId}/plan`);
  return getMyOutingPaceNotes(outingContext(session), { outingId });
}

/**
 * La Nutrition d'une sortie, calculée à la lecture (00 §19.3, 0121). La
 * sortie a déjà été lue par le layout : celle d'un autre est un 404.
 */
export async function readOutingNutrition(outingId: string): Promise<OutingNutritionView> {
  const session = await requireSession(`/sorties/${outingId}/nutrition`);
  return getOutingNutrition(outingNutritionContext(session), { outingId });
}

/**
 * Le matériel d'une sortie (00 §19.3 bis, 0123), sous la session du coureur.
 * Le matériel de la course liée se lit pour être repris, jamais écrit.
 */
export function outingEquipmentContext(session: Session): OutingEquipmentContext {
  const client = createDataClient(session.accessToken);

  return {
    repositories: {
      ...createEntitlementRepositories({ client }),
      ...createLibraryRepositories({ client }),
      ...createOutingRepositories({ client }),
      outingEquipment: outingEquipmentRepository({ client }),
      preparation: createPreparationRepositories({ client }).preparation,
      publishedFacts: createRaceInformationRepositories({ client }).publishedFacts,
    },
    actor: { userId: session.userId },
    now: () => new Date(),
  };
}

/** Le matériel d'une sortie. La sortie a déjà été lue par le layout : celle d'un autre est un 404. */
export async function readOutingEquipment(outingId: string): Promise<OutingEquipmentView> {
  const session = await requireSession(`/sorties/${outingId}/materiel`);
  return getOutingEquipment(outingEquipmentContext(session), { outingId });
}

/**
 * Les Conditions d'une sortie (0124), sous la session du coureur : la RLS ne
 * lui ouvre que ses runs ; la fenêtre J-14 et le droit se décident dans le
 * domaine.
 */
export function outingConditionsContext(session: Session): OutingConditionsContext {
  const client = createDataClient(session.accessToken);
  return {
    repositories: {
      ...createEntitlementRepositories({ client }),
      ...createOutingRepositories({ client }),
      outingConditions: outingConditionsRepository({ client }),
    },
    actor: { userId: session.userId },
    now: () => new Date(),
  };
}

export async function readOutingConditions(outingId: string): Promise<OutingConditionsView> {
  const session = await requireSession(`/sorties/${outingId}`);
  try {
    return await getOutingConditions(outingConditionsContext(session), { outingId });
  } catch (error) {
    // Lue avec la sortie : celle d'un autre est un 404, comme la sortie elle-même.
    if (
      error instanceof DomainError &&
      (error.code === 'not_found' || error.code === 'validation')
    ) {
      notFound();
    }
    throw error;
  }
}
