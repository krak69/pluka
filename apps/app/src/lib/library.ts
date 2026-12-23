import {
  createBagRepositories,
  createBagTemplateRepositories,
  createEntitlementRepositories,
  createLibraryRepositories,
  myProductsRepository,
  nutritionLibraryRepository,
} from '@pluka/db';
import type { BagTemplatesContext, LibraryContext, NutritionLibraryContext } from '@pluka/domain';

import type { Session } from '@/lib/session';
import { createDataClient } from '@/lib/supabase/data';

/**
 * Contexte des use cases de la bibliothèque, sous la session du coureur. Le
 * droit d'écrire (Pass Saison, `library.edit`) est résolu par le domaine ; la RLS
 * borne chaque modèle à son propriétaire (0005).
 */
export function libraryContext(session: Session): LibraryContext {
  const client = createDataClient(session.accessToken);

  return {
    repositories: {
      ...createLibraryRepositories({ client }),
      ...createEntitlementRepositories({ client }),
    },
    actor: { userId: session.userId },
    now: () => new Date(),
  };
}

/**
 * « Mes produits nutrition » (0122) : la banque où puise la Nutrition d'une
 * course ou d'une sortie. Lire est gratuit ; la modifier depuis la
 * bibliothèque relève du Pass Saison, résolu par le domaine.
 */
export function nutritionLibraryContext(session: Session): NutritionLibraryContext {
  const client = createDataClient(session.accessToken);

  return {
    repositories: {
      ...createEntitlementRepositories({ client }),
      myProducts: myProductsRepository({ client }),
      nutritionLibrary: nutritionLibraryRepository({ client }),
    },
    actor: { userId: session.userId },
    now: () => new Date(),
  };
}

/**
 * Modèles de sacs (0147). Lire est gratuit ; créer, modifier, retirer et
 * garder un sac de course comme modèle relève du Pass Saison, résolu par le domaine. Les
 * sacs de course servent à « Garder comme modèle » ; la RLS les borne au coureur.
 */
export function bagTemplatesContext(session: Session): BagTemplatesContext {
  const client = createDataClient(session.accessToken);

  return {
    repositories: {
      ...createEntitlementRepositories({ client }),
      ...createBagTemplateRepositories({ client }),
      ...createBagRepositories({ client }),
    },
    actor: { userId: session.userId },
    now: () => new Date(),
  };
}
