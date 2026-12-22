import {
  DbError,
  type AdminRaceCatalogueRecord,
  type AdminRaceCatalogueRepository,
  type AdminRaceDiscoveryRecord,
  type AdminRaceRequestGroupRecord,
  type RaceCatalogueImportRow,
  type RaceCatalogueRepository,
  type RaceCatalogueSearchRecord,
  type RaceRequestOutcome,
  type RaceRequestRecord,
} from '@pluka/db';
import { z } from 'zod';

import {
  forbiddenError,
  invalidStateError,
  notFoundError,
  parseCommand,
  validationError,
} from '../errors.js';
import { createEventWithEditionCommandSchema } from '../event-discovery/event-discovery.js';

/**
 * Catalogue des courses — 00_PRODUCT_SPEC §4.2 · migration 0166.
 *
 * PLUKA connaît d'avance les principales courses, avec le minimum : nom,
 * ville, pays, mois habituel, site officiel. Une course du catalogue n'a ni
 * édition ni épreuve, et rien ne s'y prépare. Le coureur qui la choisit la
 * demande ; PLUKA prépare la fiche, un humain la valide, et le Plan s'ouvre à
 * la publication. Aucun délai n'est promis.
 *
 * Les autorisations vivent dans les fonctions SQL : la demande appartient au
 * compte du jeton, l'import exige le rôle PLUKA admin. Ces use cases valident
 * les entrées à la frontière, rien de plus.
 */

export interface RaceCatalogueContext {
  readonly repositories: { readonly raceCatalogue: RaceCatalogueRepository };
}

export interface AdminRaceCatalogueContext {
  readonly repositories: { readonly adminRaceCatalogue: AdminRaceCatalogueRepository };
}

const searchQuerySchema = z
  .object({
    query: z.string().trim().min(2).max(120),
    limit: z.number().int().min(1).max(50).default(10),
  })
  .strict();

export async function searchRaceCatalogue(
  context: RaceCatalogueContext,
  input: unknown,
): Promise<readonly RaceCatalogueSearchRecord[]> {
  const query = parseCommand(searchQuerySchema, input, 'searchRaceCatalogue');
  return context.repositories.raceCatalogue.search(query.query, query.limit);
}

export async function requestCatalogueRace(
  context: RaceCatalogueContext,
  input: unknown,
): Promise<RaceRequestOutcome> {
  const command = parseCommand(
    z.object({ entryId: z.string().uuid() }).strict(),
    input,
    'requestCatalogueRace',
  );
  return context.repositories.raceCatalogue.requestEntry(command.entryId);
}

const websiteSchema = z
  .string()
  .trim()
  .max(500)
  .transform((value) => (value === '' ? null : value))
  .refine((value) => value === null || /^https?:\/\/\S+$/i.test(value), {
    message: 'une adresse qui commence par https://',
  });

export const unlistedRaceRequestSchema = z
  .object({
    name: z.string().trim().min(2, 'le nom de la course').max(160, '160 caractères au plus'),
    websiteUrl: websiteSchema.nullable().default(null),
    /** `YYYY-MM`, le mois de l'édition que le coureur prépare. */
    month: z
      .string()
      .trim()
      .transform((value) => (value === '' ? null : value))
      .refine((value) => value === null || /^\d{4}-(0[1-9]|1[0-2])$/.test(value), {
        message: 'un mois au format AAAA-MM',
      })
      .nullable()
      .default(null),
  })
  .strict();

export async function requestUnlistedRace(
  context: RaceCatalogueContext,
  input: unknown,
): Promise<RaceRequestOutcome> {
  const command = parseCommand(unlistedRaceRequestSchema, input, 'requestUnlistedRace');
  return context.repositories.raceCatalogue.requestUnlisted({
    name: command.name,
    websiteUrl: command.websiteUrl,
    month: command.month === null ? null : `${command.month}-01`,
  });
}

export async function listMyRaceRequests(
  context: RaceCatalogueContext,
): Promise<readonly RaceRequestRecord[]> {
  return context.repositories.raceCatalogue.listMine(50);
}

// ============================================================
// Administration : import d'un fichier
// ============================================================

/** Au plus autant de lignes par import — la même borne que la fonction SQL. */
export const RACE_CATALOGUE_IMPORT_MAX = 2000;

const MONTHS = [
  'janvier',
  'fevrier',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'aout',
  'septembre',
  'octobre',
  'novembre',
  'decembre',
] as const;

const COLUMN_ALIASES: Readonly<Record<keyof RaceCatalogueImportRow, readonly string[]>> = {
  name: ['nom', 'name', 'course'],
  city: ['ville', 'city', 'lieu'],
  countryCode: ['pays', 'country', 'countrycode'],
  usualMonth: ['mois', 'month', 'usualmonth'],
  websiteUrl: ['site', 'website', 'url', 'websiteurl'],
};

function fold(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Découpe une ligne CSV : guillemets doublés, séparateur donné. */
function splitLine(line: string, separator: string): string[] {
  const cells: string[] = [];
  let current = '';
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (quoted) {
      if (character === '"' && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else if (character === '"') {
        quoted = false;
      } else {
        current += character;
      }
    } else if (character === '"') {
      quoted = true;
    } else if (character === separator) {
      cells.push(current);
      current = '';
    } else {
      current += character;
    }
  }
  cells.push(current);
  return cells.map((cell) => cell.trim());
}

function monthOf(value: string): number | null | 'invalid' {
  if (value === '') return null;
  if (/^\d{1,2}$/.test(value)) {
    const month = Number(value);
    return month >= 1 && month <= 12 ? month : 'invalid';
  }
  const index = MONTHS.indexOf(fold(value) as (typeof MONTHS)[number]);
  return index === -1 ? 'invalid' : index + 1;
}

export interface RaceCatalogueFileError {
  /** Numéro de ligne dans le fichier, en-tête compris. */
  readonly line: number;
  readonly message: string;
}

export interface ParsedRaceCatalogueFile {
  readonly rows: readonly RaceCatalogueImportRow[];
  readonly errors: readonly RaceCatalogueFileError[];
}

/**
 * Lit un fichier de courses.
 *
 * Première ligne : les en-têtes, en français ou en anglais (`nom`, `ville`,
 * `pays`, `mois`, `site`) ; seul `nom` est obligatoire. Séparateur `;`, `,` ou
 * tabulation, deviné sur l'en-tête. Une ligne fautive est signalée avec son
 * numéro et n'empêche pas les autres : le fichier vient d'un tableur, et une
 * coquille ne doit pas faire tout recommencer.
 */
export function parseRaceCatalogueFile(text: string): ParsedRaceCatalogueFile {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/);
  const header = lines[0] ?? '';
  const separator = [';', '\t', ','].reduce((best, candidate) =>
    header.split(candidate).length > header.split(best).length ? candidate : best,
  );

  const headers = splitLine(header, separator).map(fold);
  const position = Object.fromEntries(
    (Object.keys(COLUMN_ALIASES) as (keyof RaceCatalogueImportRow)[]).map((key) => [
      key,
      headers.findIndex((cell) => COLUMN_ALIASES[key].includes(cell)),
    ]),
  ) as Record<keyof RaceCatalogueImportRow, number>;

  if (position.name === -1) {
    return {
      rows: [],
      errors: [{ line: 1, message: 'colonne « nom » introuvable dans l’en-tête' }],
    };
  }

  const rows: RaceCatalogueImportRow[] = [];
  const errors: RaceCatalogueFileError[] = [];
  const cell = (cells: readonly string[], key: keyof RaceCatalogueImportRow): string =>
    position[key] === -1 ? '' : (cells[position[key]] ?? '');

  lines.slice(1).forEach((line, offset) => {
    const lineNumber = offset + 2;
    if (line.trim() === '') return;

    const cells = splitLine(line, separator);
    const name = cell(cells, 'name');
    const city = cell(cells, 'city');
    const country = cell(cells, 'countryCode').toUpperCase();
    const month = monthOf(cell(cells, 'usualMonth'));
    const website = cell(cells, 'websiteUrl');

    if (name.length < 2 || name.length > 160) {
      errors.push({ line: lineNumber, message: 'nom absent ou trop long' });
    } else if (country !== '' && !/^[A-Z]{2}$/.test(country)) {
      errors.push({
        line: lineNumber,
        message: `pays « ${country} » : un code à deux lettres (FR, CH…)`,
      });
    } else if (month === 'invalid') {
      errors.push({ line: lineNumber, message: 'mois : un nombre de 1 à 12 ou son nom' });
    } else if (website !== '' && !/^https?:\/\/\S+$/i.test(website)) {
      errors.push({ line: lineNumber, message: 'site : une adresse qui commence par https://' });
    } else {
      rows.push({
        name,
        city: city === '' ? null : city.slice(0, 120),
        countryCode: country === '' ? null : country,
        usualMonth: month,
        websiteUrl: website === '' ? null : website,
      });
    }
  });

  if (rows.length > RACE_CATALOGUE_IMPORT_MAX) {
    return {
      rows: [],
      errors: [
        ...errors,
        { line: 1, message: `au plus ${String(RACE_CATALOGUE_IMPORT_MAX)} courses par import` },
      ],
    };
  }

  return { rows, errors };
}

export async function importRaceCatalogue(
  context: AdminRaceCatalogueContext,
  input: unknown,
): Promise<{ readonly inserted: number; readonly skipped: number }> {
  const command = parseCommand(
    z
      .object({
        rows: z
          .array(
            z
              .object({
                name: z.string().min(2).max(160),
                city: z.string().max(120).nullable(),
                countryCode: z
                  .string()
                  .regex(/^[A-Z]{2}$/)
                  .nullable(),
                usualMonth: z.number().int().min(1).max(12).nullable(),
                websiteUrl: z
                  .string()
                  .regex(/^https?:\/\/\S+$/i)
                  .nullable(),
              })
              .strict(),
          )
          .min(1)
          .max(RACE_CATALOGUE_IMPORT_MAX),
        label: z
          .string()
          .trim()
          .max(120)
          .transform((value) => (value === '' ? null : value))
          .nullable()
          .default(null),
      })
      .strict(),
    input,
    'importRaceCatalogue',
  );
  return context.repositories.adminRaceCatalogue.importEntries(command.rows, command.label);
}

export async function listAdminRaceCatalogue(
  context: AdminRaceCatalogueContext,
  input: unknown,
): Promise<readonly AdminRaceCatalogueRecord[]> {
  const query = parseCommand(
    z
      .object({
        query: z
          .string()
          .trim()
          .max(120)
          .transform((value) => (value === '' ? null : value))
          .nullable()
          .default(null),
        limit: z.number().int().min(1).max(1000).default(300),
        /** Une seule entrée : la fiche à valider d'une course préparée à l'avance (0174). */
        entryId: z.uuid().nullable().default(null),
      })
      .strict(),
    input,
    'listAdminRaceCatalogue',
  );
  return context.repositories.adminRaceCatalogue.list(query.query, query.limit, query.entryId);
}

// ============================================================
// Administration : la file des courses demandées (0167)
// ============================================================

const requestStatusSchema = z.enum(['pending', 'ready', 'declined']);

/** `catalogue:<uuid>` ou `name:<clé repliée>` — la forme que rend la file. */
const groupKeySchema = z
  .string()
  .regex(/^(catalogue:[0-9a-f-]{36}|name:[a-z0-9]{1,160})$/, 'groupe de demandes invalide');

export async function listAdminRaceRequests(
  context: AdminRaceCatalogueContext,
  input: unknown,
): Promise<readonly AdminRaceRequestGroupRecord[]> {
  const query = parseCommand(
    z.object({ status: requestStatusSchema.default('pending') }).strict(),
    input,
    'listAdminRaceRequests',
  );
  return context.repositories.adminRaceCatalogue.listRequests(query.status);
}

/**
 * La fiche est publiée : les demandes en attente du groupe passent prêtes, et
 * chaque coureur reçoit un avis. La base exige un événement publié.
 */
export async function resolveRaceRequests(
  context: AdminRaceCatalogueContext,
  input: unknown,
): Promise<number> {
  const command = parseCommand(
    z.object({ groupKey: groupKeySchema, eventId: z.string().uuid() }).strict(),
    input,
    'resolveRaceRequests',
  );
  return context.repositories.adminRaceCatalogue.resolveRequests(command.groupKey, command.eventId);
}

/** PLUKA ne prépare pas cette course : pas d'e-mail, Ma saison le dit. */
export async function declineRaceRequests(
  context: AdminRaceCatalogueContext,
  input: unknown,
): Promise<number> {
  const command = parseCommand(
    z.object({ groupKey: groupKeySchema }).strict(),
    input,
    'declineRaceRequests',
  );
  return context.repositories.adminRaceCatalogue.declineRequests(command.groupKey);
}

/**
 * La fiche à valider d'une course demandée (SOURCES_EXTRACTION §11.2, 0168) :
 * l'événement, l'édition et les épreuves partent en brouillon, avec les mêmes
 * règles que la création classique, et la fiche reste liée à la course. Le
 * coureur n'est prévenu qu'au rattachement à la fiche publiée.
 */
export async function createRaceRequestDraftEvent(
  context: AdminRaceCatalogueContext,
  input: unknown,
): Promise<{ readonly eventId: string }> {
  const useCase = 'createRaceRequestDraftEvent';
  const { groupKey, event } = parseCommand(
    z.object({ groupKey: groupKeySchema, event: z.unknown() }).strict(),
    input,
    useCase,
  );
  // Lue à part : ses refus gardent les clés du formulaire (`event.name`,
  // `races.0.startTime`), comme dans la création classique.
  const payload = parseCommand(createEventWithEditionCommandSchema, event, useCase);

  try {
    return {
      eventId: await context.repositories.adminRaceCatalogue.createDraftEvent(groupKey, payload),
    };
  } catch (error) {
    if (!(error instanceof DbError)) throw error;
    if (error.code === 'conflict') {
      throw validationError(useCase, 'slug déjà utilisé', {
        'event.slug': 'ce slug d’événement est déjà utilisé',
      });
    }
    if (error.code === 'invalid_state') {
      throw invalidStateError(useCase, 'cette course a déjà sa fiche');
    }
    if (error.code === 'not_found') {
      throw notFoundError(useCase, 'demande en attente');
    }
    if (error.code === 'permission_denied') throw forbiddenError(useCase);
    throw error;
  }
}

// ============================================================
// Administration : la proposition de l'IA (0169)
// ============================================================

/**
 * Une valeur proposée, la page et la phrase qui la prouvent — la forme que
 * rend le worker (`packages/sources`, `verifyRaceProposal`). Relue ici à la
 * frontière : une proposition qui ne s'y conforme pas n'est pas affichée.
 */
const proven = <T extends z.ZodType>(value: T) =>
  z
    .object({
      value,
      url: z.string().url(),
      quote: z.string().min(1).max(600),
      // Signaux de la lecture (1.3.0) ; un code inconnu est ignoré, pas refusé.
      notes: z.array(z.string().max(40)).max(10).optional(),
    })
    .nullable();

const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const raceProposalViewSchema = z.object({
  version: z.string(),
  eventName: proven(z.string().min(1).max(200)),
  edition: z.object({ startDate: proven(isoDay), endDate: proven(isoDay) }),
  races: z
    .array(
      z.object({
        name: proven(z.string().min(1).max(200)).unwrap(),
        distanceKm: proven(z.number().positive().max(2000)),
        elevationGainM: proven(z.number().int().min(0).max(50000)),
        startDate: proven(isoDay),
        startTime: proven(z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)),
      }),
    )
    .max(20),
  rejected: z.number().int().min(0),
});

export type RaceProposalView = z.infer<typeof raceProposalViewSchema>;
export type ProposedRaceView = RaceProposalView['races'][number];
export type ProvenValue<T> = {
  readonly value: T;
  readonly url: string;
  readonly quote: string;
  readonly notes?: readonly string[] | undefined;
};

export interface RaceRequestDiscoveryView {
  readonly status: 'deferred' | 'queued' | 'running' | 'done' | 'failed';
  readonly siteUrl: string;
  /** Nulle tant que la découverte n'a pas abouti, ou si elle ne se relit pas. */
  readonly proposal: RaceProposalView | null;
  readonly model: string | null;
  readonly finishedAt: string | null;
  readonly errorCode: string | null;
}

const DISCOVERY_STATUSES = ['deferred', 'queued', 'running', 'done', 'failed'] as const;

function discoveryView(record: AdminRaceDiscoveryRecord): RaceRequestDiscoveryView | null {
  const status = DISCOVERY_STATUSES.find((candidate) => candidate === record.status);
  if (status === undefined) return null;
  const proposal = raceProposalViewSchema.safeParse(record.proposal);
  return {
    status,
    siteUrl: record.siteUrl,
    proposal: proposal.success ? proposal.data : null,
    model: record.model,
    finishedAt: record.finishedAt,
    errorCode: record.errorCode,
  };
}

/** La dernière découverte d'une course demandée, pour sa fiche à valider. */
export async function getRaceRequestDiscovery(
  context: AdminRaceCatalogueContext,
  input: unknown,
): Promise<RaceRequestDiscoveryView | null> {
  const { groupKey } = parseCommand(
    z.object({ groupKey: groupKeySchema }).strict(),
    input,
    'getRaceRequestDiscovery',
  );
  const record = await context.repositories.adminRaceCatalogue.getDiscovery(groupKey);
  return record === null ? null : discoveryView(record);
}

/** La lecture du site vue depuis la page d'un événement né d'une course demandée (0172). */
export interface EventRaceDiscoveryView {
  readonly groupKey: string;
  readonly knownSite: string | null;
  readonly discovery: RaceRequestDiscoveryView | null;
}

/**
 * Pour un événement né d'une course demandée : sa course et sa dernière
 * lecture du site — SOURCES_EXTRACTION §11.2, décision du 2026-12-17.
 * `null` pour tout autre événement.
 */
export async function getEventRaceDiscovery(
  context: AdminRaceCatalogueContext,
  input: unknown,
): Promise<EventRaceDiscoveryView | null> {
  const { eventId } = parseCommand(
    z.object({ eventId: z.uuid() }).strict(),
    input,
    'getEventRaceDiscovery',
  );
  const record = await context.repositories.adminRaceCatalogue.getEventDiscovery(eventId);
  if (record === null) return null;
  return {
    groupKey: record.groupKey,
    knownSite: record.knownSite,
    discovery: record.discovery === null ? null : discoveryView(record.discovery),
  };
}

/** Un nom d'épreuve comparable : sans accents, sans casse, sans ponctuation ni espaces. */
function raceNameKey(name: string): string {
  return name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Les épreuves proposées absentes de la fiche — §11.2 (2026-12-17). Une
 * épreuve dont le nom figure déjà sur l'édition n'est pas reproposée ; la
 * comparaison ignore accents, casse et espaces (« Saintélyon » = « SaintéLyon »).
 */
export function missingProposedRaces(
  proposal: RaceProposalView,
  existingNames: readonly string[],
): readonly ProposedRaceView[] {
  const existing = new Set(existingNames.map(raceNameKey));
  const seen = new Set<string>();
  return proposal.races.filter((race) => {
    const key = raceNameKey(race.name.value);
    if (key === '' || existing.has(key) || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Relancer la lecture du site, ou la lancer avec l'adresse que l'équipe donne
 * pour une course qui n'en avait pas. Hors plafond quotidien : un geste humain.
 */
export async function launchRaceRequestDiscovery(
  context: AdminRaceCatalogueContext,
  input: unknown,
): Promise<{ readonly discoveryId: string }> {
  const useCase = 'launchRaceRequestDiscovery';
  const command = parseCommand(
    z
      .object({
        groupKey: groupKeySchema,
        siteUrl: z
          .string()
          .trim()
          .max(500)
          .transform((value) => (value === '' ? null : value))
          .pipe(
            z
              .string()
              .url({ error: 'adresse attendue, https://…' })
              .regex(/^https?:\/\//i)
              .nullable(),
          )
          .nullable()
          .default(null),
      })
      .strict(),
    input,
    useCase,
  );

  try {
    return {
      discoveryId: await context.repositories.adminRaceCatalogue.launchDiscovery(
        command.groupKey,
        command.siteUrl,
      ),
    };
  } catch (error) {
    if (!(error instanceof DbError)) throw error;
    if (error.code === 'invalid_state') {
      throw invalidStateError(useCase, 'lecture déjà en cours, ou course sans site officiel');
    }
    if (error.code === 'not_found') throw notFoundError(useCase, 'demande en attente');
    if (error.code === 'permission_denied') throw forbiddenError(useCase);
    throw error;
  }
}
