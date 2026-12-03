import { describe, expect, it } from 'vitest';

import { myProductsRepository, type PlukaClient } from '../src/index.js';

/**
 * « Mes produits nutrition » — la banque du coureur (0122). Un produit du
 * catalogue garde la photo de sa fiche, pour qu'on le reconnaisse au moment de
 * le choisir ; un produit personnel n'en a pas.
 */

function fakeClient(rows: unknown): { client: PlukaClient; calls: string[] } {
  const calls: string[] = [];
  const answer = Promise.resolve({ data: rows, error: null });
  const builder: Record<string, unknown> = {
    select: (columns: string) => {
      calls.push(`select:${columns}`);
      return builder;
    },
    eq: (column: string, value: unknown) => {
      calls.push(`eq:${column}=${String(value)}`);
      return builder;
    },
    order: (column: string) => {
      calls.push(`order:${column}`);
      return builder;
    },
    then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      answer.then(resolve, reject),
  };
  const client = {
    from: (table: string) => {
      calls.push(`from:${table}`);
      return builder;
    },
  } as unknown as PlukaClient;
  return { client, calls };
}

const CUSTOM_NONE = {
  custom_brand: null,
  custom_name: null,
  custom_serving_label: null,
  custom_carbs_g: null,
  custom_sodium_mg: null,
  custom_caffeine_mg: null,
  custom_hydration_ml: null,
  custom_category: null,
};

describe('Mes produits nutrition — lecture', () => {
  it('un produit du catalogue porte la photo de sa fiche ; un produit personnel, aucune', async () => {
    const { client, calls } = fakeClient([
      {
        id: 'up-1',
        nutrition_product_id: 'np-1',
        ...CUSTOM_NONE,
        nutrition_products: {
          brand: 'Näak',
          name: 'Ultra Energy Gel',
          variant: 'Sel de mer',
          category: 'gel',
          serving_label: '1 gel',
          carbs_g: 25,
          sodium_mg: 200,
          caffeine_mg: 0,
          hydration_ml: 0,
          image_url: 'https://eu.naak.com/gel.png',
        },
      },
      {
        id: 'up-2',
        nutrition_product_id: null,
        ...CUSTOM_NONE,
        custom_name: 'Compote maison',
        custom_category: 'puree',
        custom_carbs_g: 20,
        nutrition_products: null,
      },
    ]);

    const products = await myProductsRepository({ client }).list('user-1');

    expect(calls[1]).toContain('nutrition_products(');
    expect(calls[1]).toContain('image_url');
    expect(products.map((product) => [product.name, product.imageUrl])).toEqual([
      ['Ultra Energy Gel Sel de mer', 'https://eu.naak.com/gel.png'],
      ['Compote maison', null],
    ]);
  });
});
