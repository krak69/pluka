import type { NutritionResult, OutingNutritionView } from '@pluka/domain';
import { describe, expect, it } from 'vitest';

import { outingNutritionLines, outingTargetCards } from '@/lib/outing-nutrition';

/**
 * Nutrition d'une sortie, mise en mots — 00_PRODUCT_SPEC §19.3 ; prototype
 * `sortie.isNut` : cibles, moments nutrition, à emporter.
 *
 * Une sortie de deux heures : départ, une fontaine à 5 km (une heure et
 * quelques), arrivée à 10 km. Deux flasques de 500 ml, un gel et une boisson.
 */

const FLAT = { carbsGPerHour: 0, hydrationMlPerHour: 0, sodiumMgPerHour: 0 };
const NO_CONDITIONS: NutritionResult['conditions'] = {
  hot: { targets: FLAT, proposal: FLAT, custom: { carbs: false, hydration: false, sodium: false } },
  cold: {
    targets: FLAT,
    proposal: FLAT,
    custom: { carbs: false, hydration: false, sodium: false },
  },
  ranges: [],
  caffeineSpread: 'auto',
  warnings: [],
};

const NEED = { carbsG: 30, sodiumMg: 250, hydrationMl: 250 };
const GEL = {
  productId: 'gel',
  name: 'Gel 25',
  quantity: 1,
  carbsG: 25,
  sodiumMg: 50,
  caffeineMg: 0,
};

function result(): NutritionResult {
  return {
    engineVersion: 'nutrition-1.1.0',
    configVersion: 'nutrition-config-1.0.0',
    inputHash: 'x',
    totals: { carbsG: 120, sodiumMg: 1000, hydrationMl: 1000, caffeineMg: null },
    sections: [
      {
        fromPointId: 'start',
        toPointId: 'fontaine',
        fromName: 'Départ',
        toName: 'Fontaine',
        startElapsedSeconds: 0,
        endElapsedSeconds: 3900,
        startKm: 0,
        endKm: 5,
        needs: { carbsG: 65, sodiumMg: 540, hydrationMl: 540 },
        waterMl: 270,
        drinkMl: 270,
        intakeCount: 1,
      },
      {
        fromPointId: 'fontaine',
        toPointId: 'finish',
        fromName: 'Fontaine',
        toName: 'Arrivée',
        startElapsedSeconds: 3900,
        endElapsedSeconds: 7200,
        startKm: 5,
        endKm: 10,
        needs: { carbsG: 55, sodiumMg: 460, hydrationMl: 460 },
        waterMl: 230,
        drinkMl: 230,
        intakeCount: 1,
      },
    ],
    milestones: [
      {
        stableKey: 'intake:a',
        kind: 'intake',
        pointId: null,
        name: 'Prise',
        elapsedSeconds: 1800,
        distanceKm: 2.4,
        reason: 'climb',
        needSincePrevious: NEED,
      },
      {
        stableKey: 'aid:fontaine',
        kind: 'aid',
        pointId: 'fontaine',
        name: 'Fontaine',
        elapsedSeconds: 3900,
        distanceKm: 5,
        reason: 'aid',
        needSincePrevious: NEED,
      },
      {
        stableKey: 'intake:b',
        kind: 'intake',
        pointId: null,
        name: 'Prise',
        elapsedSeconds: 5600,
        distanceKm: 7.6,
        reason: 'flat',
        needSincePrevious: NEED,
      },
      {
        stableKey: 'finish',
        kind: 'finish',
        pointId: 'finish',
        name: 'Arrivée',
        elapsedSeconds: 7200,
        distanceKm: 10,
        reason: 'finish',
        needSincePrevious: NEED,
      },
    ],
    allocation: {
      items: { 'intake:a': [GEL], 'intake:b': [] },
      drink: null,
      sectionCoverage: [
        { carbs: 0.9, sodium: 0.8 },
        { carbs: 0.95, sodium: 0.85 },
      ],
      totalCoverage: { carbs: 0.92, sodium: 0.82 },
      planned: { carbsG: 110, sodiumMg: 820, caffeineMg: 0 },
      warnings: [],
      customized: [],
    },
    flasks: {
      containers: [
        { id: 'f1', kind: 'flask', index: 1, capacityMl: 500, role: 'water' },
        { id: 'f2', kind: 'flask', index: 2, capacityMl: 500, role: 'drink' },
      ],
      drink: {
        productId: 'drink',
        name: 'Boisson 30',
        doseVolumeMl: 500,
        prepVolumeMl: 500,
        prepDoses: 1,
      },
      stops: [
        {
          pointId: 'start',
          name: 'Départ',
          kind: 'start',
          elapsedSeconds: 0,
          distanceKm: 0,
          untilName: 'Fontaine',
          waterNeedMl: 270,
          drinkNeedMl: 270,
          actions: [
            { containerId: 'f1', kind: 'fill_water', remainingMl: 0, levelMl: 270, doses: 0 },
            { containerId: 'f2', kind: 'prepare_drink', remainingMl: 0, levelMl: 500, doses: 1 },
          ],
          drinkHereMl: 0,
          shortfallMl: 0,
          drinkTopUpWithWaterMl: 0,
          aidDrink: false,
        },
        {
          pointId: 'fontaine',
          name: 'Fontaine',
          kind: 'refill',
          elapsedSeconds: 3900,
          distanceKm: 5,
          untilName: 'Arrivée',
          waterNeedMl: 230,
          drinkNeedMl: 230,
          actions: [
            { containerId: 'f1', kind: 'fill_water', remainingMl: 0, levelMl: 230, doses: 0 },
            { containerId: 'f2', kind: 'keep', remainingMl: 230, levelMl: 230, doses: 0 },
          ],
          drinkHereMl: 0,
          shortfallMl: 0,
          drinkTopUpWithWaterMl: 0,
          aidDrink: false,
        },
      ],
      skippedPointIds: [],
      dosesAtStart: 1,
      dosesToCarry: 0,
      warnings: [],
    },
    conditions: NO_CONDITIONS,
  };
}

function view(overrides: Partial<OutingNutritionView> = {}): OutingNutritionView {
  return {
    state: 'ready',
    goals: {
      carbsGPerHour: 60,
      hydrationMlPerHour: 500,
      sodiumMgPerHour: 500,
      caffeineTotalMg: null,
      waterSharePercent: 50,
      flaskCount: 2,
      flaskCapacityMl: 500,
      bladderMl: null,
      productIds: ['gel', 'drink'],
    },
    goalsFrom: 'outing',
    result: result(),
    preparation: {
      reservePercent: 0,
      points: [],
      products: [
        {
          productId: 'gel',
          name: 'Gel 25',
          unit: 'serving',
          planned: 1,
          reserve: 0,
          total: 1,
          start: 1,
          bag: 0,
          assistance: 0,
          unassigned: 0,
          inFlasks: 0,
        },
        {
          productId: 'drink',
          name: 'Boisson 30',
          unit: 'dose',
          planned: 1,
          reserve: 0,
          total: 1,
          start: 1,
          bag: 0,
          assistance: 0,
          unassigned: 0,
          inFlasks: 1,
        },
      ],
    },
    startAt: null,
    timezone: 'Europe/Paris',
    canEdit: true,
    products: [],
    ...overrides,
  };
}

describe('Nutrition d’une sortie — mise en mots', () => {
  it('montre les cibles du coureur, la caféine seulement quand il en a une', () => {
    expect(outingTargetCards(view().goals)).toEqual([
      { value: '60 g/h', label: 'Glucides' },
      { value: '500 ml/h', label: 'Hydratation' },
      { value: '500 mg/h', label: 'Sodium' },
    ]);
    expect(outingTargetCards({ ...view().goals, caffeineTotalMg: 100 }).at(-1)).toEqual({
      value: '100 mg',
      label: 'Caféine, au total',
    });
  });

  it('dit les moments dans l’ordre : départ et flasques, prises, fontaine', () => {
    const lines = outingNutritionLines(view());

    expect(lines?.moments.map((moment) => [moment.clock, moment.name])).toEqual([
      ['0 min', 'Départ'],
      ['30 min', 'Prise'],
      ['1 h 05', 'Fontaine'],
      ['1 h 33', 'Prise'],
    ]);
    const [start, climb, fontaine, flat] = lines?.moments ?? [];
    expect(start?.flasks.map((line) => line.text)).toEqual([
      'Eau : 270 ml suffisent',
      'Boisson 30 : prépare 500 ml + 1 dose',
    ]);
    expect(climb).toMatchObject({ reason: 'En montée', items: ['1 × Gel 25'], need: null });
    // Un point n'a pas de raison : son nom suffit. On y remplit ses flasques.
    expect(fontaine?.reason).toBeNull();
    expect(fontaine?.flasks.map((line) => line.tone)).toEqual(['act', 'keep']);
    // Sans produit placé, le moment dit ce qu'il demande.
    expect(flat).toMatchObject({ items: [], need: '30 g · 250 ml · 250 mg' });
  });

  it('lit des heures quand la sortie a un départ fixé', () => {
    const lines = outingNutritionLines(view({ startAt: '2026-09-05T05:30:00.000Z' }));

    expect(lines?.moments.map((moment) => moment.clock)).toEqual([
      '07:30',
      '08:00',
      '08:35',
      '09:03',
    ]);
  });

  it('dit ce qu’il faut emporter : produits, doses, contenants', () => {
    const lines = outingNutritionLines(view({ goals: { ...view().goals, bladderMl: 1500 } }));

    expect(lines?.carry).toEqual([
      '1 × Gel 25',
      '1 dose de Boisson 30',
      '2 flasques de 500 ml',
      'Poche à eau de 1,5 l',
    ]);
    expect(lines?.doses).toBe('Boisson 30 : 1 dose à préparer avant le départ');
    expect(lines?.totals).toBe('Sur 2 h 00 : 120 g de glucides · 1 L à boire · 1 g de sodium');
    expect(lines?.coverage).toBe('Couverture 92 %');
  });

  it('dit ce que la stratégie fait vraiment consommer, à côté des cibles', () => {
    // Cibles : 60 g/h et 500 mg/h. Les produits placés donnent 110 g et 820 mg sur 2 h.
    expect(outingNutritionLines(view())?.planned).toEqual([
      { label: 'Glucides', perHour: '55 g/h', total: '110 g' },
      { label: 'Hydratation', perHour: '500 ml/h', total: '1 l' },
      { label: 'Sodium', perHour: '410 mg/h', total: '820 mg' },
      { label: 'Caféine', perHour: 'aucune', total: '0 mg' },
    ]);
  });

  it('ne dit rien de consommé sans produits choisis', () => {
    expect(
      outingNutritionLines(view({ result: { ...result(), allocation: null } }))?.planned,
    ).toBeNull();
  });

  it('se tait tant que rien n’est calculé', () => {
    expect(
      outingNutritionLines(view({ state: 'off', result: null, preparation: null })),
    ).toBeNull();
  });
});
