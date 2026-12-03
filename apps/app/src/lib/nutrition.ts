import {
  aidNoteRepository,
  aidStationRepository,
  createAssistanceRepositories,
  createBagRepositories,
  createEntitlementRepositories,
  createNutritionRepositories,
  createOutingRepositories,
  outingNutritionRepository,
} from '@pluka/db';
import type { NutritionContext, OutingNutritionContext } from '@pluka/domain';

import type { Session } from '@/lib/session';
import { createDataClient } from '@/lib/supabase/data';

/**
 * Contexte de la Nutrition, sous la session du coureur. Le droit (lecture
 * gratuite, cibles au Race Pass) se résout dans le domaine (04 §44) ; la base
 * vérifie la propriété (0005, 0102).
 */
export function nutritionContext(session: Session): NutritionContext {
  const client = createDataClient(session.accessToken);

  return {
    repositories: {
      ...createNutritionRepositories({ client }),
      ...createEntitlementRepositories({ client }),
      // « À préparer » lit les sacs et les rendez-vous, sans les écrire (§53).
      bags: createBagRepositories({ client }).bags,
      assistance: createAssistanceRepositories({ client }).assistance,
      // Ce que proposent les ravitaillements, et la note du coureur (0110).
      aidStations: aidStationRepository({ client }),
      aidNotes: aidNoteRepository({ client }),
    },
    actor: { userId: session.userId },
    now: () => new Date(),
  };
}

/**
 * Contexte de la Nutrition d'une sortie (00 §19.3, 0121). Le droit de la
 * régler est celui de modifier la sortie, résolu dans le domaine ; la base
 * vérifie la propriété de la sortie et des produits. La stratégie de la course
 * liée n'est que lue, pour pré-remplir.
 */
export function outingNutritionContext(session: Session): OutingNutritionContext {
  const client = createDataClient(session.accessToken);
  const nutrition = createNutritionRepositories({ client });

  return {
    repositories: {
      ...createEntitlementRepositories({ client }),
      ...createOutingRepositories({ client }),
      outingNutrition: outingNutritionRepository({ client }),
      nutrition: nutrition.nutrition,
      myProducts: nutrition.myProducts,
    },
    actor: { userId: session.userId },
    now: () => new Date(),
  };
}
