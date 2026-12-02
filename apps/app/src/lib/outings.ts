import {
  createEntitlementRepositories,
  createOutingRepositories,
  createParticipationRepositories,
} from '@pluka/db';
import { DomainError, getMyOuting, type OutingContext, type OutingDetail } from '@pluka/domain';
import { notFound } from 'next/navigation';
import { cache } from 'react';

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
