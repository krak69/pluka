import { z } from 'zod';

import type { OutingRecord, OutingRepository, StrategyTemplateRepository } from '@pluka/db';

import { can } from '../entitlements/resolver.js';
import { authorizeCapability, resolveEntitlements } from '../entitlements/use-cases.js';
import { parseCommand } from '../errors.js';
import {
  outingNutritionReadiness,
  saveOutingNutrition,
  type OutingNutritionContext,
} from '../nutrition/outing.js';
import { strategyOf, type StrategyTemplateView } from './strategy-templates.js';

/**
 * Tester une stratégie gardée sur une sortie — 00_PRODUCT_SPEC §19.3, §19.5,
 * §20 ; 04_ENTITLEMENTS §49 ; NUTRITION_ENGINE §70, §71 ; décisions produit
 * du 2026-12-04.
 *
 * La Nutrition d'une sortie est plus légère que celle d'une course (§19.3) :
 * elle prend d'une stratégie gardée ses cibles, sa caféine, sa part d'eau, ses
 * produits et ses contenants. Réserve, placement et conditions n'existent pas
 * sur une sortie : ils restent dans la stratégie.
 *
 * Appliquer est une copie, confirmée après un avant / après, qui passe par le
 * réglage à la main (`saveOutingNutrition`) : même droit de modifier la
 * sortie, même calcul. Appliquer une stratégie gardée relève du Pass Saison
 * (`strategy.reuse`), comme pour une course. Le retour d'une sortie test
 * compare toujours la sortie à sa course liée (0125) : rien ne change là.
 */

export interface StrategyOutingContext extends OutingNutritionContext {
  readonly repositories: OutingNutritionContext['repositories'] & {
    readonly outings: Pick<
      OutingRepository,
      'findById' | 'listPoints' | 'readTrack' | 'listByUser'
    >;
    readonly strategyTemplates: StrategyTemplateRepository;
  };
}

/** Ce qu'une sortie a, ou aurait, dans l'avant / après. */
export interface OutingPortableSettings {
  readonly carbsGPerHour: number;
  readonly hydrationMlPerHour: number;
  readonly sodiumMgPerHour: number;
  readonly caffeineTotalMg: number | null;
  readonly productCount: number;
  readonly flaskCount: number;
  readonly flaskCapacityMl: number;
  readonly bladderMl: number | null;
}

export interface StrategyTargetOuting {
  readonly outingId: string;
  readonly name: string;
  /** `YYYY-MM-DD` dans le fuseau de la sortie ; nul sans jour. */
  readonly plannedDate: string | null;
  /** Liée à une course : le nom n'est pas lu ici, seulement le lien. */
  readonly linked: boolean;
  /** Ce qui manque pour que sa Nutrition se calcule ; `ready` sinon. */
  readonly readiness: 'ready' | 'no_duration' | 'no_track';
  /** La sortie a déjà une Nutrition activée : l'appliquer la remplace. */
  readonly hasNutrition: boolean;
}

export interface StrategyOutingApplication {
  readonly canReuse: boolean;
  readonly strategy: StrategyTemplateView;
  /** Ses sorties à venir ou sans jour, ni annulées, ni terminées, ni archivées. */
  readonly outings: readonly StrategyTargetOuting[];
  readonly selected: {
    readonly outing: StrategyTargetOuting;
    /** Nul quand la Nutrition de la sortie n'est pas activée. */
    readonly current: OutingPortableSettings | null;
    readonly next: OutingPortableSettings;
  } | null;
}

const OPEN_STATUSES = new Set<OutingRecord['status']>(['draft', 'planned']);

function civilDay(instant: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(instant);
}

async function targetOutings(
  context: StrategyOutingContext,
): Promise<readonly StrategyTargetOuting[]> {
  const now = context.now();
  const outings = (await context.repositories.outings.listByUser(context.actor.userId)).filter(
    (outing) =>
      OPEN_STATUSES.has(outing.status) &&
      (outing.plannedDate === null || outing.plannedDate >= civilDay(now, outing.timezone)),
  );
  const targets = await Promise.all(
    outings.map(async (outing): Promise<StrategyTargetOuting> => {
      const [readiness, settings] = await Promise.all([
        outingNutritionReadiness(context, outing),
        context.repositories.outingNutrition.findByOuting(outing.id),
      ]);
      return {
        outingId: outing.id,
        name: outing.name,
        plannedDate: outing.plannedDate,
        linked: outing.linkedParticipantRaceId !== null,
        readiness,
        hasNutrition: settings?.enabled === true,
      };
    }),
  );
  // Les datées d'abord, par jour ; les sans jour ensuite, par nom.
  return [...targets].sort(
    (left, right) =>
      (left.plannedDate ?? '9999').localeCompare(right.plannedDate ?? '9999') ||
      left.name.localeCompare(right.name, 'fr'),
  );
}

const applicationQuery = z.object({ templateId: z.uuid(), outingId: z.uuid().optional() }).strict();

/** L'écran « Tester sur une sortie » : les sorties possibles, puis l'avant / après. */
export async function getStrategyOutingApplication(
  context: StrategyOutingContext,
  input: unknown,
): Promise<StrategyOutingApplication> {
  const useCase = 'getStrategyOutingApplication';
  const query = parseCommand(applicationQuery, input, useCase);
  const [{ view, content }, outings, entitlements] = await Promise.all([
    strategyOf(context, query.templateId, useCase),
    targetOutings(context),
    resolveEntitlements(context, {}),
  ]);

  const outing = outings.find(
    (item) => item.outingId === query.outingId && item.readiness === 'ready',
  );
  let selected: StrategyOutingApplication['selected'] = null;
  if (outing !== undefined) {
    const settings = await context.repositories.outingNutrition.findByOuting(outing.outingId);
    selected = {
      outing,
      current:
        settings?.enabled === true
          ? {
              carbsGPerHour: settings.carbsGPerHour,
              hydrationMlPerHour: settings.hydrationMlPerHour,
              sodiumMgPerHour: settings.sodiumMgPerHour,
              caffeineTotalMg: settings.caffeineTotalMg,
              productCount: settings.selectedProductIds.length,
              flaskCount: settings.flaskCount,
              flaskCapacityMl: settings.flaskCapacityMl,
              bladderMl: settings.bladderMl,
            }
          : null,
      next: { ...content.targets, productCount: view.products.length, ...content.containers },
    };
  }
  return {
    canReuse: can(entitlements, 'strategy.reuse').allowed,
    strategy: view,
    outings,
    selected,
  };
}

const applyCommand = z.object({ templateId: z.uuid(), outingId: z.uuid() }).strict();

/**
 * Appliquer une stratégie gardée à une sortie, après confirmation. Ses cibles,
 * sa caféine, sa part d'eau, ses produits encore présents et ses contenants
 * remplacent ceux de la sortie.
 */
export async function applyStrategyToOuting(
  context: StrategyOutingContext,
  input: unknown,
): Promise<void> {
  const useCase = 'applyStrategyToOuting';
  const command = parseCommand(applyCommand, input, useCase);
  await authorizeCapability(context, { capability: 'strategy.reuse' });
  const { view, content } = await strategyOf(context, command.templateId, useCase);

  // `saveOutingNutrition` relit la sortie (la sienne seulement), son droit
  // (`outing.edit`) et sa timeline.
  await saveOutingNutrition(context, {
    outingId: command.outingId,
    ...content.targets,
    waterSharePercent: content.settings.waterSharePercent,
    // Un produit retiré de « Mes produits nutrition » ne revient pas.
    productIds: view.products.map((product) => product.id),
    containers: content.containers,
  });
}
