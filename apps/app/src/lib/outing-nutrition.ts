import type { OutingNutritionGoals, OutingNutritionView } from '@pluka/domain';

import {
  doses,
  type FlaskLine,
  flaskView,
  grams,
  plannedIntake,
  type PlannedIntakeRow,
  sodium,
  strategyLines,
  volume,
} from '@/lib/nutrition-format';
import { formatDuration } from '@/lib/plan-format';

/**
 * Nutrition d'une sortie, mise en mots côté serveur — 00_PRODUCT_SPEC §19.3 ;
 * prototype, `sortie.isNut` : tes cibles, les moments nutrition, ce que tu
 * emportes. Rien ne se calcule ici : le moteur a tout compté, ce module
 * reprend la mise en forme de la Nutrition d'une course.
 */

export interface TargetCard {
  readonly value: string;
  readonly label: string;
}

/** Un moment de la sortie : le départ, une prise, un point d'eau ou un ravito. */
export interface OutingMoment {
  readonly key: string;
  /** L'heure, ou le temps écoulé quand la sortie n'a pas d'heure de départ. */
  readonly clock: string;
  readonly km: string;
  readonly name: string;
  /** « En montée », « Sur le plat » : pourquoi une prise est là ; nul pour un point. */
  readonly reason: string | null;
  /** Ce qu'il faut prendre : « 1 × Gel 25 ». */
  readonly items: readonly string[];
  /** Sans produit placé, ce que demande le moment : « 25 g · 200 ml · 150 mg ». */
  readonly need: string | null;
  /** Ce qu'il faut faire de chaque flasque, au départ et là où l'on remplit. */
  readonly flasks: readonly FlaskLine[];
  readonly here: string | null;
  readonly alerts: readonly string[];
}

export interface OutingNutritionLines {
  readonly cards: readonly TargetCard[];
  /** « Sur 2 h 00 : 120 g de glucides · 1 L à boire · 1 g de sodium ». */
  readonly totals: string;
  /** « Couverture 92 % » des glucides ; nulle sans produits. */
  readonly coverage: string | null;
  readonly warnings: readonly string[];
  readonly moments: readonly OutingMoment[];
  /**
   * Ce que la stratégie fait réellement consommer, en moyenne horaire et au
   * total, à comparer aux cibles : les produits placés ne tombent jamais pile.
   * Nul sans produits choisis.
   */
  readonly planned: readonly PlannedIntakeRow[] | null;
  /** « À emporter » : les produits, puis les contenants. */
  readonly carry: readonly string[];
  /** « Boisson : 1 dose à préparer avant le départ, 2 doses en sachet à emporter ». */
  readonly doses: string | null;
}

const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

/** Les cibles du coureur, telles qu'il les a fixées (§10) : des cartes, comme le prototype. */
export function outingTargetCards(goals: OutingNutritionGoals): readonly TargetCard[] {
  return [
    ...(goals.carbsGPerHour === null
      ? []
      : [{ value: `${decimal.format(goals.carbsGPerHour)} g/h`, label: 'Glucides' }]),
    ...(goals.hydrationMlPerHour === null
      ? []
      : [{ value: `${String(goals.hydrationMlPerHour)} ml/h`, label: 'Hydratation' }]),
    ...(goals.sodiumMgPerHour === null
      ? []
      : [{ value: `${String(goals.sodiumMgPerHour)} mg/h`, label: 'Sodium' }]),
    ...(goals.caffeineTotalMg === null
      ? []
      : [{ value: `${String(goals.caffeineTotalMg)} mg`, label: 'Caféine, au total' }]),
  ];
}

/** Les contenants portés : « 2 flasques de 500 ml », « Poche à eau de 1,5 l ». */
function containers(goals: OutingNutritionGoals): string[] {
  return [
    ...(goals.flaskCount === 0
      ? []
      : [
          `${goals.flaskCount === 1 ? '1 flasque' : `${String(goals.flaskCount)} flasques`} de ${String(goals.flaskCapacityMl)} ml`,
        ]),
    ...(goals.bladderMl === null
      ? []
      : [`Poche à eau de ${decimal.format(goals.bladderMl / 1000)} l`]),
  ];
}

export function outingNutritionLines(view: OutingNutritionView): OutingNutritionLines | null {
  const result = view.result;
  if (result === null) return null;

  const strategy = strategyLines(result, view.startAt, view.timezone);
  const flasks =
    result.flasks === null ? null : flaskView(result.flasks, result, view.startAt, view.timezone);
  const start = flasks?.stops.find((stop) => !stop.refill);
  const refills = new Map(
    (flasks?.stops ?? []).filter((stop) => stop.refill).map((stop) => [stop.pointId, stop]),
  );

  const moments: OutingMoment[] = [
    ...(start === undefined
      ? []
      : [
          {
            key: start.key,
            clock: start.clock,
            km: start.km,
            name: start.name,
            reason: null,
            items: [],
            need: start.need,
            flasks: start.lines,
            here: start.here,
            alerts: start.alerts,
          },
        ]),
    ...strategy.milestones.flatMap((line): OutingMoment[] => {
      const milestone = result.milestones.find((entry) => entry.stableKey === line.key);
      // L'arrivée ne demande rien de plus, sauf un produit que le moteur y aurait placé.
      if (milestone?.kind === 'finish' && line.items.length === 0) return [];
      const stop = line.pointId === null ? undefined : refills.get(line.pointId);
      const official = milestone?.kind !== 'intake';
      return [
        {
          key: line.key,
          clock: line.clock,
          km: line.km,
          name: line.name,
          reason: official ? null : line.reason,
          items: line.items,
          need: line.items.length === 0 ? line.need : null,
          flasks: stop?.lines ?? [],
          here: stop?.here ?? null,
          alerts: stop?.alerts ?? [],
        },
      ];
    }),
  ];

  const finish = result.sections[result.sections.length - 1]?.endElapsedSeconds ?? 0;
  const products = (view.preparation?.products ?? []).map((product) =>
    product.unit === 'dose'
      ? `${doses(product.total)} de ${product.name}`
      : `${decimal.format(product.total)} × ${product.name}`,
  );

  return {
    cards: outingTargetCards(view.goals),
    totals: `Sur ${formatDuration(finish)} : ${grams(result.totals.carbsG)} de glucides · ${volume(result.totals.hydrationMl)} à boire · ${sodium(result.totals.sodiumMg)} de sodium`,
    coverage: strategy.summary.coverage,
    warnings: [...strategy.summary.warnings, ...(flasks?.warnings ?? [])],
    moments,
    planned: plannedIntake(result),
    carry: [...products, ...containers(view.goals)],
    doses: flasks?.doses ?? null,
  };
}
