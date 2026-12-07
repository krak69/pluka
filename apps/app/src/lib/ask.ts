import { createAskRepositories } from '@pluka/db';
import type { AskUseCaseContext } from '@pluka/domain';

import type { Session } from '@/lib/session';
import { createDataClient } from '@/lib/supabase/data';

/** Demander à PLUKA (0138) : le contexte du domaine, sous la session du coureur. */
export function askContext(session: Session): AskUseCaseContext {
  return {
    repositories: createAskRepositories({ client: createDataClient(session.accessToken) }),
    actor: { userId: session.userId },
  };
}
