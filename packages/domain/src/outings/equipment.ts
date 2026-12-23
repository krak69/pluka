import { z } from 'zod';

import type {
  EntitlementRepositories,
  LibraryRepositories,
  OutingEquipmentRepository,
  OutingRecord,
  OutingRepository,
  PreparationRepository,
  PublishedFactRepository,
} from '@pluka/db';

import type { Actor } from '../authorization/organization-role.js';
import type { Capability } from '../entitlements/capabilities.js';
import { EntitlementError } from '../entitlements/errors.js';
import { can } from '../entitlements/resolver.js';
import { resolveEntitlements } from '../entitlements/use-cases.js';
import { invalidStateError, notFoundError, parseCommand } from '../errors.js';
import { cleanLabels, labelKey, newItems } from '../library/equipment-library.js';
import type { GearCategory } from '../library/gear-categories.js';
import { raceEquipmentLabels } from '../preparation/equipment.js';
import { decideOutingEdit } from './outings.js';

/**
 * Matériel d'une sortie — 00_PRODUCT_SPEC §19.3 bis, §19.5 ; migration 0123 ;
 * prototype, `sortieTab: 'gear'` ; décisions produit du 2026-12-03.
 *
 * Une checklist comme le matériel personnel d'une course : des pièces à
 * cocher « prêtes », un ajout libre — qui rejoint « Mon matériel » avec le Pass Saison,
 * si le coureur le laisse coché —, « Depuis mon matériel » d'un clic, retirer.
 * Pas de modèles dans cette version.
 *
 * Une sortie liée peut reprendre, d'un geste, le matériel de sa course — celui
 * de l'organisation et celui du coureur —, décoché. La course n'est jamais
 * modifiée.
 *
 * LES DROITS — ceux de sa Nutrition. Le matériel se lit avec la sortie ;
 * ajouter, cocher et retirer demandent de pouvoir la modifier (`outing.edit` :
 * Race Pass ou Pass Édition sur une sortie liée à la course couverte, Pass Saison
 * sur toutes). Un droit échu laisse la checklist lisible.
 */

export interface OutingEquipmentContext {
  readonly repositories: EntitlementRepositories &
    LibraryRepositories & {
      readonly outings: Pick<OutingRepository, 'findById'>;
      readonly outingEquipment: OutingEquipmentRepository;
      /** Le matériel de la course liée, lu pour être repris — jamais écrit. */
      readonly preparation: Pick<PreparationRepository, 'listEquipment'>;
      readonly publishedFacts: Pick<PublishedFactRepository, 'listPublishedByRace'>;
    };
  readonly actor: Actor;
  readonly now: () => Date;
  readonly disabledCapabilities?: ReadonlySet<Capability>;
}

export interface OutingEquipmentItem {
  readonly id: string;
  readonly label: string;
  readonly ready: boolean;
}

export interface OutingEquipmentView {
  readonly items: readonly OutingEquipmentItem[];
  readonly ready: number;
  readonly total: number;
  /** Peut ajouter, cocher et retirer (`outing.edit`). */
  readonly canEdit: boolean;
  /** « Mon matériel » qui n'est pas encore dans la sortie, à ajouter d'un clic. */
  readonly fromLibrary: readonly {
    readonly id: string;
    readonly label: string;
    readonly category: GearCategory;
  }[];
  /** Une pièce saisie ici rejoint aussi « Mon matériel » (Pass Saison, `library.edit`). */
  readonly savesToLibrary: boolean;
  /**
   * La course liée et le nombre de pièces de son matériel qui ne sont pas
   * encore dans la sortie. Nul pour une sortie libre.
   */
  readonly fromRace: { readonly participantRaceId: string; readonly missing: number } | null;
}

const outingQuery = z.object({ outingId: z.uuid() }).strict();

const addCommand = z
  .object({
    outingId: z.uuid(),
    label: z.string().trim().min(1).max(120),
    // Le coureur choisit de garder la pièce dans « Mon matériel » (coché par défaut).
    saveToLibrary: z.boolean().default(true),
  })
  .strict();

const readyCommand = z
  .object({ outingId: z.uuid(), equipmentId: z.uuid(), ready: z.boolean() })
  .strict();

const removeCommand = z.object({ outingId: z.uuid(), equipmentId: z.uuid() }).strict();

const fromLibraryCommand = z
  .object({ outingId: z.uuid(), itemIds: z.array(z.uuid()).min(1).max(100) })
  .strict();

function serviceContext(context: OutingEquipmentContext) {
  return {
    repositories: context.repositories,
    actor: context.actor,
    now: context.now,
    ...(context.disabledCapabilities === undefined
      ? {}
      : { disabledCapabilities: context.disabledCapabilities }),
  };
}

async function loadOwnOuting(
  context: OutingEquipmentContext,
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
  context: OutingEquipmentContext,
  outingId: string,
  useCase: string,
): Promise<OutingRecord> {
  const outing = await loadOwnOuting(context, outingId, useCase);
  const decision = await decideOutingEdit(context, outing);
  if (!decision.allowed) throw new EntitlementError('outing.edit', decision);
  return outing;
}

/** Le matériel de la course liée, en intitulés ; vide si la participation n'est plus lisible. */
async function raceLabels(
  context: OutingEquipmentContext,
  participantRaceId: string,
): Promise<readonly string[]> {
  const participation = await context.repositories.participantRaces.findById(participantRaceId);
  if (participation === null) return [];
  const [facts, rows] = await Promise.all([
    context.repositories.publishedFacts.listPublishedByRace(participation.raceId),
    context.repositories.preparation.listEquipment(participantRaceId),
  ]);
  return raceEquipmentLabels(facts, rows);
}

function notIn(taken: ReadonlySet<string>) {
  return (label: string) => !taken.has(labelKey(label));
}

/** La checklist d'une sortie. Lisible avec elle. */
export async function getOutingEquipment(
  context: OutingEquipmentContext,
  input: unknown,
): Promise<OutingEquipmentView> {
  const useCase = 'getOutingEquipment';
  const { outingId } = parseCommand(outingQuery, input, useCase);
  const outing = await loadOwnOuting(context, outingId, useCase);
  const linked = outing.linkedParticipantRaceId;

  const [items, library, decision, entitlements, fromRaceLabels] = await Promise.all([
    context.repositories.outingEquipment.list(outing.id),
    context.repositories.library.listEquipment(context.actor.userId),
    decideOutingEdit(context, outing),
    resolveEntitlements(serviceContext(context), {}),
    linked === null ? Promise.resolve(null) : raceLabels(context, linked),
  ]);

  const taken = new Set(items.map((item) => labelKey(item.label)));
  const ready = items.filter((item) => item.ready).length;

  return {
    items,
    ready,
    total: items.length,
    canEdit: decision.allowed,
    fromLibrary: library
      .filter((item) => !taken.has(labelKey(item.label)))
      .map(({ id, label, category }) => ({ id, label, category })),
    savesToLibrary: can(entitlements, 'library.edit').allowed,
    fromRace:
      linked === null || fromRaceLabels === null
        ? null
        : { participantRaceId: linked, missing: fromRaceLabels.filter(notIn(taken)).length },
  };
}

/**
 * Ajoute une pièce. Rend `false` si la sortie l'a déjà. Avec le Pass Saison, elle
 * rejoint aussi « Mon matériel » si le coureur le laisse coché.
 */
export async function addOutingEquipment(
  context: OutingEquipmentContext,
  input: unknown,
): Promise<boolean> {
  const useCase = 'addOutingEquipment';
  const command = parseCommand(addCommand, input, useCase);
  const outing = await authorizeEdit(context, command.outingId, useCase);
  const label = cleanLabels([command.label])[0] ?? command.label;
  const added = await context.repositories.outingEquipment.add(outing.id, [label]);

  if (command.saveToLibrary) {
    const entitlements = await resolveEntitlements(serviceContext(context), {});
    if (can(entitlements, 'library.edit').allowed) {
      await context.repositories.library.addEquipment(context.actor.userId, newItems([label]));
    }
  }
  return added > 0;
}

export async function setOutingEquipmentReady(
  context: OutingEquipmentContext,
  input: unknown,
): Promise<void> {
  const useCase = 'setOutingEquipmentReady';
  const command = parseCommand(readyCommand, input, useCase);
  const outing = await authorizeEdit(context, command.outingId, useCase);
  await context.repositories.outingEquipment.setReady(
    outing.id,
    command.equipmentId,
    command.ready ? 'ready' : 'not_ready',
  );
}

export async function removeOutingEquipment(
  context: OutingEquipmentContext,
  input: unknown,
): Promise<void> {
  const useCase = 'removeOutingEquipment';
  const command = parseCommand(removeCommand, input, useCase);
  const outing = await authorizeEdit(context, command.outingId, useCase);
  await context.repositories.outingEquipment.remove(outing.id, command.equipmentId);
}

/**
 * Ajoute d'un clic des pièces de « Mon matériel ». Une copie : la retirer de
 * la sortie ne la retire pas de la bibliothèque. Rend le nombre ajouté.
 */
export async function addOutingEquipmentFromLibrary(
  context: OutingEquipmentContext,
  input: unknown,
): Promise<number> {
  const useCase = 'addOutingEquipmentFromLibrary';
  const command = parseCommand(fromLibraryCommand, input, useCase);
  const outing = await authorizeEdit(context, command.outingId, useCase);

  // La RLS ne rend que son propre matériel : un identifiant étranger est ignoré.
  const library = await context.repositories.library.listEquipment(context.actor.userId);
  const wanted = new Set(command.itemIds);
  const labels = cleanLabels(
    library.filter((item) => wanted.has(item.id)).map((item) => item.label),
  );
  return context.repositories.outingEquipment.add(outing.id, labels);
}

/**
 * « Reprendre le matériel de ma course » : celui de l'organisation et le sien,
 * décochés, sans les pièces déjà présentes. La course n'est pas modifiée
 * (§19.5). Rend le nombre ajouté.
 */
export async function copyRaceEquipmentToOuting(
  context: OutingEquipmentContext,
  input: unknown,
): Promise<number> {
  const useCase = 'copyRaceEquipmentToOuting';
  const { outingId } = parseCommand(outingQuery, input, useCase);
  const outing = await authorizeEdit(context, outingId, useCase);
  if (outing.linkedParticipantRaceId === null) {
    throw invalidStateError(useCase, 'sortie sans course liée');
  }
  const labels = await raceLabels(context, outing.linkedParticipantRaceId);
  return context.repositories.outingEquipment.add(outing.id, labels);
}
