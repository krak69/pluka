import type { EventSiteEditingRepository, IdentityRepository } from '@pluka/db';
import { z } from 'zod';

import { assertPlatformAdmin } from '../authorization/organization-role.js';
import { invalidStateError, notFoundError, parseCommand } from '../errors.js';

/**
 * Le site de l'événement vu par l'équipe PLUKA (EVENT_SITE, migration 0049).
 *
 * L'organisation met son site en ligne et le retire. La **suspension** est
 * à PLUKA seul : la base la refuse à tout autre (`set_event_site_status`).
 * Un site suspendu est hors ligne, et l'organisation ne peut plus le remettre
 * en ligne tant que PLUKA n'a pas levé la suspension.
 *
 * Décision produit du 2026-12-16 : lever la suspension ramène le site en
 * **brouillon**. Il reste hors ligne ; l'organisation le remet en ligne
 * elle-même, après correction. PLUKA ne republie jamais à sa place.
 */

export interface EventSiteAdministrationContext {
  readonly repositories: {
    readonly eventSiteEditing: Pick<EventSiteEditingRepository, 'findSite' | 'setStatus'>;
    readonly identity: IdentityRepository;
  };
  readonly actor: { readonly userId: string };
}

export type EventSiteAdministrationStatus = 'none' | 'draft' | 'published' | 'suspended';

export interface EventSiteAdministration {
  /** `none` : l'organisation n'a pas encore enregistré de site. */
  readonly status: EventSiteAdministrationStatus;
  readonly publishedAt: string | null;
}

const eventQuerySchema = z.object({ eventId: z.string().uuid() }).strict();

/**
 * Lecture : admin PLUKA. Support n'y entre pas — la policy de `event_sites`
 * (0049) ne s'ouvre qu'à `is_pluka_admin()`. Le laisser lire rendrait
 * « pas encore créé » pour un site qui existe.
 */
export async function getEventSiteAdministration(
  context: EventSiteAdministrationContext,
  input: unknown,
): Promise<EventSiteAdministration> {
  const useCase = 'getEventSiteAdministration';
  const { eventId } = parseCommand(eventQuerySchema, input, useCase);

  await assertPlatformAdmin(context.repositories, context.actor, useCase);

  const site = await context.repositories.eventSiteEditing.findSite(eventId);
  if (site === null) return { status: 'none', publishedAt: null };
  return { status: site.status, publishedAt: site.publishedAt };
}

/** Suspendre : admin PLUKA. Le site passe hors ligne, quel que soit son état. */
export async function suspendEventSite(
  context: EventSiteAdministrationContext,
  input: unknown,
): Promise<void> {
  const useCase = 'suspendEventSite';
  const { eventId } = parseCommand(eventQuerySchema, input, useCase);

  await assertPlatformAdmin(context.repositories, context.actor, useCase);

  const site = await context.repositories.eventSiteEditing.findSite(eventId);
  if (site === null) throw notFoundError(useCase, 'site de l’événement');
  if (site.status === 'suspended') throw invalidStateError(useCase, 'site déjà suspendu');

  await context.repositories.eventSiteEditing.setStatus(eventId, 'suspended');
}

/** Lever la suspension : admin PLUKA. Le site revient en brouillon, jamais en ligne. */
export async function liftEventSiteSuspension(
  context: EventSiteAdministrationContext,
  input: unknown,
): Promise<void> {
  const useCase = 'liftEventSiteSuspension';
  const { eventId } = parseCommand(eventQuerySchema, input, useCase);

  await assertPlatformAdmin(context.repositories, context.actor, useCase);

  const site = await context.repositories.eventSiteEditing.findSite(eventId);
  if (site === null) throw notFoundError(useCase, 'site de l’événement');
  if (site.status !== 'suspended') throw invalidStateError(useCase, 'site non suspendu');

  await context.repositories.eventSiteEditing.setStatus(eventId, 'draft');
}
