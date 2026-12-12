import { DbError, type OfficialChangeRecord, type OfficialChangeRepository } from '@pluka/db';
import { z } from 'zod';

import { forbiddenError, notFoundError, parseCommand } from '../errors.js';

/**
 * Les changements officiels de sa course, côté coureur — 00_PRODUCT_SPEC §17.4
 * et §35, SOURCES_EXTRACTION §46, migration 0149.
 *
 * Informer, jamais muter : ces use cases lisent ce qui a changé et notent que
 * le coureur en a pris connaissance. Rien dans le Plan, la Nutrition ou la
 * Préparation n'est touché ici — le coureur décide de ce qu'il ajuste.
 *
 * Aucun droit n'est demandé : l'information officielle n'est jamais payante
 * (04_ENTITLEMENTS §6, AGENTS §22).
 */
export interface OfficialChangeContext {
  readonly repositories: { readonly officialChanges: OfficialChangeRepository };
}

const command = z.object({ participantRaceId: z.uuid() });

function translate(error: unknown, useCase: string): unknown {
  if (!(error instanceof DbError)) return error;
  if (error.code === 'not_found') return notFoundError(useCase, 'participation');
  if (error.code === 'permission_denied') return forbiddenError(useCase);
  return error;
}

export async function listOfficialChanges(
  context: OfficialChangeContext,
  input: unknown,
): Promise<readonly OfficialChangeRecord[]> {
  const useCase = 'listOfficialChanges';
  const { participantRaceId } = parseCommand(command, input, useCase);

  try {
    return await context.repositories.officialChanges.list(participantRaceId);
  } catch (error) {
    throw translate(error, useCase);
  }
}

export async function acknowledgeOfficialChanges(
  context: OfficialChangeContext,
  input: unknown,
): Promise<void> {
  const useCase = 'acknowledgeOfficialChanges';
  const { participantRaceId } = parseCommand(command, input, useCase);

  try {
    await context.repositories.officialChanges.acknowledge(participantRaceId);
  } catch (error) {
    throw translate(error, useCase);
  }
}
