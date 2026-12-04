import type { PortableSettings, StrategyPayload } from '@pluka/domain';
import { describe, expect, it } from 'vitest';

import {
  applyHref,
  comparisonRows,
  outingApplyHref,
  outingComparisonRows,
  strategyDetails,
  targetValues,
} from '@/lib/strategies';

/**
 * « Mes stratégies » — 04_ENTITLEMENTS §49 ; NUTRITION_ENGINE §71 ;
 * décisions produit du 2026-12-04. Ce que l'écran dit d'une stratégie.
 */

const CONTENT: StrategyPayload = {
  version: 1,
  source: null,
  targets: {
    carbsGPerHour: 75,
    hydrationMlPerHour: 550,
    sodiumMgPerHour: 500,
    caffeineTotalMg: null,
  },
  settings: {
    waterSharePercent: 40,
    density: 'auto',
    aidBuffer: true,
    placementMode: 'smart',
    intervalMinutes: null,
    reservePercent: 20,
    caffeineSpread: 'auto',
  },
  productIds: [],
  containers: { flaskCount: 2, flaskCapacityMl: 500, bladderMl: 1500 },
  conditions: [
    {
      type: 'hot',
      enabled: true,
      carbsGPerHour: null,
      hydrationMlPerHour: 750,
      sodiumMgPerHour: null,
    },
    {
      type: 'night',
      enabled: false,
      carbsGPerHour: null,
      hydrationMlPerHour: null,
      sodiumMgPerHour: null,
    },
  ],
};

const NEXT: PortableSettings = {
  carbsGPerHour: 75,
  hydrationMlPerHour: 550,
  sodiumMgPerHour: 500,
  caffeineTotalMg: 200,
  reservePercent: 20,
  productCount: 2,
  flaskCount: 2,
  flaskCapacityMl: 500,
  bladderMl: null,
  conditions: ['hot'],
};

describe('une stratégie gardée', () => {
  it('ses cibles par heure, et sa caféine sur la course', () => {
    expect(targetValues(CONTENT.targets).map((item) => item.value)).toEqual([
      '75 g/h',
      '550 ml/h',
      '500 mg/h',
      'Sans',
    ]);
  });

  it('ce qu’elle garde d’autre ; une condition désactivée ne compte pas', () => {
    expect(strategyDetails(CONTENT, 1)).toBe(
      'réserve 20 % · 1 produit · contenants : 2 × 500 ml + poche 1 500 ml · conditions : chaud',
    );
  });

  it('le lien d’application, avec ou sans course choisie', () => {
    expect(applyHref('t-1')).toBe('/bibliotheque/strategies/t-1/appliquer');
    expect(applyHref('t-1', 'pr-1')).toBe('/bibliotheque/strategies/t-1/appliquer?course=pr-1');
  });
});

describe('l’avant / après', () => {
  it('sans Nutrition sur la course : tout est nouveau', () => {
    const rows = comparisonRows(null, NEXT);
    expect(rows.every((row) => row.before === '—' && row.changed)).toBe(true);
  });

  it('ne marque que ce qui change', () => {
    const rows = comparisonRows({ ...NEXT, carbsGPerHour: 60, conditions: [] }, NEXT);
    expect(
      rows.filter((row) => row.changed).map((row) => [row.label, row.before, row.after]),
    ).toEqual([
      ['Glucides', '60 g/h', '75 g/h'],
      ['Conditions', 'Aucune', 'Chaud'],
    ]);
  });
});

describe('tester sur une sortie (00 §19.3)', () => {
  const OUTING = {
    carbsGPerHour: 75,
    hydrationMlPerHour: 550,
    sodiumMgPerHour: 500,
    caffeineTotalMg: null,
    productCount: 1,
    flaskCount: 2,
    flaskCapacityMl: 500,
    bladderMl: null,
  };

  it('ni réserve ni conditions : une sortie n’en a pas', () => {
    expect(outingComparisonRows(null, OUTING).map((row) => row.label)).toEqual([
      'Glucides',
      'Eau',
      'Sodium',
      'Caféine sur la sortie',
      'Produits choisis',
      'Contenants',
    ]);
  });

  it('ne marque que ce qui change', () => {
    const rows = outingComparisonRows({ ...OUTING, sodiumMgPerHour: 300 }, OUTING);
    expect(rows.filter((row) => row.changed).map((row) => row.label)).toEqual(['Sodium']);
  });

  it('le lien, avec ou sans sortie choisie', () => {
    expect(outingApplyHref('t-1')).toBe('/bibliotheque/strategies/t-1/sortie');
    expect(outingApplyHref('t-1', 'o-1')).toBe('/bibliotheque/strategies/t-1/sortie?sortie=o-1');
  });
});
