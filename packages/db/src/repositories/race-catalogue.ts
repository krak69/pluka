import { DbError, mapPostgrestError, type PostgrestLikeError } from '../errors.js';
import type { Json } from '../generated/database.types.js';
import { defineRepository } from '../repository.js';

/*
 * Catalogue des courses et demandes des coureurs — migration 0166.
 *
 * Le catalogue nomme les courses que PLUKA connaît sans en avoir encore la
 * fiche. Un coureur en demande une, ou signale une course absente ; la
 * demande lui appartient et lui seul la lit (RLS). Rien ne s'écrit par les
 * tables : deux fonctions, qui appliquent le plafond quotidien.
 */

export interface RaceCatalogueSearchRecord {
  readonly id: string;
  readonly name: string;
  readonly city: string | null;
  readonly countryCode: string | null;
  readonly usualMonth: number | null;
  readonly websiteUrl: string | null;
  /** Le coureur l'a déjà demandée. */
  readonly requested: boolean;
}

export type RaceRequestStatus = 'pending' | 'ready' | 'declined';

export interface RaceRequestRecord {
  readonly id: string;
  /** Le nom du catalogue, ou celui que le coureur a saisi. */
  readonly name: string;
  readonly fromCatalogue: boolean;
  readonly city: string | null;
  readonly countryCode: string | null;
  /** Mois de la course, 1–12 : celui donné par le coureur, sinon le mois habituel du catalogue. */
  readonly month: number | null;
  readonly websiteUrl: string | null;
  readonly status: RaceRequestStatus;
  /** La fiche rattachée, une fois la demande prête (0167). */
  readonly eventName: string | null;
  readonly createdAt: string;
}

export interface UnlistedRaceRequestInput {
  readonly name: string;
  readonly websiteUrl: string | null;
  /** Premier jour du mois annoncé, `YYYY-MM-01`. */
  readonly month: string | null;
}

export type RaceRequestOutcome = 'requested' | 'limited';

export interface RaceCatalogueRepository {
  search(term: string, limit: number): Promise<readonly RaceCatalogueSearchRecord[]>;
  requestEntry(entryId: string): Promise<RaceRequestOutcome>;
  requestUnlisted(input: UnlistedRaceRequestInput): Promise<RaceRequestOutcome>;
  listMine(limit: number): Promise<readonly RaceRequestRecord[]>;
}

function outcomeOf(data: unknown): RaceRequestOutcome {
  return data === 'limited' ? 'limited' : 'requested';
}

export const raceCatalogueRepository = defineRepository<RaceCatalogueRepository>((context) => ({
  async search(term, limit) {
    const operation = 'search_race_catalogue';
    const result = await context.client.rpc(operation, { p_query: term, p_limit: limit });
    if (result.error !== null) {
      throw mapPostgrestError(result.error as PostgrestLikeError, operation);
    }

    return (result.data ?? []).map((row) => ({
      id: row.id,
      name: row.name,
      city: row.city,
      countryCode: row.country_code,
      usualMonth: row.usual_month,
      websiteUrl: row.website_url,
      requested: row.requested === true,
    }));
  },

  async requestEntry(entryId) {
    const operation = 'request_catalogue_race';
    const result = await context.client.rpc(operation, { p_entry_id: entryId });
    if (result.error !== null) {
      throw mapPostgrestError(result.error as PostgrestLikeError, operation);
    }
    return outcomeOf(result.data);
  },

  async requestUnlisted(input) {
    const operation = 'request_unlisted_race';
    const result = await context.client.rpc(operation, {
      p_name: input.name,
      ...(input.websiteUrl === null ? {} : { p_website: input.websiteUrl }),
      ...(input.month === null ? {} : { p_month: input.month }),
    });
    if (result.error !== null) {
      throw mapPostgrestError(result.error as PostgrestLikeError, operation);
    }
    return outcomeOf(result.data);
  },

  async listMine(limit) {
    // La RLS ne rend que les demandes du compte : aucun filtre `user_id` ici,
    // et aucun ne serait à croire s'il venait du client.
    const result = await context.client
      .from('race_requests')
      .select(
        'id, status, created_at, requested_name, requested_website, requested_month, catalogue_entry_id, race_catalogue_entries(name, city, country_code, usual_month, website_url), events(name)',
      )
      .order('created_at', { ascending: false })
      .limit(limit);
    if (result.error !== null) {
      throw mapPostgrestError(result.error as PostgrestLikeError, 'race_requests.listMine');
    }

    return (result.data ?? []).map((row) => {
      const entry = row.race_catalogue_entries;
      // `requested_month` est le premier jour du mois (`YYYY-MM-01`).
      const requestedMonth =
        row.requested_month === null ? null : Number(row.requested_month.slice(5, 7));
      return {
        id: row.id,
        name: entry?.name ?? row.requested_name ?? 'Course',
        fromCatalogue: row.catalogue_entry_id !== null,
        city: entry?.city ?? null,
        countryCode: entry?.country_code ?? null,
        month: requestedMonth ?? entry?.usual_month ?? null,
        websiteUrl: entry?.website_url ?? row.requested_website ?? null,
        status: row.status as RaceRequestStatus,
        eventName: row.events?.name ?? null,
        createdAt: row.created_at,
      };
    });
  },
}));

/*
 * Côté administration : import d'un fichier et liste. Les fonctions SQL
 * vérifient le rôle PLUKA admin ; l'import s'inscrit au journal.
 */

export interface RaceCatalogueImportRow {
  readonly name: string;
  readonly city: string | null;
  readonly countryCode: string | null;
  readonly usualMonth: number | null;
  readonly websiteUrl: string | null;
}

export interface AdminRaceCatalogueRecord {
  readonly id: string;
  readonly name: string;
  readonly city: string | null;
  readonly countryCode: string | null;
  readonly usualMonth: number | null;
  readonly websiteUrl: string | null;
  readonly eventId: string | null;
  readonly eventName: string | null;
  readonly importLabel: string | null;
  readonly createdAt: string;
  /** Demandes reçues, tous coureurs confondus — un total, aucun nom. */
  readonly requests: number;
  /** Fiche en brouillon préparée pour cette course (0168, 0174). */
  readonly draftEventId: string | null;
  /** État de la dernière lecture du site (0169, 0174), `null` si aucune. */
  readonly discoveryStatus: string | null;
}

/** Un groupe de la file (0167) : une course, et combien de coureurs l'ont demandée. */
export interface AdminRaceRequestGroupRecord {
  readonly groupKey: string;
  readonly catalogueEntryId: string | null;
  readonly name: string;
  readonly city: string | null;
  readonly countryCode: string | null;
  readonly month: number | null;
  readonly websiteUrl: string | null;
  readonly requests: number;
  readonly firstRequestedAt: string;
  readonly lastRequestedAt: string;
  readonly eventId: string | null;
  readonly eventName: string | null;
  /** La fiche créée depuis cette course (0168), tant qu'elle existe. */
  readonly draftEventId: string | null;
  readonly draftEventName: string | null;
  readonly draftEventStatus: string | null;
  /** État de la dernière découverte assistée (0169), ou `null` si aucune. */
  readonly discoveryStatus: string | null;
}

/**
 * La dernière découverte d'une course (0169). `proposal` est rendu tel que le
 * worker l'a rangé : le domaine le relit contre son schéma avant de s'en servir.
 */
export interface AdminRaceDiscoveryRecord {
  readonly discoveryId: string;
  readonly status: string;
  readonly siteUrl: string;
  readonly proposal: unknown;
  readonly model: string | null;
  readonly promptVersion: string | null;
  readonly pagesRead: number | null;
  readonly errorCode: string | null;
  readonly finishedAt: string | null;
}

/** La course demandée d'un événement et sa dernière lecture du site (0172). */
export interface AdminEventRaceDiscoveryRecord {
  readonly groupKey: string;
  /** Le site connu sans lecture : catalogue, demande ou fiche de l'événement. */
  readonly knownSite: string | null;
  readonly discovery: AdminRaceDiscoveryRecord | null;
}

function discoveryRecord(value: unknown): AdminRaceDiscoveryRecord | null {
  if (value === null || typeof value !== 'object') return null;
  const row = value as Record<string, unknown>;
  const text = (key: string): string | null =>
    typeof row[key] === 'string' ? (row[key] as string) : null;
  return {
    discoveryId: text('discoveryId') ?? '',
    status: text('status') ?? 'failed',
    siteUrl: text('siteUrl') ?? '',
    proposal: row.proposal ?? null,
    model: text('model'),
    promptVersion: text('promptVersion'),
    pagesRead: typeof row.pagesRead === 'number' ? row.pagesRead : null,
    errorCode: text('errorCode'),
    finishedAt: text('finishedAt'),
  };
}

export interface AdminRaceCatalogueRepository {
  listRequests(status: RaceRequestStatus): Promise<readonly AdminRaceRequestGroupRecord[]>;
  /** Rattache les demandes en attente du groupe à une fiche publiée ; rend leur nombre. */
  resolveRequests(groupKey: string, eventId: string): Promise<number>;
  declineRequests(groupKey: string): Promise<number>;
  /**
   * Crée la fiche en brouillon d'une course demandée — même charge utile que
   * `admin_create_event` — et la lie au groupe, en une transaction (0168).
   */
  createDraftEvent(groupKey: string, payload: unknown): Promise<string>;
  /** La dernière découverte assistée de la course, ou `null`. */
  getDiscovery(groupKey: string): Promise<AdminRaceDiscoveryRecord | null>;
  /** Relance la lecture du site — avec l'adresse donnée, ou celle déjà connue. */
  launchDiscovery(groupKey: string, siteUrl: string | null): Promise<string>;
  /** 0172 : pour un événement né d'une course demandée, sa course et sa lecture. */
  getEventDiscovery(eventId: string): Promise<AdminEventRaceDiscoveryRecord | null>;
  importEntries(
    rows: readonly RaceCatalogueImportRow[],
    label: string | null,
  ): Promise<{ readonly inserted: number; readonly skipped: number }>;
  list(
    query: string | null,
    limit: number,
    entryId?: string | null,
  ): Promise<readonly AdminRaceCatalogueRecord[]>;
}

export const adminRaceCatalogueRepository = defineRepository<AdminRaceCatalogueRepository>(
  (context) => ({
    async importEntries(rows, label) {
      const operation = 'admin_import_race_catalogue';
      const result = await context.client.rpc(operation, {
        p_entries: rows.map((row) => ({
          name: row.name,
          city: row.city,
          countryCode: row.countryCode,
          usualMonth: row.usualMonth,
          websiteUrl: row.websiteUrl,
        })),
        ...(label === null ? {} : { p_label: label }),
      });
      if (result.error !== null) {
        throw mapPostgrestError(result.error as PostgrestLikeError, operation);
      }
      const row = (result.data ?? [])[0];
      return { inserted: row?.inserted ?? 0, skipped: row?.skipped ?? 0 };
    },

    async listRequests(status) {
      const operation = 'admin_list_race_requests';
      const result = await context.client.rpc(operation, { p_status: status });
      if (result.error !== null) {
        throw mapPostgrestError(result.error as PostgrestLikeError, operation);
      }

      return (result.data ?? []).map((row) => ({
        groupKey: row.group_key,
        catalogueEntryId: row.catalogue_entry_id,
        name: row.name,
        city: row.city,
        countryCode: row.country_code,
        month: row.month,
        websiteUrl: row.website_url,
        requests: Number(row.requests ?? 0),
        firstRequestedAt: row.first_requested_at,
        lastRequestedAt: row.last_requested_at,
        eventId: row.event_id,
        eventName: row.event_name,
        draftEventId: row.draft_event_id ?? null,
        draftEventName: row.draft_event_name ?? null,
        draftEventStatus: row.draft_event_status ?? null,
        discoveryStatus: row.discovery_status ?? null,
      }));
    },

    async getDiscovery(groupKey) {
      const operation = 'admin_get_race_discovery';
      const result = await context.client.rpc(operation, { p_group_key: groupKey });
      if (result.error !== null) {
        throw mapPostgrestError(result.error as PostgrestLikeError, operation);
      }
      return discoveryRecord(result.data);
    },

    async getEventDiscovery(eventId) {
      const operation = 'admin_get_event_race_discovery';
      const result = await context.client.rpc(operation, { p_event_id: eventId });
      if (result.error !== null) {
        throw mapPostgrestError(result.error as PostgrestLikeError, operation);
      }
      const row = result.data as Record<string, unknown> | null;
      if (row === null || typeof row !== 'object' || typeof row.groupKey !== 'string') {
        return null;
      }
      return {
        groupKey: row.groupKey,
        knownSite: typeof row.knownSite === 'string' ? row.knownSite : null,
        discovery: discoveryRecord(row.discovery),
      };
    },

    async launchDiscovery(groupKey, siteUrl) {
      const operation = 'admin_launch_race_discovery';
      const result = await context.client.rpc(operation, {
        p_group_key: groupKey,
        ...(siteUrl === null ? {} : { p_site_url: siteUrl }),
      });
      if (result.error !== null) {
        throw mapPostgrestError(result.error as PostgrestLikeError, operation);
      }
      if (typeof result.data !== 'string') {
        throw new DbError({ code: 'unknown', operation, message: 'identifiant attendu' });
      }
      return result.data;
    },

    async createDraftEvent(groupKey, payload) {
      const operation = 'admin_create_event_for_race_request';
      const result = await context.client.rpc(operation, {
        p_group_key: groupKey,
        p_payload: payload as Json,
      });
      if (result.error !== null) {
        throw mapPostgrestError(result.error as PostgrestLikeError, operation);
      }
      if (typeof result.data !== 'string') {
        throw new DbError({ code: 'unknown', operation, message: 'identifiant attendu' });
      }
      return result.data;
    },

    async resolveRequests(groupKey, eventId) {
      const operation = 'admin_resolve_race_requests';
      const result = await context.client.rpc(operation, {
        p_group_key: groupKey,
        p_event_id: eventId,
      });
      if (result.error !== null) {
        throw mapPostgrestError(result.error as PostgrestLikeError, operation);
      }
      return Number(result.data ?? 0);
    },

    async declineRequests(groupKey) {
      const operation = 'admin_decline_race_requests';
      const result = await context.client.rpc(operation, { p_group_key: groupKey });
      if (result.error !== null) {
        throw mapPostgrestError(result.error as PostgrestLikeError, operation);
      }
      return Number(result.data ?? 0);
    },

    async list(query, limit, entryId = null) {
      const operation = 'admin_list_race_catalogue';
      const result = await context.client.rpc(operation, {
        ...(query === null ? {} : { p_query: query }),
        ...(entryId === null ? {} : { p_entry_id: entryId }),
        p_limit: limit,
      });
      if (result.error !== null) {
        throw mapPostgrestError(result.error as PostgrestLikeError, operation);
      }

      return (result.data ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        city: row.city,
        countryCode: row.country_code,
        usualMonth: row.usual_month,
        websiteUrl: row.website_url,
        eventId: row.event_id,
        eventName: row.event_name,
        importLabel: row.import_label,
        createdAt: row.created_at,
        requests: Number(row.requests ?? 0),
        draftEventId: row.draft_event_id ?? null,
        discoveryStatus: row.discovery_status ?? null,
      }));
    },
  }),
);
