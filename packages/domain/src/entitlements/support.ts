import { z } from 'zod';

import { DbError, type SupportEntitlementRepositories } from '@pluka/db';

import type { Actor } from '../authorization/organization-role.js';
import {
  conflictError,
  forbiddenError,
  invalidStateError,
  notFoundError,
  parseCommand,
  validationError,
} from '../errors.js';

/**
 * Droits accordés par le support — 04_ENTITLEMENTS §95-96 · migration 0161.
 *
 * Décision du 2026-12-16 : un Race Pass sur une course du coureur, ou un
 * Pass Saison global temporaire ; toujours une date de fin et une raison interne.
 * Révoquer et changer la date de fin ne visent que les droits `support`.
 *
 * La garde admin PLUKA (Support exclu), la portée et les doublons sont
 * tranchés en base ; le domaine valide la saisie et traduit les refus.
 */

export interface SupportEntitlementContext {
  readonly repositories: SupportEntitlementRepositories;
  /** Non consulté : la base lit l'acteur dans le jeton. */
  readonly actor: Actor;
  readonly now: () => Date;
}

export const SUPPORT_REASON_MAX = 500;

const reasonSchema = z
  .string()
  .trim()
  .min(1, { error: 'Indique la raison interne.' })
  .max(SUPPORT_REASON_MAX, {
    error: `${String(SUPPORT_REASON_MAX)} caractères au plus.`,
  });

const endsOnSchema = z.iso.date({ error: 'Choisis une date de fin.' });

export const grantSupportEntitlementCommandSchema = z
  .object({
    userId: z.string().uuid(),
    kind: z.enum(['race_pass', 'plus'], { error: 'Choisis Race Pass ou Pass Saison.' }),
    /** Obligatoire pour un Race Pass, absent pour le Pass Saison. */
    participantRaceId: z.string().uuid().optional(),
    /** Dernier jour d'accès, en date civile. */
    endsOn: endsOnSchema,
    reason: reasonSchema,
  })
  .strict();

export const setSupportEntitlementEndCommandSchema = z
  .object({ entitlementId: z.string().uuid(), endsOn: endsOnSchema })
  .strict();

export const revokeSupportEntitlementCommandSchema = z
  .object({ entitlementId: z.string().uuid(), reason: reasonSchema })
  .strict();

/**
 * Le dernier instant d'un jour civil, heure de Paris : l'accès vaut jusqu'au
 * bout du jour choisi, été comme hiver.
 */
export function endOfParisDay(day: string): Date {
  const probe = new Date(`${day}T12:00:00Z`);
  const zone = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris',
    timeZoneName: 'longOffset',
  })
    .formatToParts(probe)
    .find((part) => part.type === 'timeZoneName')?.value;
  const offset = zone === undefined || zone === 'GMT' ? '+00:00' : zone.slice(3);
  return new Date(`${day}T23:59:59${offset}`);
}

function futureEnd(useCase: string, endsOn: string, now: Date): string {
  const endsAt = endOfParisDay(endsOn);
  if (endsAt.getTime() <= now.getTime()) {
    throw validationError(useCase, 'date de fin passée', {
      endsOn: 'La date de fin doit être dans le futur.',
    });
  }
  return endsAt.toISOString();
}

function translate(error: unknown, useCase: string): unknown {
  if (!(error instanceof DbError)) return error;

  const translated: Partial<Record<DbError['code'], Error>> = {
    permission_denied: forbiddenError(useCase),
    not_found: notFoundError(useCase, 'droit, compte ou course'),
    conflict: conflictError(
      useCase,
      'ce compte est déjà couvert : un droit en cours existe pour cette course ou le Pass Saison',
    ),
    invalid_state: invalidStateError(
      useCase,
      'ce droit est clos, ou n’a pas été accordé par PLUKA',
    ),
  };

  return translated[error.code] ?? error;
}

export async function grantSupportEntitlement(
  context: SupportEntitlementContext,
  input: unknown,
): Promise<string> {
  const useCase = 'grantSupportEntitlement';
  const command = parseCommand(grantSupportEntitlementCommandSchema, input, useCase);

  if (command.kind === 'race_pass' && command.participantRaceId === undefined) {
    throw validationError(useCase, 'course manquante', {
      participantRaceId: 'Choisis la course du Race Pass.',
    });
  }

  const endsAt = futureEnd(useCase, command.endsOn, context.now());

  try {
    return await context.repositories.supportEntitlements.grant({
      userId: command.userId,
      kind: command.kind,
      participantRaceId: command.kind === 'plus' ? null : (command.participantRaceId ?? null),
      endsAt,
      reason: command.reason,
    });
  } catch (error) {
    throw translate(error, useCase);
  }
}

export async function setSupportEntitlementEnd(
  context: SupportEntitlementContext,
  input: unknown,
): Promise<void> {
  const useCase = 'setSupportEntitlementEnd';
  const command = parseCommand(setSupportEntitlementEndCommandSchema, input, useCase);
  const endsAt = futureEnd(useCase, command.endsOn, context.now());

  try {
    await context.repositories.supportEntitlements.setEnd(command.entitlementId, endsAt);
  } catch (error) {
    throw translate(error, useCase);
  }
}

export async function revokeSupportEntitlement(
  context: SupportEntitlementContext,
  input: unknown,
): Promise<void> {
  const useCase = 'revokeSupportEntitlement';
  const command = parseCommand(revokeSupportEntitlementCommandSchema, input, useCase);

  try {
    await context.repositories.supportEntitlements.revoke(command.entitlementId, command.reason);
  } catch (error) {
    throw translate(error, useCase);
  }
}
