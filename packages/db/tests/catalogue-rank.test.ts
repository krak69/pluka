import { describe, expect, it } from 'vitest';

import { rankCatalogue } from '../src/repositories/nutrition.js';

/**
 * Classement de la recherche du catalogue (décisions produit du 2026-12-12) :
 * « na » doit d'abord proposer Näak, puis les mots qui commencent par « na »,
 * puis le reste (« Banane »).
 */

const row = (brand: string | null, name: string, variant: string | null = null) => ({
  brand,
  name,
  variant,
});

describe('rankCatalogue', () => {
  it('met d’abord la marque qui commence par le mot, accents ignorés', () => {
    const rows = [
      row('226ERS', 'High Energy Gel', 'Banane'),
      row('Apurna', 'Boisson Hydratation', 'Citron'),
      row('Torq', 'Gel', 'Nature'),
      row('Näak', 'Boost Gel 30', 'Neutre'),
    ];

    expect(rankCatalogue(rows, ['na']).map((entry) => entry.brand)).toEqual([
      'Näak',
      'Torq',
      '226ERS',
      'Apurna',
    ]);
  });

  it('garde l’ordre de la base à pertinence égale, et sans mot', () => {
    const rows = [row('A', 'Gel citron'), row('B', 'Gel orange')];

    expect(rankCatalogue(rows, ['gel'])).toEqual(rows);
    expect(rankCatalogue(rows, [])).toEqual(rows);
  });

  it('additionne les mots : la fiche qui répond le mieux à tous passe devant', () => {
    const rows = [row('Maurten', 'Gel 100', 'Caf'), row('Näak', 'Gel', 'Café')];

    expect(rankCatalogue(rows, ['naak', 'gel']).map((entry) => entry.brand)).toEqual([
      'Näak',
      'Maurten',
    ]);
  });
});
