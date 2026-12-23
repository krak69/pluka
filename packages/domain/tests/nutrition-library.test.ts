import type { MyProductRecord, NutritionProductUsageRecord } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  addLibraryCatalogueProduct,
  createLibraryNutritionProduct,
  DomainError,
  EntitlementError,
  listMyNutritionProducts,
  removeMyNutritionProduct,
  searchLibraryNutritionCatalogue,
  setLibraryNutritionProductVolume,
  setMyNutritionProductFavorite,
  type NutritionLibraryContext,
} from '../src/index.js';
import {
  createFakeEntitlementRepositories,
  entitlementBaseState,
  grantEntitlement,
} from './fixtures/entitlement-repositories.js';
import { participationBaseState, RUNNER_A } from './fixtures/participation-repositories.js';

/**
 * « Mes produits nutrition » — 00_PRODUCT_SPEC §20 ; 04_ENTITLEMENTS §48 ;
 * migration 0122 ; décisions du 2026-12-03.
 *
 * La lire est gratuit ; la modifier depuis la bibliothèque relève du Pass Saison.
 */

const NOW = new Date('2026-05-01T08:00:00.000Z');

function product(overrides: Partial<MyProductRecord> & Pick<MyProductRecord, 'id' | 'name'>) {
  return {
    catalogueProductId: 'cccccccc-0000-4000-8000-0000000000ff',
    brand: null,
    category: 'gel',
    servingLabel: null,
    carbsG: 25,
    sodiumMg: 50,
    caffeineMg: 0,
    hydrationMl: 0,
    imageUrl: null,
    ...overrides,
  } satisfies MyProductRecord;
}

/** Deux fiches du catalogue : la première est déjà dans ses produits (GEL, COFFEE_GEL). */
const CATALOGUE = [
  {
    id: 'cccccccc-0000-4000-8000-0000000000ff',
    brand: 'Näak',
    name: 'Boost Gel Citron',
    productName: 'Boost Gel',
    variant: 'Citron',
    category: 'gel' as const,
    carbsG: 30,
    sodiumMg: 100,
    caffeineMg: 0,
    hydrationMl: 0,
    imageUrl: null,
  },
  {
    id: 'cccccccc-0000-4000-8000-0000000000ee',
    brand: 'Maurten',
    name: 'Gel 100',
    productName: 'Gel 100',
    variant: null,
    category: 'gel' as const,
    carbsG: 25,
    sodiumMg: 0,
    caffeineMg: 0,
    hydrationMl: 0,
    imageUrl: null,
  },
];

const GEL = product({ id: 'cccccccc-0000-4000-8000-000000000001', name: 'Gel citron' });
const COFFEE_GEL = product({
  id: 'cccccccc-0000-4000-8000-000000000002',
  name: 'Gel café',
  brand: 'Näak',
  caffeineMg: 75,
});
const DRINK = product({
  id: 'cccccccc-0000-4000-8000-000000000003',
  name: 'Boisson maison',
  catalogueProductId: null,
  category: 'drink',
  carbsG: 30,
  hydrationMl: 500,
});
const BAR = product({
  id: 'cccccccc-0000-4000-8000-000000000004',
  name: 'Barre amande',
  category: 'bar',
});

const USAGE: readonly NutritionProductUsageRecord[] = [
  { userProductId: DRINK.id, kind: 'race', targetId: 'pr-1', label: 'Les 9 clochers' },
  { userProductId: DRINK.id, kind: 'outing', targetId: 'out-1', label: 'Boucle du Crêt' },
  { userProductId: GEL.id, kind: 'outing', targetId: 'out-1', label: 'Boucle du Crêt' },
];

function setup(options: { plus?: boolean } = {}) {
  const state = entitlementBaseState(participationBaseState());
  if (options.plus === true) grantEntitlement(state, { kind: 'plus', userId: RUNNER_A });

  const products = new Map([GEL, COFFEE_GEL, DRINK, BAR].map((entry) => [entry.id, entry]));
  const favorites = new Set([BAR.id]);
  const calls: string[] = [];

  const context: NutritionLibraryContext = {
    repositories: {
      ...createFakeEntitlementRepositories(state),
      myProducts: {
        list: async (owner) => (owner === RUNNER_A ? [...products.values()] : []),
        searchCatalogue: async (query, filter) => {
          calls.push(filter === undefined ? `search:${query}` : `search:${query}:${filter}`);
          return query === '' ? CATALOGUE : [];
        },
        addFromCatalogue: async (_owner, id) => {
          calls.push(`add:${id}`);
          return 'cccccccc-0000-4000-8000-0000000000aa';
        },
        createCustom: async (_owner, input) => {
          calls.push(`create:${input.name}`);
          return 'cccccccc-0000-4000-8000-0000000000bb';
        },
        setHydration: async (_owner, id, ml) => {
          calls.push(`volume:${id}:${String(ml)}`);
        },
      },
      nutritionLibrary: {
        favoriteIds: async () => [...favorites],
        setFavorite: async (_owner, id, favorite) => {
          calls.push(`favorite:${id}:${String(favorite)}`);
          if (favorite) favorites.add(id);
          else favorites.delete(id);
        },
        usage: async () => USAGE,
        remove: async (id) => {
          calls.push(`remove:${id}`);
          products.delete(id);
        },
      },
    },
    actor: { userId: RUNNER_A },
    now: () => NOW,
  };
  return { context, calls };
}

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return 'aucune';
  } catch (error) {
    if (error instanceof EntitlementError) return 'droit';
    if (error instanceof DomainError) return error.code;
    return `autre:${String(error)}`;
  }
}

describe('Mes produits nutrition — lecture', () => {
  it('se lit sans abonnement : favoris d’abord, puis par nom, avec où sert chaque produit', async () => {
    const { context } = setup();

    const mine = await listMyNutritionProducts(context);

    expect(mine.canEdit).toBe(false);
    expect(mine.total).toBe(4);
    expect(mine.products.map((entry) => entry.name)).toEqual([
      'Barre amande',
      'Boisson maison',
      'Gel citron',
      'Gel café',
    ]);
    expect(mine.products[0]?.favorite).toBe(true);
    const drink = mine.products.find((entry) => entry.id === DRINK.id);
    expect(drink?.personal).toBe(true);
    expect(drink?.usedIn).toEqual([
      { kind: 'race', targetId: 'pr-1', label: 'Les 9 clochers' },
      { kind: 'outing', targetId: 'out-1', label: 'Boucle du Crêt' },
    ]);
    expect(mine.products.find((entry) => entry.id === BAR.id)?.usedIn).toEqual([]);
  });

  it('filtre comme le prototype : solides, boissons, caféinés', async () => {
    const { context } = setup();

    const drinks = await listMyNutritionProducts(context, { filter: 'boissons' });
    const caffeinated = await listMyNutritionProducts(context, { filter: 'cafeines' });

    expect(drinks.products.map((entry) => entry.id)).toEqual([DRINK.id]);
    expect(caffeinated.products.map((entry) => entry.id)).toEqual([COFFEE_GEL.id]);
    expect(drinks.counts).toEqual({ solides: 3, boissons: 1, cafeines: 1 });
    expect(drinks.total).toBe(4);
  });

  it('refuse un filtre inconnu', async () => {
    const { context } = setup();
    expect(await failure(listMyNutritionProducts(context, { filter: 'gels' }))).toBe('validation');
  });
});

describe('Mes produits nutrition — modifier', () => {
  it('sans Pass Saison, rien ne se modifie depuis la bibliothèque', async () => {
    const { context, calls } = setup();

    const attempts = [
      setMyNutritionProductFavorite(context, { userProductId: GEL.id, favorite: true }),
      removeMyNutritionProduct(context, { userProductId: GEL.id }),
      searchLibraryNutritionCatalogue(context, { query: 'maurten' }),
      addLibraryCatalogueProduct(context, { catalogueProductId: COFFEE_GEL.catalogueProductId }),
      createLibraryNutritionProduct(context, {
        brand: null,
        name: 'Gel maison',
        category: 'gel',
        servingLabel: null,
        carbsG: 20,
        sodiumMg: 0,
        caffeineMg: 0,
        hydrationMl: 0,
      }),
      setLibraryNutritionProductVolume(context, { userProductId: DRINK.id, hydrationMl: 500 }),
    ];

    for (const attempt of attempts) expect(await failure(attempt)).toBe('droit');
    expect(calls).toEqual([]);
  });

  it('avec le Pass Saison, met en favori, enrichit et retire', async () => {
    const { context, calls } = setup({ plus: true });

    expect((await listMyNutritionProducts(context)).canEdit).toBe(true);
    await setMyNutritionProductFavorite(context, { userProductId: GEL.id, favorite: true });
    await searchLibraryNutritionCatalogue(context, { query: 'maurten' });
    expect(
      await addLibraryCatalogueProduct(context, {
        catalogueProductId: 'cccccccc-0000-4000-8000-0000000000ee',
      }),
    ).toBe('cccccccc-0000-4000-8000-0000000000aa');
    await setLibraryNutritionProductVolume(context, { userProductId: DRINK.id, hydrationMl: 600 });
    await removeMyNutritionProduct(context, { userProductId: BAR.id });

    expect(calls).toEqual([
      `favorite:${GEL.id}:true`,
      'search:maurten',
      'add:cccccccc-0000-4000-8000-0000000000ee',
      `volume:${DRINK.id}:600`,
      `remove:${BAR.id}`,
    ]);
    const after = await listMyNutritionProducts(context);
    expect(after.products.map((entry) => entry.name)).toEqual([
      'Gel citron',
      'Boisson maison',
      'Gel café',
    ]);
  });

  it('un produit qui n’est pas le sien est introuvable, et rien ne bouge', async () => {
    const { context, calls } = setup({ plus: true });
    const other = 'cccccccc-0000-4000-8000-000000000099';

    expect(await failure(removeMyNutritionProduct(context, { userProductId: other }))).toBe(
      'not_found',
    );
    expect(
      await failure(
        setMyNutritionProductFavorite(context, { userProductId: other, favorite: true }),
      ),
    ).toBe('not_found');
    expect(calls).toEqual([]);
  });
});

describe('Mes produits nutrition — chercher dans le catalogue', () => {
  it('sans texte, rend l’aperçu et dit ce qui est déjà dans ses produits', async () => {
    const { context, calls } = setup({ plus: true });

    const result = await searchLibraryNutritionCatalogue(context, { query: '', filter: 'gel' });

    expect(calls).toEqual(['search::gel']);
    expect(result.limited).toBe(false);
    expect(result.products.map((entry) => [entry.productName, entry.variant, entry.owned])).toEqual(
      [
        ['Boost Gel', 'Citron', true],
        ['Gel 100', null, false],
      ],
    );
  });

  it('refuse une famille inconnue', async () => {
    const { context, calls } = setup({ plus: true });

    await expect(
      searchLibraryNutritionCatalogue(context, { query: 'gel', filter: 'pizza' }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(calls).toEqual([]);
  });
});
