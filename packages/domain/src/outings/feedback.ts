import { z } from 'zod';

import type {
  OutingFeedbackRecord,
  OutingFeedbackRepository,
  OutingNutritionRepository,
  OutingRecord,
  OutingRepository,
  ParticipantRaceRepository,
} from '@pluka/db';

import { can } from '../entitlements/resolver.js';
import { EntitlementError } from '../entitlements/errors.js';
import { resolveEntitlements } from '../entitlements/use-cases.js';
import { invalidStateError, notFoundError, parseCommand, validationError } from '../errors.js';
import { saveNutritionSettings, type NutritionContext } from '../nutrition/strategy.js';
import { decideOutingEdit } from './outings.js';

/**
 * Le retour d'une sortie test — 00_PRODUCT_SPEC §19.5 ; NUTRITION_ENGINE §70 ;
 * 02_DATA_MODEL §14.4 ; AC-OUT-08 ; migration 0125 ; décisions du 2026-12-03.
 *
 * Sur une sortie liée à une course, une fois son jour venu (sans jour, à tout
 * moment) : quatre réponses courtes et ce que le coureur changerait. Ensuite,
 * des ajustements à la stratégie Nutrition de la course, jamais appliqués
 * sans son « Appliquer » :
 *
 * - ce qu'il a réglé autrement sur la sortie — glucides, hydratation, sodium
 *   par heure, produits — lui est proposé tel quel ;
 * - un « Pas assez » ou un « Trop » sans écart sur la sortie propose la cible
 *   actuelle de la course, à changer lui-même : PLUKA n'invente aucun chiffre.
 *
 * Appliquer passe par `saveNutritionSettings` : le droit (`nutrition.edit`),
 * le Plan actif et le moteur sont ceux de la course, comme un réglage à la
 * main. Le reste de la stratégie de la course ne bouge pas.
 */

export interface OutingFeedbackContext extends NutritionContext {
  readonly repositories: NutritionContext['repositories'] & {
    readonly outings: Pick<OutingRepository, 'findById'>;
    readonly outingFeedback: OutingFeedbackRepository;
    readonly outingNutrition: Pick<OutingNutritionRepository, 'findByOuting'>;
    readonly participantRaces: Pick<ParticipantRaceRepository, 'findById'>;
  };
}

export type OutingTargetKind = 'carbs' | 'hydration' | 'sodium';

export type OutingAdjustment =
  | {
      readonly kind: OutingTargetKind;
      /**
       * `outing` : la sortie l'a réglée autrement, sa valeur est proposée ;
       * `feedback` : le retour dit « pas assez » ou « trop », la valeur est
       * celle de la course, à changer par le coureur.
       */
      readonly source: 'outing' | 'feedback';
      /** Pour une proposition du retour : dans quel sens le coureur l'a dit. */
      readonly direction: 'more' | 'less' | null;
      readonly current: number;
      readonly proposed: number;
    }
  | {
      readonly kind: 'products';
      readonly source: 'outing';
      readonly added: readonly string[];
      readonly removed: readonly string[];
    };

export interface OutingFeedbackView {
  /**
   * `not_linked` : une sortie libre n'a pas de retour ; `too_early` : le jour
   * de la sortie n'est pas venu ; `open` : le retour se donne.
   */
  readonly status: 'not_linked' | 'too_early' | 'open';
  /** Le jour où le retour s'ouvre, quand il n'est pas encore venu. */
  readonly opensOn: string | null;
  readonly race: { readonly participantRaceId: string; readonly name: string } | null;
  /** Le droit de modifier la sortie : celui d'en donner le retour. */
  readonly canRecord: boolean;
  readonly feedback: OutingFeedbackRecord | null;
  /** Calculés une fois le retour donné ; vides sinon. */
  readonly adjustments: readonly OutingAdjustment[];
  /**
   * Pourquoi les ajustements ne s'appliquent pas : pas de stratégie Nutrition
   * active sur la course, ou pas le droit de la régler.
   */
  readonly applyBlocked: 'no_strategy' | 'not_entitled' | null;
}

const answers = {
  strategyEase: z.enum(['easy', 'hard']).nullable(),
  ateEnough: z.enum(['yes', 'not_enough', 'too_much']).nullable(),
  drankEnough: z.enum(['yes', 'not_enough']).nullable(),
  digestion: z.enum(['good', 'difficult']).nullable(),
  notes: z.string().trim().max(1000).nullable(),
};

const outingQuery = z.object({ outingId: z.uuid() }).strict();

const saveCommand = z.object({ outingId: z.uuid(), ...answers }).strict();

const applyCommand = z
  .object({
    outingId: z.uuid(),
    carbsGPerHour: z.number().min(0).max(400).optional(),
    hydrationMlPerHour: z.number().int().min(0).max(5000).optional(),
    sodiumMgPerHour: z.number().int().min(0).max(10000).optional(),
    /** Reprendre les produits choisis sur la sortie. */
    products: z.boolean().optional(),
  })
  .strict();

/** Le jour civil d'aujourd'hui, dans le fuseau de la sortie. */
function civilToday(now: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(now);
}

async function loadLinkedOuting(
  context: OutingFeedbackContext,
  outingId: string,
  useCase: string,
): Promise<OutingRecord> {
  // La RLS ne rend que ses propres sorties : celle d'un autre est introuvable (03 §120).
  const outing = await context.repositories.outings.findById(outingId);
  if (outing === null) throw notFoundError(useCase, 'sortie');
  return outing;
}

function statusOf(
  context: OutingFeedbackContext,
  outing: OutingRecord,
): OutingFeedbackView['status'] {
  if (outing.linkedParticipantRaceId === null) return 'not_linked';
  if (outing.plannedDate === null) return 'open';
  return outing.plannedDate <= civilToday(context.now(), outing.timezone) ? 'open' : 'too_early';
}

function productLabel(product: { readonly brand: string | null; readonly name: string }): string {
  return product.brand === null ? product.name : `${product.brand} ${product.name}`;
}

/** Les ajustements que le retour et la sortie proposent à la course. */
async function adjustmentsOf(
  context: OutingFeedbackContext,
  outing: OutingRecord,
  participantRaceId: string,
  feedback: OutingFeedbackRecord,
) {
  const [race, outingStrategy] = await Promise.all([
    context.repositories.nutrition.findLatest(participantRaceId),
    context.repositories.outingNutrition.findByOuting(outing.id),
  ]);
  if (race === null || !race.enabled) return { race: null, adjustments: [] as OutingAdjustment[] };

  // La sortie n'a de réglages propres que si sa Nutrition a été réglée et reste active.
  const tested = outingStrategy !== null && outingStrategy.enabled ? outingStrategy : null;
  const adjustments: OutingAdjustment[] = [];

  const target = (
    kind: OutingTargetKind,
    current: number,
    onOuting: number | null,
    said: 'more' | 'less' | null,
  ) => {
    if (onOuting !== null && onOuting !== current) {
      adjustments.push({ kind, source: 'outing', direction: said, current, proposed: onOuting });
    } else if (said !== null) {
      adjustments.push({ kind, source: 'feedback', direction: said, current, proposed: current });
    }
  };
  target(
    'carbs',
    race.carbsGPerHour,
    tested?.carbsGPerHour ?? null,
    feedback.ateEnough === 'not_enough'
      ? 'more'
      : feedback.ateEnough === 'too_much'
        ? 'less'
        : null,
  );
  target(
    'hydration',
    race.hydrationMlPerHour,
    tested?.hydrationMlPerHour ?? null,
    feedback.drankEnough === 'not_enough' ? 'more' : null,
  );
  target('sodium', race.sodiumMgPerHour, tested?.sodiumMgPerHour ?? null, null);

  if (tested !== null) {
    const raceIds = new Set(race.selectedProductIds);
    const outingIds = new Set(tested.selectedProductIds);
    const addedIds = [...outingIds].filter((id) => !raceIds.has(id));
    const removedIds = [...raceIds].filter((id) => !outingIds.has(id));
    if (addedIds.length > 0 || removedIds.length > 0) {
      const products = await context.repositories.myProducts.list(context.actor.userId);
      const names = new Map(products.map((product) => [product.id, productLabel(product)]));
      const label = (ids: readonly string[]) =>
        ids.flatMap((id) => {
          const name = names.get(id);
          return name === undefined ? [] : [name];
        });
      adjustments.push({
        kind: 'products',
        source: 'outing',
        added: label(addedIds),
        removed: label(removedIds),
      });
    }
  }
  return { race, adjustments };
}

/** Le retour d'une sortie, et ce qu'il propose à la course. */
export async function getOutingFeedback(
  context: OutingFeedbackContext,
  input: unknown,
): Promise<OutingFeedbackView> {
  const useCase = 'getOutingFeedback';
  const { outingId } = parseCommand(outingQuery, input, useCase);
  const outing = await loadLinkedOuting(context, outingId, useCase);
  const status = statusOf(context, outing);
  const participantRaceId = outing.linkedParticipantRaceId;

  if (status === 'not_linked' || participantRaceId === null) {
    return {
      status: 'not_linked',
      opensOn: null,
      race: null,
      canRecord: false,
      feedback: null,
      adjustments: [],
      applyBlocked: null,
    };
  }

  const [participation, edit, feedback] = await Promise.all([
    context.repositories.participantRaces.findById(participantRaceId),
    decideOutingEdit(context, outing),
    context.repositories.outingFeedback.findByOuting(outing.id),
  ]);
  const raceRecord =
    participation === null ? null : await context.repositories.races.findById(participation.raceId);
  const race = raceRecord === null ? null : { participantRaceId, name: raceRecord.name };

  const base = {
    status,
    opensOn: status === 'too_early' ? outing.plannedDate : null,
    race,
    canRecord: edit.allowed,
    feedback,
  };
  if (feedback === null || feedback.raceChangesAppliedAt !== null) {
    return { ...base, adjustments: [], applyBlocked: null };
  }

  const { race: strategy, adjustments } = await adjustmentsOf(
    context,
    outing,
    participantRaceId,
    feedback,
  );
  if (strategy === null) return { ...base, adjustments: [], applyBlocked: 'no_strategy' };
  const entitlements = await resolveEntitlements(context, { participantRaceId });
  return {
    ...base,
    adjustments,
    applyBlocked: can(entitlements, 'nutrition.edit').allowed ? null : 'not_entitled',
  };
}

/** Enregistrer, ou corriger, le retour d'une sortie liée dont le jour est venu. */
export async function saveOutingFeedback(
  context: OutingFeedbackContext,
  input: unknown,
): Promise<void> {
  const useCase = 'saveOutingFeedback';
  const command = parseCommand(saveCommand, input, useCase);
  const notes = command.notes === null || command.notes === '' ? null : command.notes;
  if (
    command.strategyEase === null &&
    command.ateEnough === null &&
    command.drankEnough === null &&
    command.digestion === null &&
    notes === null
  ) {
    throw validationError(useCase, 'retour vide', { reason: 'empty' });
  }

  const outing = await loadLinkedOuting(context, command.outingId, useCase);
  const status = statusOf(context, outing);
  if (status === 'not_linked')
    throw invalidStateError(useCase, 'une sortie libre n’a pas de retour');
  if (status === 'too_early')
    throw invalidStateError(useCase, 'le jour de la sortie n’est pas venu');

  const decision = await decideOutingEdit(context, outing);
  if (!decision.allowed) throw new EntitlementError('outing.edit', decision);

  await context.repositories.outingFeedback.save(outing.id, {
    strategyEase: command.strategyEase,
    ateEnough: command.ateEnough,
    drankEnough: command.drankEnough,
    digestion: command.digestion,
    notes,
  });
}

/**
 * « Appliquer à {course} » : les ajustements que le coureur a cochés, aux
 * valeurs qu'il a choisies. Jamais appelé sans lui (AC-OUT-08).
 */
export async function applyOutingFeedbackToRace(
  context: OutingFeedbackContext,
  input: unknown,
): Promise<void> {
  const useCase = 'applyOutingFeedbackToRace';
  const command = parseCommand(applyCommand, input, useCase);
  if (
    command.carbsGPerHour === undefined &&
    command.hydrationMlPerHour === undefined &&
    command.sodiumMgPerHour === undefined &&
    command.products !== true
  ) {
    throw validationError(useCase, 'aucun ajustement choisi', { reason: 'empty' });
  }

  const outing = await loadLinkedOuting(context, command.outingId, useCase);
  const participantRaceId = outing.linkedParticipantRaceId;
  if (participantRaceId === null) {
    throw invalidStateError(useCase, 'une sortie libre n’a pas de course');
  }
  const feedback = await context.repositories.outingFeedback.findByOuting(outing.id);
  if (feedback === null) throw invalidStateError(useCase, 'aucun retour sur cette sortie');

  const race = await context.repositories.nutrition.findLatest(participantRaceId);
  if (race === null || !race.enabled) {
    throw invalidStateError(useCase, 'aucune stratégie Nutrition active sur la course');
  }
  let productIds: readonly string[] | undefined;
  if (command.products === true) {
    const tested = await context.repositories.outingNutrition.findByOuting(outing.id);
    if (tested === null || !tested.enabled) {
      throw invalidStateError(useCase, 'la sortie n’a pas de produits à reprendre');
    }
    productIds = tested.selectedProductIds;
  }

  // Le reste de la stratégie de la course ne bouge pas.
  await saveNutritionSettings(context, {
    participantRaceId,
    carbsGPerHour: command.carbsGPerHour ?? race.carbsGPerHour,
    hydrationMlPerHour: command.hydrationMlPerHour ?? race.hydrationMlPerHour,
    sodiumMgPerHour: command.sodiumMgPerHour ?? race.sodiumMgPerHour,
    caffeineTotalMg: race.caffeineTotalMg,
    waterSharePercent: race.waterSharePercent,
    density: race.density,
    aidBuffer: race.aidBuffer,
    placementMode: race.placementMode,
    intervalMinutes: race.intervalMinutes,
    ...(productIds === undefined ? {} : { productIds: [...productIds] }),
  });
  await context.repositories.outingFeedback.markRaceChangesApplied(
    outing.id,
    context.now().toISOString(),
  );
}
