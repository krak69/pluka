import { appFeedbackRepository } from '@pluka/db';
import type { AppFeedbackContext } from '@pluka/domain';

import type { Session } from '@/lib/session';
import { createDataClient } from '@/lib/supabase/data';

/** Contexte du retour bêta (0155) : la base lit l'adresse du compte de la session. */
export function feedbackContext(session: Session): AppFeedbackContext {
  return {
    repositories: {
      appFeedback: appFeedbackRepository({ client: createDataClient(session.accessToken) }),
    },
  };
}
