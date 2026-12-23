import { z } from 'zod';

import type {
  BagRepositories,
  BagTemplateRecord,
  BagTemplateRepositories,
  EntitlementRepositories,
} from '@pluka/db';

import type { Actor } from '../authorization/organization-role.js';
import type { Capability } from '../entitlements/capabilities.js';
import { can } from '../entitlements/resolver.js';
import { authorizeCapability, resolveEntitlements } from '../entitlements/use-cases.js';
import { notFoundError, parseCommand, validationError } from '../errors.js';
import { cleanLabels, labelKey } from './equipment-library.js';

/**
 * Modèles de sacs — 00_PRODUCT_SPEC §20 ; 04_ENTITLEMENTS §48 ; 02_DATA_MODEL
 * §17.1 ; migration 0147 ; décisions produit du 2026-12-11.
 *
 * Un modèle est un nom et une liste de pièces (intitulé, quantité) : « Sac
 * d'assistance nuit », « Drop bag base vie ». Ni point de course — il
 * appartient à une course —, ni produit Nutrition — ils suivent la stratégie
 * (NUTRITION_ENGINE §54).
 *
 * Droits, comme « Mon matériel » : lire ses modèles est gratuit
 * (`library.read`, un Pass Saison expiré garde les siens) ; les créer, les garder
 * depuis un sac de course, les modifier et les retirer relève du Pass Saison
 * (`library.edit`). Remplir un sac de course depuis un modèle est un geste de
 * la course (`preparation.edit_advanced`, Race Pass) : voir `fillBagFromTemplate`
 * dans la Préparation.
 */

export interface BagTemplatesContext {
  readonly repositories: BagTemplateRepositories &
    EntitlementRepositories &
    Partial<BagRepositories>;
  readonly actor: Actor;
  readonly now: () => Date;
  readonly disabledCapabilities?: ReadonlySet<Capability>;
}

export interface BagTemplateItem {
  readonly label: string;
  readonly quantity: number;
}

export interface BagTemplateView {
  readonly id: string;
  readonly name: string;
  readonly items: readonly BagTemplateItem[];
}

export interface MyBagTemplates {
  readonly templates: readonly BagTemplateView[];
  /** Peut créer, modifier et retirer des modèles (Pass Saison). */
  readonly canEdit: boolean;
}

export const BAG_TEMPLATE_NAME_MAX = 80;
export const BAG_TEMPLATE_ITEMS_MAX = 100;

const quantity = z.number().int().min(1).max(99);
const label = z.string().trim().min(1).max(120);

/** Le payload d'un modèle, version 1 (0147). Validé à la lecture. */
const payloadV1 = z.object({
  version: z.literal(1),
  items: z.array(z.object({ label, quantity })).max(BAG_TEMPLATE_ITEMS_MAX),
});

/** Le contenu d'un modèle ; un payload illisible rend un modèle vide plutôt qu'une erreur. */
export function bagTemplateItems(payload: unknown): readonly BagTemplateItem[] {
  const parsed = payloadV1.safeParse(payload);
  return parsed.success ? parsed.data.items : [];
}

/**
 * Une liste propre : intitulés nettoyés, sans doublon à la casse près — le
 * premier gagne, avec sa quantité.
 */
export function cleanTemplateItems(items: readonly BagTemplateItem[]): BagTemplateItem[] {
  const seen = new Set<string>();
  const clean: BagTemplateItem[] = [];
  for (const item of items) {
    const [text] = cleanLabels([item.label]);
    if (text === undefined || seen.has(labelKey(text))) continue;
    seen.add(labelKey(text));
    clean.push({ label: text, quantity: item.quantity });
  }
  return clean.slice(0, BAG_TEMPLATE_ITEMS_MAX);
}

function payloadOf(items: readonly BagTemplateItem[]) {
  return { version: 1 as const, items: items.map((item) => ({ ...item })) };
}

function viewOf(record: BagTemplateRecord): BagTemplateView {
  return { id: record.id, name: record.name, items: bagTemplateItems(record.payload) };
}

// ------------------------------------------------------------
// Commandes
// ------------------------------------------------------------

const name = z.string().trim().min(1).max(BAG_TEMPLATE_NAME_MAX);

const createCommand = z
  .object({
    name,
    labels: z.array(z.string().max(120)).max(BAG_TEMPLATE_ITEMS_MAX).default([]),
  })
  .strict();

const fromBagCommand = z
  .object({
    participantRaceId: z.uuid(),
    bagId: z.uuid(),
    name: name.optional(),
  })
  .strict();

const templateCommand = z.object({ templateId: z.uuid() }).strict();

const renameCommand = z.object({ templateId: z.uuid(), name }).strict();

const addItemsCommand = z
  .object({
    templateId: z.uuid(),
    labels: z.array(z.string().max(120)).min(1).max(BAG_TEMPLATE_ITEMS_MAX),
    quantity: quantity.default(1),
  })
  .strict();

const itemCommand = z
  .object({ templateId: z.uuid(), label: z.string().trim().min(1).max(120) })
  .strict();

function serviceContext(context: BagTemplatesContext) {
  return {
    repositories: context.repositories,
    actor: context.actor,
    now: context.now,
    ...(context.disabledCapabilities === undefined
      ? {}
      : { disabledCapabilities: context.disabledCapabilities }),
  };
}

async function authorizeEdit(context: BagTemplatesContext): Promise<void> {
  await authorizeCapability(serviceContext(context), { capability: 'library.edit' });
}

async function mine(
  context: BagTemplatesContext,
  templateId: string,
  useCase: string,
): Promise<BagTemplateView> {
  // La RLS ne rend que ses propres modèles : celui d'un autre est introuvable.
  const record = await context.repositories.bagTemplates.findById(templateId);
  if (record === null) throw notFoundError(useCase, 'modèle de sac');
  return viewOf(record);
}

// ------------------------------------------------------------
// Lecture — gratuite
// ------------------------------------------------------------

export async function listMyBagTemplates(context: BagTemplatesContext): Promise<MyBagTemplates> {
  const [records, entitlements] = await Promise.all([
    context.repositories.bagTemplates.list(context.actor.userId),
    resolveEntitlements(serviceContext(context), {}),
  ]);
  return {
    templates: records.map(viewOf),
    canEdit: can(entitlements, 'library.edit').allowed,
  };
}

// ------------------------------------------------------------
// Écritures — Pass Saison
// ------------------------------------------------------------

/** « Créer un modèle » : un nom, et des pièces une par ligne. Rend son identifiant. */
export async function createBagTemplate(
  context: BagTemplatesContext,
  input: unknown,
): Promise<string> {
  const command = parseCommand(createCommand, input, 'createBagTemplate');
  await authorizeEdit(context);
  const items = cleanTemplateItems(command.labels.map((text) => ({ label: text, quantity: 1 })));
  return context.repositories.bagTemplates.create(
    context.actor.userId,
    command.name,
    payloadOf(items),
  );
}

/**
 * « Garder comme modèle » : une copie des pièces d'un sac de course, avec leurs
 * quantités. Sans coches, sans point, sans ce que la Nutrition y range. Le
 * modèle ne suit pas le sac, et l'inverse. Rend son identifiant.
 */
export async function saveBagAsTemplate(
  context: BagTemplatesContext,
  input: unknown,
): Promise<string> {
  const useCase = 'saveBagAsTemplate';
  const command = parseCommand(fromBagCommand, input, useCase);
  await authorizeEdit(context);
  // Lire le sac reste un droit de la course : on ne copie que ce qu'on peut voir.
  await authorizeCapability(serviceContext(context), {
    capability: 'preparation.read',
    participantRaceId: command.participantRaceId,
  });

  const bagsRepository = context.repositories.bags;
  if (bagsRepository === undefined) throw notFoundError(useCase, 'sac');
  const bag = (await bagsRepository.listBags(command.participantRaceId)).find(
    (candidate) => candidate.id === command.bagId,
  );
  if (bag === undefined) throw notFoundError(useCase, 'sac');

  const items = cleanTemplateItems(
    bag.items.map((item) => ({
      label: item.label,
      quantity: Math.max(1, Math.round(item.quantity)),
    })),
  );
  if (items.length === 0) {
    throw validationError(useCase, 'ce sac est vide : mets-y d’abord quelque chose', {
      bagId: 'ce sac est vide : mets-y d’abord quelque chose',
    });
  }

  return context.repositories.bagTemplates.create(
    context.actor.userId,
    command.name ?? bag.name,
    payloadOf(items),
  );
}

export async function renameBagTemplate(
  context: BagTemplatesContext,
  input: unknown,
): Promise<void> {
  const useCase = 'renameBagTemplate';
  const command = parseCommand(renameCommand, input, useCase);
  await authorizeEdit(context);
  const template = await mine(context, command.templateId, useCase);
  await context.repositories.bagTemplates.update(
    template.id,
    command.name,
    payloadOf(template.items),
  );
}

/** Ajoute des pièces à un modèle ; ce qui y est déjà est ignoré. Rend le nombre ajouté. */
export async function addBagTemplateItems(
  context: BagTemplatesContext,
  input: unknown,
): Promise<number> {
  const useCase = 'addBagTemplateItems';
  const command = parseCommand(addItemsCommand, input, useCase);
  await authorizeEdit(context);
  const template = await mine(context, command.templateId, useCase);

  const inside = new Set(template.items.map((item) => labelKey(item.label)));
  const fresh = cleanLabels(command.labels).filter((text) => !inside.has(labelKey(text)));
  if (cleanLabels(command.labels).length === 0) {
    throw validationError(useCase, 'écris ce que contient ce sac', {
      label: 'écris ce que contient ce sac',
    });
  }
  if (template.items.length + fresh.length > BAG_TEMPLATE_ITEMS_MAX) {
    const message = `un modèle tient ${String(BAG_TEMPLATE_ITEMS_MAX)} pièces au plus`;
    throw validationError(useCase, message, { label: message });
  }

  await context.repositories.bagTemplates.update(
    template.id,
    template.name,
    payloadOf([
      ...template.items,
      ...fresh.map((text) => ({ label: text, quantity: command.quantity })),
    ]),
  );
  return fresh.length;
}

export async function removeBagTemplateItem(
  context: BagTemplatesContext,
  input: unknown,
): Promise<void> {
  const useCase = 'removeBagTemplateItem';
  const command = parseCommand(itemCommand, input, useCase);
  await authorizeEdit(context);
  const template = await mine(context, command.templateId, useCase);
  const key = labelKey(command.label);
  await context.repositories.bagTemplates.update(
    template.id,
    template.name,
    payloadOf(template.items.filter((item) => labelKey(item.label) !== key)),
  );
}

/** Retirer un modèle ne touche aucun sac de course : ils en sont des copies. */
export async function removeBagTemplate(
  context: BagTemplatesContext,
  input: unknown,
): Promise<void> {
  const command = parseCommand(templateCommand, input, 'removeBagTemplate');
  await authorizeEdit(context);
  // La RLS borne la suppression à ses propres modèles.
  await context.repositories.bagTemplates.remove(command.templateId);
}
