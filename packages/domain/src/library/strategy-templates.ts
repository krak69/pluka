import { z } from 'zod';

import type {
  Json,
  MyProductRecord,
  MyProductsRepository,
  NutritionConditionRecord,
  NutritionSettingsRecord,
  StrategyTemplateRecord,
  StrategyTemplateRepository,
} from '@pluka/db';

import type { Actor } from '../authorization/organization-role.js';
import { can } from '../entitlements/resolver.js';
import { authorizeCapability, resolveEntitlements } from '../entitlements/use-cases.js';
import { invalidStateError, notFoundError, parseCommand, validationError } from '../errors.js';
import {
  conditionProposalsOf,
  containersSchema,
  saveNutritionSettings,
  setNutritionReserve,
  type NutritionContext,
} from '../nutrition/strategy.js';

/**
 * « Mes stratégies » — 04_ENTITLEMENTS §49 ; NUTRITION_ENGINE §71 ;
 * 02_DATA_MODEL §17.1 ; décisions produit du 2026-12-04.
 *
 * Le coureur garde une copie des réglages portables de la Nutrition d'une
 * course : cibles, caféine, part d'eau, densité, marge aux ravitaillements,
 * placement, réserve, produits choisis, contenants, et ses conditions chaud,
 * froid, nuit avec leurs cibles. Rien de ce qui dépend des ravitaillements ou
 * de la timeline d'une course : points de remplissage, sources des produits,
 * boisson fournie, prises modifiées, ni les plages des conditions (des temps
 * écoulés propres à une course).
 *
 * Appliquer une stratégie à une course est une copie, confirmée après un
 * avant / après, qui passe par les mêmes cas d'usage que le réglage à la main
 * (`saveNutritionSettings`, `setNutritionReserve`) : mêmes droits, même
 * contrôle du Plan. Une modification ultérieure de la stratégie ne change pas
 * la course (§71).
 *
 * Garder, renommer, appliquer : Pass Saison (`strategy.reuse`). Lister et retirer
 * restent permis sans Pass Saison : une stratégie gardée n'est pas prise en otage.
 *
 * Créer, dupliquer, modifier (décisions du 2026-12-05) : un éditeur règle ce
 * qu'une stratégie garde, sans course. Créer part des réglages de la dernière
 * course qui a une Nutrition, sinon de cibles vides — aucune valeur proposée,
 * ce sont ses objectifs (NUTRITION_ENGINE §1). Dupliquer crée « <nom>
 * (copie) ». Modifier une stratégie ne change aucune course. Pass Saison.
 */

/** Ce qu'il faut pour lire une stratégie gardée et ses produits. */
export interface StrategyTemplateReader {
  readonly repositories: {
    readonly strategyTemplates: StrategyTemplateRepository;
    readonly myProducts: Pick<MyProductsRepository, 'list'>;
  };
  readonly actor: Actor;
}

export interface StrategyTemplateContext extends NutritionContext {
  readonly repositories: NutritionContext['repositories'] & {
    readonly strategyTemplates: StrategyTemplateRepository;
  };
}

const conditionPayload = z
  .object({
    type: z.enum(['hot', 'cold', 'night']),
    enabled: z.boolean(),
    carbsGPerHour: z.number().min(0).max(400).nullable(),
    hydrationMlPerHour: z.number().int().min(0).max(5000).nullable(),
    sodiumMgPerHour: z.number().int().min(0).max(10000).nullable(),
  })
  .strict();

/** Le payload d'une stratégie gardée, version 1 (0128). */
const payloadV1 = z
  .object({
    version: z.literal(1),
    source: z
      .object({
        participantRaceId: z.uuid(),
        raceName: z.string().min(1).max(200),
        raceStart: z.string().min(1).max(40),
      })
      .strict()
      .nullable(),
    targets: z
      .object({
        carbsGPerHour: z.number().min(0).max(400),
        hydrationMlPerHour: z.number().int().min(0).max(5000),
        sodiumMgPerHour: z.number().int().min(0).max(10000),
        caffeineTotalMg: z.number().int().min(0).max(5000).nullable(),
      })
      .strict(),
    settings: z
      .object({
        waterSharePercent: z.number().min(0).max(100),
        density: z.enum(['frequent', 'auto', 'sparse']),
        aidBuffer: z.boolean(),
        placementMode: z.enum(['smart', 'interval']),
        intervalMinutes: z.number().int().min(10).max(120).nullable(),
        reservePercent: z.number().min(0).max(100),
        caffeineSpread: z.enum(['auto', 'late', 'night', 'manual']),
      })
      .strict(),
    productIds: z.array(z.uuid()).max(60),
    containers: containersSchema,
    conditions: z.array(conditionPayload).max(3),
  })
  .strict();

export type StrategyPayload = z.infer<typeof payloadV1>;

export interface StrategyTemplateView {
  readonly id: string;
  readonly name: string;
  readonly createdAt: string;
  /** Nul quand le payload ne se lit plus : la stratégie peut seulement être retirée. */
  readonly content: StrategyPayload | null;
  /** Les produits choisis encore présents dans « Mes produits nutrition ». */
  readonly products: readonly { readonly id: string; readonly name: string }[];
  /** Les produits choisis qui n'y sont plus : ils ne seront pas appliqués. */
  readonly missingProductCount: number;
}

export interface StrategyLibrary {
  /** Pass Saison : garder, renommer, appliquer. */
  readonly canReuse: boolean;
  readonly strategies: readonly StrategyTemplateView[];
}

function readPayload(record: StrategyTemplateRecord): StrategyPayload | null {
  const parsed = payloadV1.safeParse(record.payload);
  return parsed.success ? parsed.data : null;
}

function productName(product: { readonly brand: string | null; readonly name: string }): string {
  return product.brand === null ? product.name : `${product.brand} ${product.name}`;
}

async function viewsOf(
  context: StrategyTemplateReader,
  records: readonly StrategyTemplateRecord[],
): Promise<StrategyTemplateView[]> {
  const products = await context.repositories.myProducts.list(context.actor.userId);
  const byId = new Map(products.map((product) => [product.id, product]));
  return records.map((record) => {
    const content = readPayload(record);
    const chosen = content?.productIds ?? [];
    const present = chosen.flatMap((id) => {
      const product = byId.get(id);
      return product === undefined ? [] : [{ id, name: productName(product) }];
    });
    return {
      id: record.id,
      name: record.name,
      createdAt: record.createdAt,
      content,
      products: present,
      missingProductCount: chosen.length - present.length,
    };
  });
}

/** Ses stratégies gardées, les plus récentes d'abord. */
export async function listStrategyTemplates(
  context: StrategyTemplateContext,
): Promise<StrategyLibrary> {
  const [records, entitlements] = await Promise.all([
    context.repositories.strategyTemplates.list(context.actor.userId),
    resolveEntitlements(context, {}),
  ]);
  return {
    canReuse: can(entitlements, 'strategy.reuse').allowed,
    strategies: await viewsOf(context, records),
  };
}

const nameSchema = z
  .string()
  .transform((value) => value.trim())
  .pipe(z.string().min(1).max(80));

const keepCommand = z
  .object({
    participantRaceId: z.uuid(),
    // Vide : le nom de la course (décisions du 2026-12-04).
    name: z
      .string()
      .transform((value) => value.trim())
      .pipe(z.string().max(80))
      .optional(),
  })
  .strict();

/** La participation du coureur lui-même : la RLS laisse lire d'autres lignes à une organisation. */
async function ownParticipation(
  context: StrategyTemplateContext,
  participantRaceId: string,
  useCase: string,
) {
  const record = await context.repositories.participantRaces.findById(participantRaceId);
  if (record === null || record.userId !== context.actor.userId) {
    throw notFoundError(useCase, 'participation');
  }
  return record;
}

function payloadFrom(
  source: StrategyPayload['source'],
  settings: NutritionSettingsRecord,
  conditions: readonly NutritionConditionRecord[],
): StrategyPayload {
  return {
    version: 1,
    source,
    targets: {
      carbsGPerHour: settings.carbsGPerHour,
      hydrationMlPerHour: settings.hydrationMlPerHour,
      sodiumMgPerHour: settings.sodiumMgPerHour,
      caffeineTotalMg: settings.caffeineTotalMg,
    },
    settings: {
      waterSharePercent: settings.waterSharePercent,
      density: settings.density,
      aidBuffer: settings.aidBuffer,
      placementMode: settings.placementMode,
      intervalMinutes: settings.placementMode === 'interval' ? settings.intervalMinutes : null,
      reservePercent: settings.reservePercent,
      caffeineSpread: settings.caffeineSpread,
    },
    productIds: [...settings.selectedProductIds],
    containers: {
      flaskCount: settings.flaskCount,
      flaskCapacityMl: settings.flaskCapacityMl,
      bladderMl: settings.bladderMl,
    },
    // Les plages sont des temps écoulés de cette course : elles ne voyagent pas.
    conditions: conditions.map((condition) => ({
      type: condition.type,
      enabled: condition.enabled,
      carbsGPerHour: condition.carbsGPerHour,
      hydrationMlPerHour: condition.hydrationMlPerHour,
      sodiumMgPerHour: condition.sodiumMgPerHour,
    })),
  };
}

/**
 * Garder la stratégie Nutrition d'une course dans « Mes stratégies » : une
 * copie, à ce moment-là. Rend l'identifiant de la stratégie gardée.
 */
export async function keepStrategyTemplate(
  context: StrategyTemplateContext,
  input: unknown,
): Promise<string> {
  const useCase = 'keepStrategyTemplate';
  const command = parseCommand(keepCommand, input, useCase);
  await authorizeCapability(context, { capability: 'strategy.reuse' });

  const participation = await ownParticipation(context, command.participantRaceId, useCase);
  const [settings, race] = await Promise.all([
    context.repositories.nutrition.findLatest(command.participantRaceId),
    context.repositories.races.findById(participation.raceId),
  ]);
  if (settings === null || !settings.enabled) {
    throw invalidStateError(useCase, 'pas de stratégie Nutrition activée sur cette course');
  }
  const conditions = await context.repositories.nutrition.listConditions(settings.id);
  const payload = payloadFrom(
    race === null
      ? null
      : {
          participantRaceId: command.participantRaceId,
          raceName: race.name,
          raceStart: race.startDatetime,
        },
    settings,
    conditions,
  );
  const name =
    command.name === undefined || command.name === ''
      ? (race?.name ?? 'Ma stratégie').slice(0, 80)
      : command.name;
  return context.repositories.strategyTemplates.create(
    context.actor.userId,
    name,
    payload as unknown as Json,
  );
}

const renameCommand = z.object({ templateId: z.uuid(), name: nameSchema }).strict();

export async function renameStrategyTemplate(
  context: StrategyTemplateContext,
  input: unknown,
): Promise<void> {
  const useCase = 'renameStrategyTemplate';
  const command = parseCommand(renameCommand, input, useCase);
  await authorizeCapability(context, { capability: 'strategy.reuse' });
  // La RLS ne rend que ses propres stratégies : celle d'un autre est introuvable.
  if ((await context.repositories.strategyTemplates.findById(command.templateId)) === null) {
    throw notFoundError(useCase, 'stratégie');
  }
  await context.repositories.strategyTemplates.rename(command.templateId, command.name);
}

const removeCommand = z.object({ templateId: z.uuid() }).strict();

/** Retirer une stratégie : toujours permis, même sans Pass Saison. Les courses déjà réglées ne changent pas. */
export async function removeStrategyTemplate(
  context: StrategyTemplateContext,
  input: unknown,
): Promise<void> {
  const useCase = 'removeStrategyTemplate';
  const command = parseCommand(removeCommand, input, useCase);
  if ((await context.repositories.strategyTemplates.findById(command.templateId)) === null) {
    throw notFoundError(useCase, 'stratégie');
  }
  await context.repositories.strategyTemplates.remove(command.templateId);
}

/** Les réglages qu'une course a, ou aurait, comparés dans l'avant / après. */
export interface PortableSettings {
  readonly carbsGPerHour: number;
  readonly hydrationMlPerHour: number;
  readonly sodiumMgPerHour: number;
  readonly caffeineTotalMg: number | null;
  readonly reservePercent: number;
  readonly productCount: number;
  readonly flaskCount: number;
  readonly flaskCapacityMl: number;
  readonly bladderMl: number | null;
  readonly conditions: readonly ('hot' | 'cold' | 'night')[];
}

export interface StrategyTargetCourse {
  readonly participantRaceId: string;
  readonly raceName: string;
  readonly startDatetime: string;
  readonly timezone: string;
  /** La course a déjà une Nutrition activée : l'appliquer la remplace. */
  readonly hasNutrition: boolean;
}

export interface StrategyApplication {
  readonly canReuse: boolean;
  readonly strategy: StrategyTemplateView;
  /** Ses courses actives, avec un Plan, dont le départ n'est pas passé. */
  readonly courses: readonly StrategyTargetCourse[];
  /** La course choisie, et l'avant / après. */
  readonly selected: {
    readonly course: StrategyTargetCourse;
    /** Nul quand la Nutrition de la course n'est pas activée. */
    readonly current: PortableSettings | null;
    readonly next: PortableSettings;
    /**
     * Les conditions que la stratégie active et qui n'ont encore aucune plage
     * sur cette course : elles ne s'appliqueront nulle part tant que le
     * coureur ne les place pas (décision du 2026-12-05).
     */
    readonly conditionsToPlace: readonly ('hot' | 'cold' | 'night')[];
  } | null;
}

const applicationQuery = z
  .object({ templateId: z.uuid(), participantRaceId: z.uuid().optional() })
  .strict();

function civilDay(instant: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(instant);
}

/** Une stratégie gardée lisible, sinon `not_found` ou `invalid_state`. */
export async function strategyOf(
  context: StrategyTemplateReader,
  templateId: string,
  useCase: string,
): Promise<{ readonly view: StrategyTemplateView; readonly content: StrategyPayload }> {
  const record = await context.repositories.strategyTemplates.findById(templateId);
  if (record === null) throw notFoundError(useCase, 'stratégie');
  const [view] = await viewsOf(context, [record]);
  if (view?.content == null) {
    throw invalidStateError(useCase, 'cette stratégie ne se lit plus');
  }
  return { view, content: view.content };
}

async function targetCourses(
  context: StrategyTemplateContext,
): Promise<readonly StrategyTargetCourse[]> {
  const entries = await context.repositories.participantRaces.listForUser(context.actor.userId);
  const now = context.now();
  const courses = await Promise.all(
    entries
      .filter((entry) => entry.status === 'active')
      .map(async (entry) => {
        const [race, plan, settings] = await Promise.all([
          context.repositories.races.findById(entry.raceId),
          context.repositories.racePlans.findActive(entry.participantRaceId),
          context.repositories.nutrition.findLatest(entry.participantRaceId),
        ]);
        if (race === null || plan === null) return null;
        const started =
          civilDay(new Date(race.startDatetime), race.timezone) < civilDay(now, race.timezone);
        if (started) return null;
        return {
          participantRaceId: entry.participantRaceId,
          raceName: race.name,
          startDatetime: race.startDatetime,
          timezone: race.timezone,
          hasNutrition: settings?.enabled === true,
        };
      }),
  );
  return courses
    .filter((course): course is StrategyTargetCourse => course !== null)
    .sort((left, right) => left.startDatetime.localeCompare(right.startDatetime));
}

function portableOf(
  settings: NutritionSettingsRecord,
  conditions: readonly NutritionConditionRecord[],
): PortableSettings {
  return {
    carbsGPerHour: settings.carbsGPerHour,
    hydrationMlPerHour: settings.hydrationMlPerHour,
    sodiumMgPerHour: settings.sodiumMgPerHour,
    caffeineTotalMg: settings.caffeineTotalMg,
    reservePercent: settings.reservePercent,
    productCount: settings.selectedProductIds.length,
    flaskCount: settings.flaskCount,
    flaskCapacityMl: settings.flaskCapacityMl,
    bladderMl: settings.bladderMl,
    conditions: conditions.filter((condition) => condition.enabled).map((c) => c.type),
  };
}

function portableFromTemplate(
  content: StrategyPayload,
  presentProductCount: number,
): PortableSettings {
  return {
    ...content.targets,
    reservePercent: content.settings.reservePercent,
    productCount: presentProductCount,
    ...content.containers,
    conditions: content.conditions.filter((c) => c.enabled).map((c) => c.type),
  };
}

/** L'écran « Appliquer à une course » : les courses possibles, puis l'avant / après. */
export async function getStrategyApplication(
  context: StrategyTemplateContext,
  input: unknown,
): Promise<StrategyApplication> {
  const useCase = 'getStrategyApplication';
  const query = parseCommand(applicationQuery, input, useCase);
  const [{ view, content }, courses, entitlements] = await Promise.all([
    strategyOf(context, query.templateId, useCase),
    targetCourses(context),
    resolveEntitlements(context, {}),
  ]);
  const course = courses.find((item) => item.participantRaceId === query.participantRaceId);
  let selected: StrategyApplication['selected'] = null;
  if (course !== undefined) {
    const settings = await context.repositories.nutrition.findLatest(course.participantRaceId);
    const conditions =
      settings === null ? [] : await context.repositories.nutrition.listConditions(settings.id);
    const current = settings?.enabled === true ? portableOf(settings, conditions) : null;
    // Les plages restent celles de la course (§ applyStrategyTemplate) : une
    // condition activée sans plage ici ne change rien tant qu'il ne la place pas.
    const placed = new Set(
      conditions.filter((condition) => condition.ranges.length > 0).map((c) => c.type),
    );
    selected = {
      course,
      current,
      next: portableFromTemplate(content, view.products.length),
      conditionsToPlace: content.conditions
        .filter((condition) => condition.enabled && !placed.has(condition.type))
        .map((condition) => condition.type),
    };
  }
  return {
    canReuse: can(entitlements, 'strategy.reuse').allowed,
    strategy: view,
    courses,
    selected,
  };
}

const applyCommand = z.object({ templateId: z.uuid(), participantRaceId: z.uuid() }).strict();

/**
 * Appliquer une stratégie gardée à une course, après confirmation. Les
 * réglages portables remplacent ceux de la course ; ses choix propres aux
 * ravitaillements et les plages de ses conditions restent.
 */
export async function applyStrategyTemplate(
  context: StrategyTemplateContext,
  input: unknown,
): Promise<void> {
  const useCase = 'applyStrategyTemplate';
  const command = parseCommand(applyCommand, input, useCase);
  await authorizeCapability(context, { capability: 'strategy.reuse' });

  const { view, content } = await strategyOf(context, command.templateId, useCase);
  const participation = await ownParticipation(context, command.participantRaceId, useCase);
  if (participation.status !== 'active') {
    throw invalidStateError(useCase, 'la course est close');
  }

  const latest = await context.repositories.nutrition.findLatest(command.participantRaceId);
  const ranges = new Map<string, NutritionConditionRecord['ranges']>();
  if (latest !== null) {
    for (const condition of await context.repositories.nutrition.listConditions(latest.id)) {
      ranges.set(condition.type, condition.ranges);
    }
  }

  await saveNutritionSettings(context, {
    participantRaceId: command.participantRaceId,
    ...content.targets,
    waterSharePercent: content.settings.waterSharePercent,
    density: content.settings.density,
    aidBuffer: content.settings.aidBuffer,
    placementMode: content.settings.placementMode,
    intervalMinutes: content.settings.intervalMinutes,
    // Un produit retiré de « Mes produits nutrition » ne revient pas.
    productIds: view.products.map((product) => product.id),
    containers: content.containers,
    conditions: content.conditions.map((condition) => ({
      ...condition,
      ranges: [...(ranges.get(condition.type) ?? [])],
    })),
    caffeineSpread: content.settings.caffeineSpread,
  });
  await setNutritionReserve(context, {
    participantRaceId: command.participantRaceId,
    reservePercent: content.settings.reservePercent,
  });
}

// --- Créer, dupliquer, modifier (décisions du 2026-12-05) -------------------

/** Ce que l'éditeur règle : le contenu d'une stratégie, cibles encore vides à la création. */
export interface StrategyEditorContent extends Omit<
  StrategyPayload,
  'version' | 'source' | 'targets'
> {
  readonly targets: {
    readonly carbsGPerHour: number | null;
    readonly hydrationMlPerHour: number | null;
    readonly sodiumMgPerHour: number | null;
    readonly caffeineTotalMg: number | null;
  };
}

export interface StrategyEditor {
  /** Pass Saison : créer, dupliquer, modifier. */
  readonly canEdit: boolean;
  /** Nul pour une nouvelle stratégie. */
  readonly templateId: string | null;
  readonly name: string;
  /** La course dont une nouvelle stratégie reprend les réglages ; nulle sinon. */
  readonly startedFrom: string | null;
  readonly content: StrategyEditorContent;
  /** Les propositions PLUKA chaud et froid, sur les cibles de base ; nulles sans cibles. */
  readonly conditionProposals: ReturnType<typeof conditionProposalsOf> | null;
  /** « Mes produits nutrition », pour le choix des produits. */
  readonly products: readonly MyProductRecord[];
}

/** Les réglages d'une Nutrition jamais réglée (comme la modale d'une course). */
const BLANK: StrategyEditorContent = {
  targets: {
    carbsGPerHour: null,
    hydrationMlPerHour: null,
    sodiumMgPerHour: null,
    caffeineTotalMg: null,
  },
  settings: {
    waterSharePercent: 50,
    density: 'auto',
    aidBuffer: true,
    placementMode: 'smart',
    intervalMinutes: null,
    reservePercent: 10,
    caffeineSpread: 'auto',
  },
  productIds: [],
  containers: { flaskCount: 2, flaskCapacityMl: 500, bladderMl: null },
  conditions: [],
};

/** La dernière course du coureur qui a une Nutrition activée, avec ses réglages. */
async function lastCourseSettings(context: StrategyTemplateContext) {
  const entries = await context.repositories.participantRaces.listForUser(context.actor.userId);
  const candidates = await Promise.all(
    entries
      .filter((entry) => entry.status !== 'archived')
      .map(async (entry) => {
        const [settings, race] = await Promise.all([
          context.repositories.nutrition.findLatest(entry.participantRaceId),
          context.repositories.races.findById(entry.raceId),
        ]);
        return settings?.enabled === true && race !== null ? { settings, race } : null;
      }),
  );
  const latest = candidates
    .filter((candidate) => candidate !== null)
    .sort((left, right) => right.race.startDatetime.localeCompare(left.race.startDatetime))[0];
  if (latest === undefined) return null;
  const conditions = await context.repositories.nutrition.listConditions(latest.settings.id);
  return { ...latest, conditions };
}

const editorQuery = z.object({ templateId: z.uuid().optional() }).strict();

/** L'éditeur : une stratégie gardée à modifier, ou une nouvelle à créer. */
export async function getStrategyEditor(
  context: StrategyTemplateContext,
  input: unknown = {},
): Promise<StrategyEditor> {
  const useCase = 'getStrategyEditor';
  const query = parseCommand(editorQuery, input, useCase);
  const [products, entitlements] = await Promise.all([
    context.repositories.myProducts.list(context.actor.userId),
    resolveEntitlements(context, {}),
  ]);
  const canEdit = can(entitlements, 'strategy.reuse').allowed;

  let templateId: string | null = null;
  let name = 'Nouvelle stratégie';
  let startedFrom: string | null = null;
  let content: StrategyEditorContent = BLANK;
  if (query.templateId !== undefined) {
    const kept = await strategyOf(context, query.templateId, useCase);
    templateId = kept.view.id;
    name = kept.view.name;
    content = kept.content;
  } else {
    const last = await lastCourseSettings(context);
    if (last !== null) {
      startedFrom = last.race.name;
      content = payloadFrom(null, last.settings, last.conditions);
    }
  }

  return {
    canEdit,
    templateId,
    name,
    startedFrom,
    content,
    conditionProposals: strategyConditionProposals(content.targets),
    products,
  };
}

/** Les propositions PLUKA chaud et froid sur les cibles d'une stratégie ; nulles sans cibles. */
export function strategyConditionProposals(
  targets: StrategyEditorContent['targets'],
): ReturnType<typeof conditionProposalsOf> | null {
  const { carbsGPerHour, hydrationMlPerHour, sodiumMgPerHour } = targets;
  return carbsGPerHour === null || hydrationMlPerHour === null || sodiumMgPerHour === null
    ? null
    : conditionProposalsOf({ carbsGPerHour, hydrationMlPerHour, sodiumMgPerHour });
}

const saveCommand = payloadV1
  .omit({ version: true, source: true })
  .extend({ templateId: z.uuid().nullable(), name: nameSchema })
  .strict();

export type SaveStrategyTemplateCommand = z.input<typeof saveCommand>;

/**
 * Enregistrer l'éditeur : une nouvelle stratégie, ou la stratégie gardée
 * réécrite. Les produits doivent être dans « Mes produits nutrition ». Rend
 * l'identifiant. Aucune course ne change.
 */
export async function saveStrategyTemplate(
  context: StrategyTemplateContext,
  input: unknown,
): Promise<string> {
  const useCase = 'saveStrategyTemplate';
  const command = parseCommand(saveCommand, input, useCase);
  await authorizeCapability(context, { capability: 'strategy.reuse' });

  const mine = new Set(
    (await context.repositories.myProducts.list(context.actor.userId)).map((product) => product.id),
  );
  if (command.productIds.some((id) => !mine.has(id))) {
    throw validationError(useCase, 'produit hors de « Mes produits nutrition »', {
      productIds: 'Un produit choisi n’est plus dans tes produits nutrition.',
    });
  }
  const types = command.conditions.map((condition) => condition.type);
  if (new Set(types).size !== types.length) {
    throw validationError(useCase, 'condition en double');
  }

  const { templateId, name, ...rest } = command;
  const body = {
    ...rest,
    productIds: [...new Set(rest.productIds)],
    settings: {
      ...rest.settings,
      intervalMinutes:
        rest.settings.placementMode === 'interval' ? rest.settings.intervalMinutes : null,
    },
  };

  if (templateId === null) {
    const payload: StrategyPayload = { version: 1, source: null, ...body };
    return context.repositories.strategyTemplates.create(
      context.actor.userId,
      name,
      payload as unknown as Json,
    );
  }
  const record = await context.repositories.strategyTemplates.findById(templateId);
  if (record === null) throw notFoundError(useCase, 'stratégie');
  // La course d'origine reste dite : « gardée depuis … », même modifiée.
  const payload: StrategyPayload = {
    version: 1,
    source: readPayload(record)?.source ?? null,
    ...body,
  };
  await context.repositories.strategyTemplates.update(templateId, name, payload as unknown as Json);
  return templateId;
}

const duplicateCommand = z.object({ templateId: z.uuid() }).strict();

/** Dupliquer une stratégie gardée : « <nom> (copie) ». Rend l'identifiant de la copie. */
export async function duplicateStrategyTemplate(
  context: StrategyTemplateContext,
  input: unknown,
): Promise<string> {
  const useCase = 'duplicateStrategyTemplate';
  const command = parseCommand(duplicateCommand, input, useCase);
  await authorizeCapability(context, { capability: 'strategy.reuse' });
  const { view, content } = await strategyOf(context, command.templateId, useCase);
  const suffix = ' (copie)';
  const name = `${view.name.slice(0, 80 - suffix.length)}${suffix}`;
  return context.repositories.strategyTemplates.create(
    context.actor.userId,
    name,
    content as unknown as Json,
  );
}
