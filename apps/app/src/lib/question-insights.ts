import { createQuestionInsightsRepositories } from '@pluka/db';
import type { QuestionInsightsContext } from '@pluka/domain';

import type { Session } from '@/lib/session';
import { createDataClient } from '@/lib/supabase/data';

/** Questions participants agrégées (0139) : le contexte, sous la session du membre. */
export function questionInsightsContext(session: Session): QuestionInsightsContext {
  return {
    repositories: createQuestionInsightsRepositories({
      client: createDataClient(session.accessToken),
    }),
  };
}
