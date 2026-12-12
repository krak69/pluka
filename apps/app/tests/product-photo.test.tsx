import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { ProductsStep } from '@/app/(shell)/courses/[participantRaceId]/plan/nutrition-products-step';
import { ProductPhoto } from '@/components/product-photo';

/**
 * La photo d'un produit nutrition (demande du 2026-12-03) : reconnaître ses
 * produits d'un coup d'œil au moment de les choisir.
 */
vi.mock('@/app/(shell)/courses/[participantRaceId]/plan/nutrition-actions', () => {
  const noop = async () => ({});
  return {
    searchCatalogueAction: async () => ({ products: [], limited: false }),
    addCatalogueProductAction: noop,
    createProductAction: noop,
    setProductVolumeAction: noop,
  };
});

const PHOTO = 'https://eu.naak.com/gel.png';

describe('la photo d’un produit', () => {
  it('vient de la fiche, sans adresse de page envoyée à la marque, décorative', () => {
    const markup = renderToStaticMarkup(<ProductPhoto url={PHOTO} />);
    expect(markup).toContain(`src="${PHOTO}"`);
    expect(markup).toContain('referrerPolicy="no-referrer"');
    expect(markup).toContain('alt=""');
    expect(markup).toContain('aria-hidden="true"');
    expect(markup).not.toContain('nu-photo-empty');
  });

  it('sans photo, une case neutre plutôt qu’une image cassée', () => {
    const markup = renderToStaticMarkup(<ProductPhoto url={null} />);
    expect(markup).not.toContain('<img');
    expect(markup).toContain('nu-photo-empty');
  });

  it('accompagne chaque produit de la liste où l’on choisit, à côté de son nom', () => {
    const markup = renderToStaticMarkup(
      <ProductsStep
        scope={{ participantRaceId: 'pr-1' }}
        products={[
          {
            id: 'p1',
            name: 'Näak Ultra Energy Gel',
            category: 'gel',
            carbsG: 25,
            sodiumMg: 200,
            caffeineMg: 0,
            hydrationMl: 0,
            imageUrl: PHOTO,
          },
          {
            id: 'p2',
            name: 'Compote maison',
            category: 'puree',
            carbsG: 20,
            sodiumMg: 0,
            caffeineMg: 0,
            hydrationMl: 0,
            imageUrl: null,
          },
        ]}
        onProducts={() => undefined}
        selectedIds={['p1']}
      />,
    );

    const picks = markup.split('class="nu-pick"').slice(1);
    expect(picks).toHaveLength(2);
    expect(picks[0]).toContain(`src="${PHOTO}"`);
    expect(picks[0]).toContain('Näak Ultra Energy Gel');
    expect(picks[1]).toContain('nu-photo-empty');
    expect(picks[1]).toContain('Compote maison');
  });
});
