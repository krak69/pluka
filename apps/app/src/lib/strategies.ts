import {
  createOutingRepositories,
  strategyTemplateRepository,
  type MyProductRecord,
} from '@pluka/db';
import {
  strategyConditionProposals,
  type OutingPortableSettings,
  type PortableSettings,
  type StrategyEditorContent,
  type StrategyOutingContext,
  type StrategyPayload,
  type StrategyTemplateContext,
} from '@pluka/domain';

import type { PickableProduct } from '@/app/(shell)/courses/[participantRaceId]/plan/nutrition-actions';
import type {
  NutritionGoals,
  StrategyTemplateScope,
} from '@/app/(shell)/courses/[participantRaceId]/plan/nutrition-dialog';
import { nutritionContext, outingNutritionContext } from '@/lib/nutrition';
import { type ConditionsDraft, strategyConditionsDraft } from '@/lib/nutrition-conditions';
import type { Session } from '@/lib/session';
import { createDataClient } from '@/lib/supabase/data';

/**
 * « Mes stratégies » — 04_ENTITLEMENTS §49 ; NUTRITION_ENGINE §71 ;
 * décisions produit du 2026-12-04. Le contexte du domaine, et ce que l'écran
 * dit d'une stratégie : ses valeurs, et l'avant / après d'une application.
 */

export function strategyContext(session: Session): StrategyTemplateContext {
  const nutrition = nutritionContext(session);
  return {
    ...nutrition,
    repositories: {
      ...nutrition.repositories,
      strategyTemplates: strategyTemplateRepository({
        client: createDataClient(session.accessToken),
      }),
    },
  };
}

/** Tester une stratégie gardée sur une sortie : la Nutrition d'une sortie, et la stratégie. */
export function strategyOutingContext(session: Session): StrategyOutingContext {
  const outing = outingNutritionContext(session);
  const client = createDataClient(session.accessToken);
  return {
    ...outing,
    repositories: {
      ...outing.repositories,
      // Le dépôt entier : la liste de ses sorties en plus de leur trace.
      outings: createOutingRepositories({ client }).outings,
      strategyTemplates: strategyTemplateRepository({ client }),
    },
  };
}

export const STRATEGY_PATH = '/bibliotheque/strategies';

/** Ce que dit un refus, revenu en `?erreur=` — jamais le détail technique. */
export const STRATEGY_ERRORS: Readonly<Record<string, string>> = {
  locked: 'Garder et réutiliser une stratégie fait partie du Pass Saison.',
  invalid_state:
    'La Nutrition de cette course n’est pas prête pour ce geste : active-la, ou valide d’abord ta stratégie sur le nouveau Plan.',
  not_found: 'Cette stratégie ou cette course n’est plus disponible.',
  validation: 'Donne-lui un nom de 1 à 80 caractères.',
};

export function applyHref(templateId: string, participantRaceId?: string): string {
  const base = `${STRATEGY_PATH}/${templateId}/appliquer`;
  return participantRaceId === undefined ? base : `${base}?course=${participantRaceId}`;
}

const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });

const CONDITION_LABELS = { hot: 'Chaud', cold: 'Froid', night: 'Nuit' } as const;

export function conditionsLabel(types: readonly ('hot' | 'cold' | 'night')[]): string {
  return types.length === 0 ? 'Aucune' : types.map((type) => CONDITION_LABELS[type]).join(', ');
}

function caffeine(value: number | null): string {
  return value === null || value === 0 ? 'Sans' : `${number.format(value)} mg`;
}

function containers(
  settings: Pick<PortableSettings, 'flaskCount' | 'flaskCapacityMl' | 'bladderMl'>,
) {
  const parts: string[] = [];
  if (settings.flaskCount > 0) {
    parts.push(`${String(settings.flaskCount)} × ${number.format(settings.flaskCapacityMl)} ml`);
  }
  if (settings.bladderMl !== null) parts.push(`poche ${number.format(settings.bladderMl)} ml`);
  return parts.length === 0 ? 'Aucun' : parts.join(' + ');
}

/** Les trois cibles par heure, en chiffres courts : la ligne d'une stratégie. */
export function targetValues(
  targets: StrategyPayload['targets'],
): readonly { readonly value: string; readonly label: string }[] {
  return [
    { value: `${number.format(targets.carbsGPerHour)} g/h`, label: 'glucides' },
    { value: `${number.format(targets.hydrationMlPerHour)} ml/h`, label: 'eau' },
    { value: `${number.format(targets.sodiumMgPerHour)} mg/h`, label: 'sodium' },
    { value: caffeine(targets.caffeineTotalMg), label: 'caféine sur la course' },
  ];
}

/** Ce que garde une stratégie, au-delà des cibles. */
export function strategyDetails(content: StrategyPayload, productCount: number): string {
  return [
    `réserve ${number.format(content.settings.reservePercent)} %`,
    productCount === 0
      ? 'aucun produit'
      : `${String(productCount)} produit${productCount > 1 ? 's' : ''}`,
    `contenants : ${containers(content.containers)}`,
    `conditions : ${conditionsLabel(
      content.conditions.filter((condition) => condition.enabled).map((c) => c.type),
    ).toLowerCase()}`,
  ].join(' · ');
}

export interface ComparisonRow {
  readonly label: string;
  readonly before: string;
  readonly after: string;
  readonly changed: boolean;
}

/** L'avant / après d'une application : une ligne par réglage remplacé. */
export function comparisonRows(
  current: PortableSettings | null,
  next: PortableSettings,
): readonly ComparisonRow[] {
  const rows: [string, (settings: PortableSettings) => string][] = [
    ['Glucides', (s) => `${number.format(s.carbsGPerHour)} g/h`],
    ['Eau', (s) => `${number.format(s.hydrationMlPerHour)} ml/h`],
    ['Sodium', (s) => `${number.format(s.sodiumMgPerHour)} mg/h`],
    ['Caféine sur la course', (s) => caffeine(s.caffeineTotalMg)],
    ['Réserve', (s) => `${number.format(s.reservePercent)} %`],
    ['Produits choisis', (s) => String(s.productCount)],
    ['Contenants', (s) => containers(s)],
    ['Conditions', (s) => conditionsLabel(s.conditions)],
  ];
  return rows.map(([label, format]) => {
    const before = current === null ? '—' : format(current);
    const after = format(next);
    return { label, before, after, changed: before !== after };
  });
}

export function outingApplyHref(templateId: string, outingId?: string): string {
  const base = `${STRATEGY_PATH}/${templateId}/sortie`;
  return outingId === undefined ? base : `${base}?sortie=${outingId}`;
}

/** L'avant / après sur une sortie : ni réserve, ni conditions (00 §19.3). */
export function outingComparisonRows(
  current: OutingPortableSettings | null,
  next: OutingPortableSettings,
): readonly ComparisonRow[] {
  const rows: [string, (settings: OutingPortableSettings) => string][] = [
    ['Glucides', (s) => `${number.format(s.carbsGPerHour)} g/h`],
    ['Eau', (s) => `${number.format(s.hydrationMlPerHour)} ml/h`],
    ['Sodium', (s) => `${number.format(s.sodiumMgPerHour)} mg/h`],
    ['Caféine sur la sortie', (s) => caffeine(s.caffeineTotalMg)],
    ['Produits choisis', (s) => String(s.productCount)],
    ['Contenants', (s) => containers(s)],
  ];
  return rows.map(([label, format]) => {
    const before = current === null ? '—' : format(current);
    const after = format(next);
    return { label, before, after, changed: before !== after };
  });
}

export function keptOn(createdAt: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date(createdAt));
}

/**
 * Les réglages de la modale Nutrition pour une stratégie de la bibliothèque
 * (décisions du 2026-12-05) : ses cibles, ses contenants, son placement, ses
 * conditions sans plages, ses produits encore dans « Mes produits nutrition ».
 */
export function strategyEditorProps(
  content: StrategyEditorContent,
  options: {
    readonly templateId: string | null;
    readonly name: string;
    readonly presentProductIds: readonly string[];
  },
): {
  readonly scope: StrategyTemplateScope;
  readonly initial: NutritionGoals;
  readonly conditions: ConditionsDraft;
  readonly selectedIds: readonly string[];
} {
  const { targets, settings, containers } = content;
  const present = new Set(options.presentProductIds);
  return {
    scope: {
      templateId: options.templateId,
      name: options.name,
      reservePercent: settings.reservePercent,
    },
    initial: {
      ...targets,
      waterSharePercent: settings.waterSharePercent,
      density: settings.density,
      aidBuffer: settings.aidBuffer,
      placementMode: settings.placementMode,
      intervalMinutes: settings.intervalMinutes,
      ...containers,
    },
    conditions: strategyConditionsDraft(
      content.conditions,
      settings.caffeineSpread,
      strategyConditionProposals(targets),
    ),
    selectedIds: content.productIds.filter((id) => present.has(id)),
  };
}

/** « Mes produits nutrition », pour le choix des produits de la modale. */
export function pickableProducts(products: readonly MyProductRecord[]): PickableProduct[] {
  return products.map((product) => ({
    id: product.id,
    name: product.brand === null ? product.name : `${product.brand} ${product.name}`,
    category: product.category,
    carbsG: product.carbsG,
    sodiumMg: product.sodiumMg,
    caffeineMg: product.caffeineMg,
    hydrationMl: product.hydrationMl,
    imageUrl: product.imageUrl,
  }));
}
