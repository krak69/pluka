import { z } from 'zod';

import type {
  EntitlementRepositories,
  MyProductRecord,
  MyProductsRepository,
  NutritionLibraryRepository,
} from '@pluka/db';

import type { Actor } from '../authorization/organization-role.js';
import type { Capability } from '../entitlements/capabilities.js';
import { can } from '../entitlements/resolver.js';
import { authorizeCapability, resolveEntitlements } from '../entitlements/use-cases.js';
import { notFoundError, parseCommand } from '../errors.js';
import { searchCatalogueForRunner } from '../nutrition/catalogue-search.js';
import {
  addFromCatalogueCommand,
  createProductCommand,
  searchQuery,
  volumeCommand,
} from '../nutrition/strategy.js';

/**
 * « Mes produits nutrition » — 00_PRODUCT_SPEC §20 ; 04_ENTITLEMENTS §48 ;
 * migrations 0104, 0122 ; décisions produit du 2026-12-03.
 *
 * La banque de produits du coureur, celle où la Nutrition d'une course ou
 * d'une sortie puise et range ses produits. La bibliothèque la montre — filtres
 * du prototype, favoris en premier, où sert chaque produit — et permet de
 * l'enrichir et de la ranger.
 *
 * Comme « Mon matériel » : la lire est gratuit (un Pass Saison expiré garde ses
 * produits), la modifier depuis la bibliothèque relève du Pass Saison (`library.edit`).
 * Un Race Pass ajoute toujours ses produits depuis la Nutrition de sa course.
 */

export interface NutritionLibraryContext {
  readonly repositories: EntitlementRepositories & {
    readonly myProducts: MyProductsRepository;
    readonly nutritionLibrary: NutritionLibraryRepository;
  };
  readonly actor: Actor;
  readonly now: () => Date;
  readonly disabledCapabilities?: ReadonlySet<Capability>;
}

/** Les filtres du prototype (`prodFilters`) : Tous, Solides, Boissons, Caféinés. */
export const NUTRITION_PRODUCT_FILTERS = ['solides', 'boissons', 'cafeines'] as const;
export type NutritionProductFilter = (typeof NUTRITION_PRODUCT_FILTERS)[number];

/** Une stratégie activée qui utilise le produit. */
export interface NutritionProductUse {
  readonly kind: 'race' | 'outing';
  /** La participation, ou la sortie. */
  readonly targetId: string;
  readonly label: string;
}

export interface MyNutritionProduct extends MyProductRecord {
  readonly favorite: boolean;
  /** Créé par le coureur, hors du catalogue PLUKA. */
  readonly personal: boolean;
  readonly usedIn: readonly NutritionProductUse[];
}

export interface MyNutritionProducts {
  /** Les produits retenus par le filtre : favoris d'abord, puis par nom. */
  readonly products: readonly MyNutritionProduct[];
  /** Le nombre de produits de chaque filtre, sur toute la banque. */
  readonly counts: Readonly<Record<NutritionProductFilter, number>>;
  readonly total: number;
  /** Peut ajouter, créer, mettre en favori et retirer (Pass Saison). */
  readonly canEdit: boolean;
}

export function matchesNutritionFilter(
  product: Pick<MyProductRecord, 'category' | 'caffeineMg'>,
  filter: NutritionProductFilter,
): boolean {
  switch (filter) {
    case 'boissons':
      return product.category === 'drink';
    case 'solides':
      return product.category !== 'drink';
    case 'cafeines':
      return product.caffeineMg > 0;
  }
}

const listQuery = z.object({ filter: z.enum(NUTRITION_PRODUCT_FILTERS).optional() }).strict();
const favoriteCommand = z.object({ userProductId: z.uuid(), favorite: z.boolean() }).strict();
const removeCommand = z.object({ userProductId: z.uuid() }).strict();

// Les mêmes saisies que dans la Nutrition d'une course, sans la course.
const librarySearchQuery = searchQuery.omit({ participantRaceId: true });
const libraryAddCommand = addFromCatalogueCommand.omit({ participantRaceId: true });
const libraryCreateCommand = createProductCommand.omit({ participantRaceId: true });
const libraryVolumeCommand = volumeCommand.omit({ participantRaceId: true });

function serviceContext(context: NutritionLibraryContext) {
  return {
    repositories: context.repositories,
    actor: context.actor,
    now: context.now,
    ...(context.disabledCapabilities === undefined
      ? {}
      : { disabledCapabilities: context.disabledCapabilities }),
  };
}

async function authorizeLibraryEdit(context: NutritionLibraryContext): Promise<void> {
  await authorizeCapability(serviceContext(context), { capability: 'library.edit' });
}

/** La RLS ne rend que ses propres produits : celui d'un autre est introuvable. */
async function ensureOwnProduct(
  context: NutritionLibraryContext,
  userProductId: string,
  useCase: string,
): Promise<void> {
  const mine = await context.repositories.myProducts.list(context.actor.userId);
  if (!mine.some((product) => product.id === userProductId))
    throw notFoundError(useCase, 'produit');
}

function displayName(product: Pick<MyProductRecord, 'brand' | 'name'>): string {
  return product.brand === null ? product.name : `${product.brand} ${product.name}`;
}

/** Sa banque de produits, filtrée. Gratuit. */
export async function listMyNutritionProducts(
  context: NutritionLibraryContext,
  input: unknown = {},
): Promise<MyNutritionProducts> {
  const query = parseCommand(listQuery, input, 'listMyNutritionProducts');
  const userId = context.actor.userId;
  const [records, favorites, usage, entitlements] = await Promise.all([
    context.repositories.myProducts.list(userId),
    context.repositories.nutritionLibrary.favoriteIds(userId),
    context.repositories.nutritionLibrary.usage(),
    resolveEntitlements(serviceContext(context), {}),
  ]);

  const favorite = new Set(favorites);
  const uses = new Map<string, NutritionProductUse[]>();
  for (const use of usage) {
    const list = uses.get(use.userProductId) ?? [];
    list.push({ kind: use.kind, targetId: use.targetId, label: use.label });
    uses.set(use.userProductId, list);
  }

  const products = records
    .filter((record) => query.filter === undefined || matchesNutritionFilter(record, query.filter))
    .map((record) => ({
      ...record,
      favorite: favorite.has(record.id),
      personal: record.catalogueProductId === null,
      usedIn: uses.get(record.id) ?? [],
    }))
    .sort(
      (left, right) =>
        Number(right.favorite) - Number(left.favorite) ||
        displayName(left).localeCompare(displayName(right), 'fr'),
    );

  const count = (filter: NutritionProductFilter) =>
    records.filter((record) => matchesNutritionFilter(record, filter)).length;

  return {
    products,
    counts: { solides: count('solides'), boissons: count('boissons'), cafeines: count('cafeines') },
    total: records.length,
    canEdit: can(entitlements, 'library.edit').allowed,
  };
}

export async function setMyNutritionProductFavorite(
  context: NutritionLibraryContext,
  input: unknown,
): Promise<void> {
  const useCase = 'setMyNutritionProductFavorite';
  const command = parseCommand(favoriteCommand, input, useCase);
  await authorizeLibraryEdit(context);
  await ensureOwnProduct(context, command.userProductId, useCase);
  await context.repositories.nutritionLibrary.setFavorite(
    context.actor.userId,
    command.userProductId,
    command.favorite,
  );
}

/**
 * Retire un produit de sa banque. Ses stratégies le perdent et se recalculent
 * sans lui ; la page a nommé celles qui l'utilisaient avant de confirmer.
 */
export async function removeMyNutritionProduct(
  context: NutritionLibraryContext,
  input: unknown,
): Promise<void> {
  const useCase = 'removeMyNutritionProduct';
  const command = parseCommand(removeCommand, input, useCase);
  await authorizeLibraryEdit(context);
  await ensureOwnProduct(context, command.userProductId, useCase);
  await context.repositories.nutritionLibrary.remove(command.userProductId);
}

/** Le catalogue validé de PLUKA, pour enrichir sa banque. */
export async function searchLibraryNutritionCatalogue(
  context: NutritionLibraryContext,
  input: unknown,
) {
  const command = parseCommand(librarySearchQuery, input, 'searchLibraryNutritionCatalogue');
  await authorizeLibraryEdit(context);
  return searchCatalogueForRunner(
    context.repositories.myProducts,
    context.actor.userId,
    command.query,
    command.filter,
  );
}

/** Ajoute un produit du catalogue ; déjà présent, rend celui qu'il a. */
export async function addLibraryCatalogueProduct(
  context: NutritionLibraryContext,
  input: unknown,
): Promise<string> {
  const command = parseCommand(libraryAddCommand, input, 'addLibraryCatalogueProduct');
  await authorizeLibraryEdit(context);
  return context.repositories.myProducts.addFromCatalogue(
    context.actor.userId,
    command.catalogueProductId,
  );
}

/** Crée un produit personnel ; rend son identifiant. */
export async function createLibraryNutritionProduct(
  context: NutritionLibraryContext,
  input: unknown,
): Promise<string> {
  const command = parseCommand(libraryCreateCommand, input, 'createLibraryNutritionProduct');
  await authorizeLibraryEdit(context);
  return context.repositories.myProducts.createCustom(context.actor.userId, {
    brand: command.brand,
    name: command.name,
    category: command.category,
    servingLabel: command.servingLabel,
    carbsG: command.carbsG,
    sodiumMg: command.sodiumMg,
    caffeineMg: command.caffeineMg,
    hydrationMl: command.hydrationMl,
  });
}

/** Le volume de dilution d'une boisson en poudre (NUTRITION_ENGINE §29). */
export async function setLibraryNutritionProductVolume(
  context: NutritionLibraryContext,
  input: unknown,
): Promise<void> {
  const useCase = 'setLibraryNutritionProductVolume';
  const command = parseCommand(libraryVolumeCommand, input, useCase);
  await authorizeLibraryEdit(context);
  await ensureOwnProduct(context, command.userProductId, useCase);
  await context.repositories.myProducts.setHydration(
    context.actor.userId,
    command.userProductId,
    command.hydrationMl,
  );
}
