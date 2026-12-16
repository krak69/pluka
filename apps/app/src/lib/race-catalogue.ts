import { raceCatalogueRepository } from '@pluka/db';
import type { RaceCatalogueContext } from '@pluka/domain';

import type { Session } from '@/lib/session';
import { createDataClient } from '@/lib/supabase/data';

/**
 * Contexte du catalogue des courses (0166). Le jeton de la session porte le
 * compte : la base décide de ce qu'il lit et de ce qu'il peut demander.
 */
export function raceCatalogueContext(session: Session): RaceCatalogueContext {
  return {
    repositories: {
      raceCatalogue: raceCatalogueRepository({ client: createDataClient(session.accessToken) }),
    },
  };
}
