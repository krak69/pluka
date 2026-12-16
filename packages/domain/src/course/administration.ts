import type {
  EditionRecord,
  EditionStatusTransitionRecord,
  EventRecord,
  EventStatusTransitionRecord,
  RaceRecord,
  RaceStatusTransitionRecord,
} from '@pluka/db';

import { assertPlatformStaff } from '../authorization/organization-role.js';
import { notFoundError, parseCommand } from '../errors.js';
import {
  getEditionAdministrationQuerySchema,
  getEventAdministrationQuerySchema,
  getRaceAdministrationQuerySchema,
  listEventsForAdministrationQuerySchema,
} from './commands.js';
import type { CourseContext } from './use-cases.js';

/**
 * Lectures d'administration de la base courses — 00_PRODUCT_SPEC §3.5.
 *
 * Séparées des use cases produit parce qu'elles répondent à une autre
 * question : non pas « que puis-je voir en tant que participant ou
 * organisation », mais « que contient la base ». Elles traversent donc les
 * brouillons et les événements sans organisation gestionnaire, et sont
 * ouvertes à toute l'équipe PLUKA, support compris (0035) — ce sont des
 * lectures.
 *
 * Le rôle est relu en base à chaque appel (03_PRIVACY_RLS §11, §178) — comme
 * partout ailleurs dans ce paquet.
 *
 * §104 en fixe la limite : « le simple statut pluka_admin ne doit pas
 * transformer toutes les données en contenu courant de l'admin UI ». Ces
 * lectures s'arrêtent au référentiel de course. Aucune ne touche à un
 * participant, à un Plan, à une Nutrition ni à une Assistance.
 */

export interface EventAdministration {
  readonly event: EventRecord;
  readonly editions: readonly EditionRecord[];
  /** Journal des transitions — §4.1, « qui, quand, depuis quel statut ». */
  readonly history: readonly EventStatusTransitionRecord[];
}

export interface EditionAdministration {
  readonly event: EventRecord;
  readonly edition: EditionRecord;
  readonly races: readonly RaceRecord[];
  readonly history: readonly EditionStatusTransitionRecord[];
}

export async function listEventsForAdministration(
  context: CourseContext,
  input: unknown,
): Promise<readonly EventRecord[]> {
  const useCase = 'listEventsForAdministration';
  const query = parseCommand(listEventsForAdministrationQuerySchema, input, useCase);

  await assertPlatformStaff(context.repositories, context.actor, useCase);

  return context.repositories.events.list(query.limit);
}

/** Une ligne de la liste admin des événements : l'édition à suivre et son nombre d'épreuves. */
export interface EventListEntry {
  readonly event: EventRecord;
  /**
   * L'édition à suivre : la prochaine qui n'est pas passée, sinon la plus
   * récente. Nulle pour un événement sans édition.
   */
  readonly edition: EditionRecord | null;
  /** Vraie quand `edition` est déjà passée : aucune édition à venir. */
  readonly editionIsPast: boolean;
  readonly racesCount: number;
  readonly editionsCount: number;
}

/** L'édition à suivre parmi celles d'un événement, `today` au format AAAA-MM-JJ. */
export function editionToFollow(
  editions: readonly EditionRecord[],
  today: string,
): { readonly edition: EditionRecord | null; readonly isPast: boolean } {
  const upcoming = editions
    .filter((edition) => (edition.endDate ?? edition.startDate) >= today)
    .sort((left, right) => left.startDate.localeCompare(right.startDate))[0];
  if (upcoming !== undefined) return { edition: upcoming, isPast: false };

  const latest = [...editions].sort((left, right) =>
    right.startDate.localeCompare(left.startDate),
  )[0];
  return { edition: latest ?? null, isPast: latest !== undefined };
}

/**
 * La liste admin des événements, chacun avec l'édition à suivre — trois
 * requêtes pour toute la liste, jamais une par événement (AGENTS §95).
 * `today` est passé : le domaine ne lit pas l'horloge.
 */
export async function listEventEntriesForAdministration(
  context: CourseContext,
  input: unknown,
  today: string,
): Promise<readonly EventListEntry[]> {
  const events = await listEventsForAdministration(context, input);
  const editions = await context.repositories.editions.listByEvents(
    events.map((event) => event.id),
  );

  const byEvent = new Map<string, EditionRecord[]>();
  for (const edition of editions) {
    const list = byEvent.get(edition.eventId) ?? [];
    list.push(edition);
    byEvent.set(edition.eventId, list);
  }

  const followed = new Map(
    events.map((event) => [event.id, editionToFollow(byEvent.get(event.id) ?? [], today)]),
  );
  const followedIds = [...followed.values()]
    .map((entry) => entry.edition?.id)
    .filter((id): id is string => id !== undefined);
  const races = await context.repositories.races.listByEditions(followedIds);

  return events.map((event) => {
    const { edition, isPast } = followed.get(event.id) ?? { edition: null, isPast: false };
    return {
      event,
      edition,
      editionIsPast: isPast,
      racesCount:
        edition === null ? 0 : races.filter((race) => race.editionId === edition.id).length,
      editionsCount: byEvent.get(event.id)?.length ?? 0,
    };
  });
}

export async function getEventAdministration(
  context: CourseContext,
  input: unknown,
): Promise<EventAdministration> {
  const useCase = 'getEventAdministration';
  const query = parseCommand(getEventAdministrationQuerySchema, input, useCase);

  await assertPlatformStaff(context.repositories, context.actor, useCase);

  const event = await context.repositories.events.findById(query.eventId);
  if (event === null) throw notFoundError(useCase, 'événement');

  return {
    event,
    editions: await context.repositories.editions.listByEvent(event.id),
    history: await context.repositories.eventStatusTransitions.listByEvent(event.id, query.limit),
  };
}

export async function getEditionAdministration(
  context: CourseContext,
  input: unknown,
): Promise<EditionAdministration> {
  const useCase = 'getEditionAdministration';
  const query = parseCommand(getEditionAdministrationQuerySchema, input, useCase);

  await assertPlatformStaff(context.repositories, context.actor, useCase);

  const edition = await context.repositories.editions.findById(query.editionId);
  if (edition === null) throw notFoundError(useCase, 'édition');

  const event = await context.repositories.events.findById(edition.eventId);
  if (event === null) throw notFoundError(useCase, 'événement');

  return {
    event,
    edition,
    races: await context.repositories.races.listByEdition(edition.id),
    history: await context.repositories.editionStatusTransitions.listByEdition(
      edition.id,
      query.limit,
    ),
  };
}

export interface RaceAdministration {
  readonly event: EventRecord;
  readonly edition: EditionRecord;
  readonly race: RaceRecord;
  readonly history: readonly RaceStatusTransitionRecord[];
}

/**
 * Épreuve vue depuis l'administration — 00_PRODUCT_SPEC §3.5, §4.1.
 *
 * Distincte de `getRaceOverview`, qui répond à « cette personne peut-elle voir
 * cette course » et rend `not_found` à qui n'y a pas droit. Ici la question
 * est « qu'y a-t-il dans la base », et la réponse à un non-administrateur est
 * un refus franc : l'écran d'administration ne doit pas se comporter comme
 * une page publique.
 */
export async function getRaceAdministration(
  context: CourseContext,
  input: unknown,
): Promise<RaceAdministration> {
  const useCase = 'getRaceAdministration';
  const query = parseCommand(getRaceAdministrationQuerySchema, input, useCase);

  await assertPlatformStaff(context.repositories, context.actor, useCase);

  const race = await context.repositories.races.findById(query.raceId);
  if (race === null) throw notFoundError(useCase, 'épreuve');

  const edition = await context.repositories.editions.findById(race.editionId);
  if (edition === null) throw notFoundError(useCase, 'édition');

  const event = await context.repositories.events.findById(edition.eventId);
  if (event === null) throw notFoundError(useCase, 'événement');

  return {
    event,
    edition,
    race,
    history: await context.repositories.raceStatusTransitions.listByRace(race.id, query.limit),
  };
}
