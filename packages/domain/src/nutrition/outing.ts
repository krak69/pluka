import { z } from 'zod';

import type {
  EntitlementRepositories,
  MyProductRecord,
  MyProductsRepository,
  NutritionRepository,
  OutingNutritionRecord,
  OutingNutritionRepository,
  OutingPointRecord,
  OutingRecord,
  OutingRepository,
} from '@pluka/db';
import {
  generateNutrition,
  type NutritionInput,
  type NutritionResult,
  type NutritionTerrainSpan,
  type NutritionTimeline,
  type NutritionTimelinePoint,
  planPreparation,
  type PreparationPlan,
} from '@pluka/nutrition-engine';

import type { Actor } from '../authorization/organization-role.js';
import type { Capability } from '../entitlements/capabilities.js';
import { EntitlementError } from '../entitlements/errors.js';
import { invalidStateError, notFoundError, parseCommand } from '../errors.js';
import { decideOutingEdit } from '../outings/outings.js';
import { searchCatalogueForRunner } from './catalogue-search.js';
import { outingSchedule, trackFromCoordinates } from '../outings/track.js';
import {
  addFromCatalogueCommand,
  containersSchema,
  createProductCommand,
  engineInput,
  searchQuery,
  sectionTerrain,
  volumeCommand,
} from './strategy.js';

/**
 * Nutrition d'une sortie — 00_PRODUCT_SPEC §19.3 ; NUTRITION_ENGINE §5, §6,
 * §8, §62, §70 ; migration 0121 ; décisions du 2026-12-03.
 *
 * Le même moteur que pour une course, sur la timeline de la sortie : ses
 * points (départ, eau, ravito, autre, arrivée), la durée visée répartie par
 * le moteur Plan, le terrain de chaque section. Tout se recalcule à la
 * lecture ; seuls les réglages s'enregistrent.
 *
 * L'interface est plus légère qu'une course : les cibles, la part d'eau, les
 * produits et les contenants. Le placement est Intelligent ; ni réserve, ni
 * sacs, ni Assistance, ni prise modifiée une à une, ni conditions (Chaud,
 * Froid, Nuit viendront avec les Conditions de sortie). Les flasques se
 * remplissent aux points d'eau et aux ravitos de la sortie.
 *
 * Une sortie liée à une course qui a une stratégie en reprend les réglages au
 * premier réglage : la modale s'ouvre pré-remplie. La course n'est jamais
 * modifiée (§70, N35).
 *
 * LES DROITS — ceux de la sortie (décision du 2026-12-03). La lire est
 * gratuit, avec la sortie (`outing.read`, 04 §57) ; la régler demande de
 * pouvoir modifier la sortie (`outing.edit`) : Race Pass ou Pass Édition sur
 * une sortie liée à la course couverte, Pass Saison sur toutes. Un droit expiré
 * laisse la stratégie lisible. La désactiver est toujours permis.
 */

export interface OutingNutritionContext {
  readonly repositories: EntitlementRepositories & {
    readonly outings: Pick<OutingRepository, 'findById' | 'listPoints' | 'readTrack'>;
    readonly outingNutrition: OutingNutritionRepository;
    /** La stratégie de la course liée, lue pour pré-remplir — jamais écrite. */
    readonly nutrition: Pick<NutritionRepository, 'findLatest'>;
    readonly myProducts: MyProductsRepository;
  };
  readonly actor: Actor;
  readonly now: () => Date;
  readonly disabledCapabilities?: ReadonlySet<Capability>;
}

/** Les réglages d'une sortie, tels que la modale les propose. */
export interface OutingNutritionGoals {
  readonly carbsGPerHour: number | null;
  readonly hydrationMlPerHour: number | null;
  readonly sodiumMgPerHour: number | null;
  readonly caffeineTotalMg: number | null;
  readonly waterSharePercent: number;
  readonly flaskCount: number;
  readonly flaskCapacityMl: number;
  readonly bladderMl: number | null;
  readonly productIds: readonly string[];
}

export interface OutingNutritionView {
  /**
   * `no_timeline` : le moteur Plan ne peut pas répartir la durée sur la trace,
   * donc pas d'heure pour les prises. `off` : jamais réglée, ou désactivée.
   * `ready` : la stratégie est calculée.
   */
  readonly state: 'no_timeline' | 'off' | 'ready';
  /** Les réglages de la sortie ; sinon ceux de sa course ; sinon des cibles vides. */
  readonly goals: OutingNutritionGoals;
  readonly goalsFrom: 'outing' | 'race' | 'none';
  readonly result: NutritionResult | null;
  /** « À emporter » : tout part du départ, sans réserve. Nul tant que rien n'est calculé. */
  readonly preparation: PreparationPlan | null;
  /** Le départ, s'il a un jour et une heure : sinon les prises se lisent en temps écoulé. */
  readonly startAt: string | null;
  readonly timezone: string;
  readonly canEdit: boolean;
  /** « Mes produits », pour l'étape de choix de la modale. */
  readonly products: readonly MyProductRecord[];
}

/** Le placement d'une sortie : Intelligent, sans rythme imposé (§19.3). */
const OUTING_PLACEMENT = {
  density: 'auto',
  aidBuffer: true,
  placementMode: 'smart',
  intervalMinutes: null,
} as const;

/** Rien de réglé : des cibles vides, les contenants par défaut d'une stratégie (0107). */
const EMPTY_GOALS: OutingNutritionGoals = {
  carbsGPerHour: null,
  hydrationMlPerHour: null,
  sodiumMgPerHour: null,
  caffeineTotalMg: null,
  waterSharePercent: 50,
  flaskCount: 2,
  flaskCapacityMl: 500,
  bladderMl: null,
  productIds: [],
};

const outingQuery = z.object({ outingId: z.uuid() }).strict();

/** Les mêmes bornes techniques que pour une course (§10) : pas des bornes médicales. */
const saveCommand = z
  .object({
    outingId: z.uuid(),
    carbsGPerHour: z.number().min(0).max(400),
    hydrationMlPerHour: z.number().int().min(0).max(5000),
    sodiumMgPerHour: z.number().int().min(0).max(10000),
    caffeineTotalMg: z.number().int().min(0).max(5000).nullable(),
    waterSharePercent: z.number().min(0).max(100),
    productIds: z.array(z.uuid()).max(60),
    containers: containersSchema,
  })
  .strict();

const forOuting = { outingId: z.uuid() };
const outingSearchQuery = searchQuery.omit({ participantRaceId: true }).extend(forOuting);
const outingAddCommand = addFromCatalogueCommand
  .omit({ participantRaceId: true })
  .extend(forOuting);
const outingCreateCommand = createProductCommand
  .omit({ participantRaceId: true })
  .extend(forOuting);
const outingVolumeCommand = volumeCommand.omit({ participantRaceId: true }).extend(forOuting);

// ============================================================
// Outils
// ============================================================

async function loadOwnOuting(
  context: OutingNutritionContext,
  outingId: string,
  useCase: string,
): Promise<OutingRecord> {
  // La RLS ne rend que ses propres sorties : celle d'un autre est introuvable,
  // jamais « interdite » (03_PRIVACY_RLS §120).
  const outing = await context.repositories.outings.findById(outingId);
  if (outing === null) throw notFoundError(useCase, 'sortie');
  return outing;
}

/** Le droit de modifier la sortie, relu à chaque écriture (04 §91). */
async function authorizeEdit(
  context: OutingNutritionContext,
  outingId: string,
  useCase: string,
): Promise<OutingRecord> {
  const outing = await loadOwnOuting(context, outingId, useCase);
  const decision = await decideOutingEdit(context, outing);
  if (!decision.allowed) throw new EntitlementError('outing.edit', decision);
  return outing;
}

/** Un point d'eau ou un ravito : on y mange, on y remplit ses flasques. */
function pointKind(point: OutingPointRecord): NutritionTimelinePoint['kind'] {
  switch (point.pointType) {
    case 'start':
      return 'start';
    case 'finish':
      return 'finish';
    case 'water':
    case 'aid':
      return 'aid';
    default:
      return 'passage';
  }
}

/**
 * La timeline de la sortie (§6, §8) : ses points et leurs temps de passage,
 * le terrain de chaque section. Nulle sans durée, sans trace, ou quand le
 * moteur Plan ne peut pas répartir la durée : rien n'est estimé à la place.
 */
async function timelineOf(
  context: OutingNutritionContext,
  outing: OutingRecord,
): Promise<NutritionTimeline | null> {
  if (outing.plannedDurationSeconds === null) return null;
  const [points, coordinates] = await Promise.all([
    context.repositories.outings.listPoints(outing.id),
    context.repositories.outings.readTrack(outing.id),
  ]);
  if (coordinates === null || coordinates.length < 2 || points.length < 2) return null;

  const ordered = [...points].sort((left, right) => left.distanceKm - right.distanceKm);
  const schedule = outingSchedule(
    trackFromCoordinates(coordinates, outing.distanceKm),
    ordered.map((point) => ({ key: point.id, distanceMeters: point.distanceKm * 1000 })),
    outing.plannedDurationSeconds,
  );
  if (schedule === null) return null;

  const timelinePoints = ordered.map((point): NutritionTimelinePoint => ({
    id: point.id,
    name: point.name,
    kind: pointKind(point),
    elapsedSeconds: schedule.elapsed.get(point.id) ?? 0,
    stopSeconds: 0,
    distanceKm: point.distanceKm,
  }));
  const byId = new Map(timelinePoints.map((point) => [point.id, point]));
  const terrain = schedule.sections.flatMap((section): NutritionTerrainSpan[] => {
    const from = byId.get(section.fromKey);
    const to = byId.get(section.toKey);
    if (from === undefined || to === undefined) return [];
    return sectionTerrain(
      section.microSegments,
      from.elapsedSeconds,
      section.durationSeconds,
      from.distanceKm,
      to.distanceKm,
    );
  });

  return {
    finishElapsedSeconds: timelinePoints[timelinePoints.length - 1]?.elapsedSeconds ?? 0,
    points: timelinePoints,
    terrain,
  };
}

/**
 * Ce qui manque à une sortie pour que sa Nutrition se calcule : sa durée
 * visée, ou une trace sur laquelle la répartir (avec au moins deux points).
 */
export async function outingNutritionReadiness(
  context: { readonly repositories: Pick<OutingNutritionContext['repositories'], 'outings'> },
  outing: OutingRecord,
): Promise<'ready' | 'no_duration' | 'no_track'> {
  if (outing.plannedDurationSeconds === null) return 'no_duration';
  const timeline = await timelineOf(context as OutingNutritionContext, outing);
  return timeline === null ? 'no_track' : 'ready';
}

/** L'entrée du moteur pour une sortie : ses cibles, ses produits, ses contenants. */
function outingEngineInput(
  timeline: NutritionTimeline,
  goals: Omit<
    OutingNutritionGoals,
    'productIds' | 'carbsGPerHour' | 'hydrationMlPerHour' | 'sodiumMgPerHour'
  > & {
    readonly carbsGPerHour: number;
    readonly hydrationMlPerHour: number;
    readonly sodiumMgPerHour: number;
  },
  products: readonly MyProductRecord[],
): NutritionInput {
  return engineInput(timeline, { ...goals, ...OUTING_PLACEMENT }, products, [], {
    containers: {
      flaskCount: goals.flaskCount,
      flaskCapacityMl: goals.flaskCapacityMl,
      bladderMl: goals.bladderMl,
    },
    noRefillPointIds: [],
    aidDrinkPointIds: [],
  });
}

function goalsOfOuting(settings: OutingNutritionRecord): OutingNutritionGoals {
  return {
    carbsGPerHour: settings.carbsGPerHour,
    hydrationMlPerHour: settings.hydrationMlPerHour,
    sodiumMgPerHour: settings.sodiumMgPerHour,
    caffeineTotalMg: settings.caffeineTotalMg,
    waterSharePercent: settings.waterSharePercent,
    flaskCount: settings.flaskCount,
    flaskCapacityMl: settings.flaskCapacityMl,
    bladderMl: settings.bladderMl,
    productIds: settings.selectedProductIds,
  };
}

/**
 * Les réglages de la stratégie de la course liée, pour pré-remplir ceux d'une
 * sortie qui n'en a pas (§70). Une lecture en échec n'empêche rien : la
 * modale part alors vide.
 */
async function raceGoals(
  context: OutingNutritionContext,
  outing: OutingRecord,
): Promise<OutingNutritionGoals | null> {
  if (outing.linkedParticipantRaceId === null) return null;
  const race = await context.repositories.nutrition
    .findLatest(outing.linkedParticipantRaceId)
    .catch(() => null);
  if (race === null) return null;
  return {
    carbsGPerHour: race.carbsGPerHour,
    hydrationMlPerHour: race.hydrationMlPerHour,
    sodiumMgPerHour: race.sodiumMgPerHour,
    caffeineTotalMg: race.caffeineTotalMg,
    waterSharePercent: race.waterSharePercent,
    flaskCount: race.flaskCount,
    flaskCapacityMl: race.flaskCapacityMl,
    bladderMl: race.bladderMl,
    productIds: race.selectedProductIds,
  };
}

// ============================================================
// Lire
// ============================================================

/** La Nutrition d'une sortie, calculée sur sa timeline. Lisible avec la sortie. */
export async function getOutingNutrition(
  context: OutingNutritionContext,
  input: unknown,
): Promise<OutingNutritionView> {
  const useCase = 'getOutingNutrition';
  const { outingId } = parseCommand(outingQuery, input, useCase);
  const outing = await loadOwnOuting(context, outingId, useCase);

  const [timeline, settings, products, decision] = await Promise.all([
    timelineOf(context, outing),
    context.repositories.outingNutrition.findByOuting(outing.id),
    context.repositories.myProducts.list(context.actor.userId),
    decideOutingEdit(context, outing),
  ]);
  const fromRace = settings === null ? await raceGoals(context, outing) : null;
  const goals = settings !== null ? goalsOfOuting(settings) : (fromRace ?? EMPTY_GOALS);

  const base = {
    goals,
    goalsFrom:
      settings !== null
        ? ('outing' as const)
        : fromRace !== null
          ? ('race' as const)
          : ('none' as const),
    startAt: outing.plannedStartAt,
    timezone: outing.timezone,
    canEdit: decision.allowed,
    products,
  };

  if (timeline === null) {
    return { ...base, state: 'no_timeline', result: null, preparation: null };
  }
  if (settings === null || !settings.enabled) {
    return { ...base, state: 'off', result: null, preparation: null };
  }

  const result = generateNutrition(
    outingEngineInput(
      timeline,
      settings,
      products.filter((product) => settings.selectedProductIds.includes(product.id)),
    ),
  );
  return {
    ...base,
    state: 'ready',
    result,
    // Une sortie part avec tout sur elle : ni réserve, ni sac, ni Assistance.
    preparation: planPreparation(result, { reservePercent: 0, sources: {} }),
  };
}

// ============================================================
// Régler, désactiver
// ============================================================

/** Régler la Nutrition de sa sortie — le droit de modifier la sortie (`outing.edit`). */
export async function saveOutingNutrition(
  context: OutingNutritionContext,
  input: unknown,
): Promise<NutritionResult> {
  const useCase = 'saveOutingNutrition';
  const command = parseCommand(saveCommand, input, useCase);
  const outing = await authorizeEdit(context, command.outingId, useCase);

  const [timeline, products] = await Promise.all([
    timelineOf(context, outing),
    context.repositories.myProducts.list(context.actor.userId),
  ]);
  if (timeline === null) {
    throw invalidStateError(useCase, 'pas de timeline : la durée ne se répartit pas sur la trace');
  }

  const engine = outingEngineInput(
    timeline,
    { ...command, ...command.containers },
    products.filter((product) => command.productIds.includes(product.id)),
  );
  const result = generateNutrition(engine);

  await context.repositories.outingNutrition.save(outing.id, {
    carbsGPerHour: command.carbsGPerHour,
    hydrationMlPerHour: command.hydrationMlPerHour,
    sodiumMgPerHour: command.sodiumMgPerHour,
    caffeineTotalMg: command.caffeineTotalMg,
    waterSharePercent: command.waterSharePercent,
    productIds: command.productIds,
    flaskCount: command.containers.flaskCount,
    flaskCapacityMl: command.containers.flaskCapacityMl,
    bladderMl: command.containers.bladderMl,
    engineVersion: result.engineVersion,
    engineConfigVersion: result.configVersion,
    inputHash: result.inputHash,
    // §79 : ce qui décrit le calcul, sans le terrain détaillé (AGENTS §78).
    inputSnapshot: {
      outing_id: outing.id,
      targets: engine.targets,
      placement: engine.placement,
      point_count: engine.timeline.points.length,
      terrain_span_count: engine.timeline.terrain.length,
      product_ids: command.productIds,
    },
  });
  return result;
}

/**
 * Désactiver la Nutrition de sa sortie. Toujours permis, même sans droit : on
 * ne retient pas un coureur dans une fonctionnalité. Les réglages restent.
 */
export async function disableOutingNutrition(
  context: OutingNutritionContext,
  input: unknown,
): Promise<void> {
  const useCase = 'disableOutingNutrition';
  const { outingId } = parseCommand(outingQuery, input, useCase);
  const outing = await loadOwnOuting(context, outingId, useCase);
  await context.repositories.outingNutrition.disable(outing.id);
}

// ============================================================
// « Mes produits » depuis une sortie (0104) — le droit de la sortie
// ============================================================

/** Le catalogue validé de PLUKA, pour ajouter un produit à « Mes produits ». */
export async function searchOutingNutritionCatalogue(
  context: OutingNutritionContext,
  input: unknown,
) {
  const useCase = 'searchOutingNutritionCatalogue';
  const command = parseCommand(outingSearchQuery, input, useCase);
  await authorizeEdit(context, command.outingId, useCase);
  return searchCatalogueForRunner(
    context.repositories.myProducts,
    context.actor.userId,
    command.query,
    command.filter,
  );
}

/** Ajoute un produit du catalogue à « Mes produits » ; rend son identifiant. */
export async function addOutingCatalogueProduct(context: OutingNutritionContext, input: unknown) {
  const useCase = 'addOutingCatalogueProduct';
  const command = parseCommand(outingAddCommand, input, useCase);
  await authorizeEdit(context, command.outingId, useCase);
  return context.repositories.myProducts.addFromCatalogue(
    context.actor.userId,
    command.catalogueProductId,
  );
}

/** Crée un produit personnel dans « Mes produits » ; rend son identifiant. */
export async function createOutingNutritionProduct(
  context: OutingNutritionContext,
  input: unknown,
) {
  const useCase = 'createOutingNutritionProduct';
  const command = parseCommand(outingCreateCommand, input, useCase);
  await authorizeEdit(context, command.outingId, useCase);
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

/** Le volume de dilution d'une boisson en poudre (§29), gardé dans « Mes produits ». */
export async function setOutingNutritionProductVolume(
  context: OutingNutritionContext,
  input: unknown,
): Promise<void> {
  const useCase = 'setOutingNutritionProductVolume';
  const command = parseCommand(outingVolumeCommand, input, useCase);
  await authorizeEdit(context, command.outingId, useCase);
  await context.repositories.myProducts.setHydration(
    context.actor.userId,
    command.userProductId,
    command.hydrationMl,
  );
}
