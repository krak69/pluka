import { z } from 'zod';

import {
  CATALOGUE_FILTERS,
  CATALOGUE_SEARCH_LIMIT,
  type CatalogueFilter,
  type CatalogueProductRecord,
  type MyProductsRepository,
} from '@pluka/db';

/**
 * Recherche dans le catalogue validé de PLUKA, pour enrichir « Mes produits
 * nutrition » (NUTRITION_ENGINE §26 ; décisions produit du 2026-12-12).
 *
 * Commune à la Nutrition d'une course, d'une sortie et à la bibliothèque : le
 * droit se vérifie dans chaque use case, la recherche est la même. Sans texte,
 * elle rend un aperçu du catalogue ; un filtre la borne à une famille. Chaque
 * fiche dit si le coureur l'a déjà dans ses produits.
 */

export { CATALOGUE_FILTERS, type CatalogueFilter };

/** Les champs d'une recherche : le texte (vide pour l'aperçu) et une famille. */
export const catalogueSearchFields = {
  query: z.string().max(80),
  filter: z.enum(CATALOGUE_FILTERS).optional(),
};

export interface CatalogueSearchProduct extends CatalogueProductRecord {
  /** Déjà dans « Mes produits nutrition ». */
  readonly owned: boolean;
}

export interface CatalogueSearchResult {
  readonly products: readonly CatalogueSearchProduct[];
  /** La limite est atteinte : il y en a peut-être d'autres, à préciser. */
  readonly limited: boolean;
}

export async function searchCatalogueForRunner(
  repository: MyProductsRepository,
  userId: string,
  query: string,
  filter: CatalogueFilter | undefined,
): Promise<CatalogueSearchResult> {
  const [rows, mine] = await Promise.all([
    repository.searchCatalogue(query, filter),
    repository.list(userId),
  ]);
  const owned = new Set(
    mine.map((product) => product.catalogueProductId).filter((id) => id !== null),
  );
  return {
    products: rows.map((row) => ({ ...row, owned: owned.has(row.id) })),
    limited: rows.length >= CATALOGUE_SEARCH_LIMIT,
  };
}
