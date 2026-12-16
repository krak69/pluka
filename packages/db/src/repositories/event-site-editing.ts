import { selectColumns } from '../columns.js';
import { DbError, mapPostgrestError, type PostgrestLikeError } from '../errors.js';
import { defineRepository, type RepositoryContext } from '../repository.js';
import { unwrap, unwrapMaybe } from '../results.js';
import type { Enum, PlukaClient } from '../types.js';

/*
 * Édition du site d'un événement — migrations 0049, 0050, 0159.
 *
 * Les lectures passent sous la session du membre : la RLS ouvre aux membres
 * de l'organisation ses événements, ses éditions, ses épreuves et son site,
 * et rien d'autre. Les écritures passent par les RPC, qui revérifient le rôle
 * du geste (editor édite, admin publie) et journalisent.
 *
 * Le dépôt des images passe lui aussi par la session : les policies de 0051
 * n'ouvrent le bucket `event-site-assets` qu'aux éditeurs de l'événement,
 * dans son dossier. Aucune clé de service.
 */

export interface EventSiteEventRecord {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly status: Enum<'record_status'>;
}

export interface EventSiteRecord {
  readonly eventId: string;
  readonly status: Enum<'event_site_status'>;
  readonly accentColor: string | null;
  readonly headingFont: string | null;
  readonly logoPath: string | null;
  readonly coverPath: string | null;
  readonly contactEmail: string | null;
  readonly publishedAt: string | null;
  readonly presentation: string | null;
  readonly venue: string | null;
  readonly links: EventSiteLinks;
  readonly video: EventSiteVideo | null;
  readonly volunteers: EventSiteVolunteers;
}

/** Le bloc bénévoles (0159) : sans texte, il n'apparaît pas. Tout y est public. */
export interface EventSiteVolunteers {
  readonly text: string | null;
  readonly contactName: string | null;
  readonly email: string | null;
  readonly phone: string | null;
  readonly photoPath: string | null;
}

export interface EventSiteVideo {
  readonly provider: 'youtube' | 'vimeo';
  readonly id: string;
}

export interface EventSiteGalleryPhotoRecord {
  readonly id: string;
  readonly path: string;
  readonly alt: string | null;
}

export interface EventSiteLinks {
  readonly results: string | null;
  readonly live: string | null;
  readonly volunteers: string | null;
  readonly newsletter: string | null;
  readonly facebook: string | null;
  readonly instagram: string | null;
  readonly strava: string | null;
}

export interface EventSiteSectionRecord {
  readonly title: string;
  readonly body: string;
  readonly moment: Enum<'event_site_moment'>;
  /** Nul : une rubrique ajoutée par l'organisation. */
  readonly topicKey: string | null;
}

export interface EventSiteFigureRecord {
  readonly value: string;
  readonly label: string;
}

export interface EventSiteProgramItemRecord {
  readonly startsAt: string;
  readonly timezone: string;
  readonly title: string;
  readonly location: string | null;
}

/** Une ligne telle que l'organisation la saisit : un jour et une heure civils. */
export interface EventSiteProgramItemInput {
  readonly day: string;
  readonly time: string;
  readonly title: string;
  readonly location: string | null;
}

export interface EventSiteEditionRecord {
  readonly id: string;
  readonly year: number;
  readonly slug: string;
  readonly startDate: string;
  readonly endDate: string | null;
  readonly status: Enum<'edition_status'>;
  readonly registrationUrl: string | null;
  /** Les échéances affichées sur le site (0159) : des instants, facultatifs. */
  readonly registrationOpensAt: string | null;
  readonly registrationClosesAt: string | null;
  readonly bibPickupStartsAt: string | null;
}

export interface EventSiteRaceRecord {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly startDatetime: string;
  readonly timezone: string;
  readonly distanceKm: number;
  readonly elevationGainM: number | null;
  readonly startLocationName: string | null;
  readonly registrationUrl: string | null;
  readonly bibCount: number | null;
  readonly priceLabel: string | null;
  readonly publicVisibility: Enum<'race_visibility'>;
  readonly status: Enum<'race_status'>;
}

export interface EventSiteDocumentRecord {
  readonly id: string;
  readonly title: string;
  readonly sourceType: Enum<'source_type'>;
  readonly hasFile: boolean;
  readonly url: string | null;
  readonly publicDownloadAt: string | null;
}

export interface SaveEventSiteInput {
  readonly eventId: string;
  readonly accentColor: string | null;
  readonly headingFont: string | null;
  readonly contactEmail: string | null;
  readonly sections: readonly EventSiteSectionRecord[];
  /** Nul : la présentation, les chiffres et les liens ne sont pas touchés (0054). */
  readonly content: {
    readonly presentation: string | null;
    readonly venue: string | null;
    readonly figures: readonly EventSiteFigureRecord[];
    readonly links: EventSiteLinks;
    readonly video: EventSiteVideo | null;
    readonly volunteers: Omit<EventSiteVolunteers, 'photoPath'>;
  } | null;
  /** Nul : le programme n'est pas touché (0055). Exige `registration`, qui porte l'édition. */
  readonly program: readonly EventSiteProgramItemInput[] | null;
  /** Nul : les liens d'inscription ne sont pas touchés (0050). */
  readonly registration: {
    readonly editionId: string;
    readonly editionUrl: string | null;
    readonly races: readonly {
      readonly raceId: string;
      readonly url: string | null;
      readonly bibCount: number | null;
      readonly priceLabel: string | null;
    }[];
    /** Des instants ISO ; tous nuls effacent les échéances. */
    readonly calendar: {
      readonly registrationOpensAt: string | null;
      readonly registrationClosesAt: string | null;
      readonly bibPickupStartsAt: string | null;
    };
  } | null;
}

export interface EventSiteEditingRepository {
  listOrganizationEvents(organizationId: string): Promise<readonly EventSiteEventRecord[]>;
  findSite(eventId: string): Promise<EventSiteRecord | null>;
  listSections(eventId: string): Promise<readonly EventSiteSectionRecord[]>;
  listFigures(eventId: string): Promise<readonly EventSiteFigureRecord[]>;
  listProgram(editionId: string): Promise<readonly EventSiteProgramItemRecord[]>;
  listGallery(eventId: string): Promise<readonly EventSiteGalleryPhotoRecord[]>;
  addGalleryPhoto(eventId: string, path: string, alt: string | null): Promise<void>;
  removeGalleryPhoto(photoId: string): Promise<void>;
  listEditions(eventId: string): Promise<readonly EventSiteEditionRecord[]>;
  listRaces(editionId: string): Promise<readonly EventSiteRaceRecord[]>;
  save(input: SaveEventSiteInput): Promise<void>;
  /** `conflict` : l'événement a déjà une édition cette année-là (0059). */
  duplicateEdition(
    sourceEditionId: string,
    year: number,
    startDate: string,
    endDate: string | null,
  ): Promise<void>;
  /** `invalid_state` : le site est déjà dans cet état. */
  /** `suspended` et sa levée : admin PLUKA seul, la base refuse tout autre (0049). */
  setStatus(eventId: string, status: 'published' | 'draft' | 'suspended'): Promise<void>;
  setImage(
    eventId: string,
    kind: 'logo' | 'cover' | 'volunteers',
    path: string | null,
  ): Promise<void>;
  /** Les documents de l'édition, hors archivés et hors traces GPX. */
  listDocuments(editionId: string): Promise<readonly EventSiteDocumentRecord[]>;
  /** `invalid_state` : le document est déjà dans cet état (0049). */
  setDocumentPublic(sourceId: string, isPublic: boolean): Promise<void>;
}

interface RpcCapableClient {
  rpc(name: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
}

/* Les signatures étendues de 0050 ne sont pas toutes dans les types générés de la même façon. */
function rpc(client: PlukaClient): RpcCapableClient {
  return client as unknown as RpcCapableClient;
}

async function call(client: PlukaClient, operation: string, args: Record<string, unknown>) {
  const result = await rpc(client).rpc(operation, args);
  if (result.error !== null && result.error !== undefined) {
    throw mapPostgrestError(result.error as PostgrestLikeError, operation);
  }
}

const EVENT_COLUMNS = ['id', 'name', 'slug', 'status'] as const;
const SITE_COLUMNS = [
  'event_id',
  'status',
  'accent_color',
  'heading_font',
  'logo_path',
  'cover_path',
  'contact_email',
  'published_at',
  'presentation',
  'venue',
  'results_url',
  'live_url',
  'volunteers_url',
  'newsletter_url',
  'facebook_url',
  'instagram_url',
  'strava_url',
  'video_provider',
  'video_id',
  'volunteers_text',
  'volunteers_contact_name',
  'volunteers_email',
  'volunteers_phone',
  'volunteers_photo_path',
] as const;
const SECTION_COLUMNS = ['title', 'body', 'moment', 'topic_key', 'sort_order'] as const;
const FIGURE_COLUMNS = ['value', 'label', 'sort_order'] as const;
const GALLERY_COLUMNS = ['id', 'path', 'alt', 'sort_order'] as const;
const PROGRAM_COLUMNS = ['starts_at', 'timezone', 'title', 'location'] as const;
const EDITION_COLUMNS = [
  'id',
  'year',
  'slug',
  'start_date',
  'end_date',
  'status',
  'registration_url',
  'registration_opens_at',
  'registration_closes_at',
  'bib_pickup_starts_at',
] as const;
const RACE_COLUMNS = [
  'id',
  'name',
  'slug',
  'start_datetime',
  'timezone',
  'distance_km',
  'elevation_gain_m',
  'start_location_name',
  'registration_url',
  'bib_count',
  'price_label',
  'public_visibility',
  'status',
] as const;

export const eventSiteEditingRepository = defineRepository<EventSiteEditingRepository>(
  (context) => ({
    async listOrganizationEvents(organizationId) {
      const rows = unwrap(
        await context.client
          .from('events')
          .select(selectColumns('events', EVENT_COLUMNS))
          .eq('organization_id', organizationId)
          .order('name', { ascending: true }),
        'events.listForSite',
      );
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        status: row.status,
      }));
    },

    async findSite(eventId) {
      const row = unwrapMaybe(
        await context.client
          .from('event_sites')
          .select(selectColumns('event_sites', SITE_COLUMNS))
          .eq('event_id', eventId)
          .maybeSingle(),
        'event_sites.find',
      );
      if (row === null) return null;

      return {
        eventId: row.event_id,
        status: row.status,
        accentColor: row.accent_color,
        headingFont: row.heading_font,
        logoPath: row.logo_path,
        coverPath: row.cover_path,
        contactEmail: row.contact_email,
        publishedAt: row.published_at,
        presentation: row.presentation,
        venue: row.venue,
        links: {
          results: row.results_url,
          live: row.live_url,
          volunteers: row.volunteers_url,
          newsletter: row.newsletter_url,
          facebook: row.facebook_url,
          instagram: row.instagram_url,
          strava: row.strava_url,
        },
        video:
          (row.video_provider === 'youtube' || row.video_provider === 'vimeo') &&
          row.video_id !== null
            ? { provider: row.video_provider, id: row.video_id }
            : null,
        volunteers: {
          text: row.volunteers_text,
          contactName: row.volunteers_contact_name,
          email: row.volunteers_email,
          phone: row.volunteers_phone,
          photoPath: row.volunteers_photo_path,
        },
      };
    },

    async listSections(eventId) {
      const rows = unwrap(
        await context.client
          .from('event_site_sections')
          .select(selectColumns('event_site_sections', SECTION_COLUMNS))
          .eq('event_id', eventId)
          .order('sort_order', { ascending: true }),
        'event_site_sections.list',
      );
      return rows.map((row) => ({
        title: row.title,
        body: row.body,
        moment: row.moment,
        topicKey: row.topic_key,
      }));
    },

    async listFigures(eventId) {
      const rows = unwrap(
        await context.client
          .from('event_site_figures')
          .select(selectColumns('event_site_figures', FIGURE_COLUMNS))
          .eq('event_id', eventId)
          .order('sort_order', { ascending: true }),
        'event_site_figures.list',
      );
      return rows.map((row) => ({ value: row.value, label: row.label }));
    },

    async listGallery(eventId) {
      const rows = unwrap(
        await context.client
          .from('event_site_gallery')
          .select(selectColumns('event_site_gallery', GALLERY_COLUMNS))
          .eq('event_id', eventId)
          .order('sort_order', { ascending: true }),
        'event_site_gallery.list',
      );
      return rows.map((row) => ({ id: row.id, path: row.path, alt: row.alt }));
    },

    async addGalleryPhoto(eventId, path, alt) {
      await call(context.client, 'add_event_site_gallery_photo', {
        p_event_id: eventId,
        p_path: path,
        p_alt: alt,
      });
    },

    async removeGalleryPhoto(photoId) {
      await call(context.client, 'remove_event_site_gallery_photo', { p_photo_id: photoId });
    },

    async listProgram(editionId) {
      const rows = unwrap(
        await context.client
          .from('event_site_program_items')
          .select(selectColumns('event_site_program_items', PROGRAM_COLUMNS))
          .eq('edition_id', editionId)
          .order('starts_at', { ascending: true })
          .order('title', { ascending: true }),
        'event_site_program_items.list',
      );
      return rows.map((row) => ({
        startsAt: row.starts_at,
        timezone: row.timezone,
        title: row.title,
        location: row.location,
      }));
    },

    async listEditions(eventId) {
      const rows = unwrap(
        await context.client
          .from('editions')
          .select(selectColumns('editions', EDITION_COLUMNS))
          .eq('event_id', eventId)
          .order('start_date', { ascending: false }),
        'editions.listForSite',
      );
      return rows.map((row) => ({
        id: row.id,
        year: row.year,
        slug: row.slug,
        startDate: row.start_date,
        endDate: row.end_date,
        status: row.status,
        registrationUrl: row.registration_url,
        registrationOpensAt: row.registration_opens_at,
        registrationClosesAt: row.registration_closes_at,
        bibPickupStartsAt: row.bib_pickup_starts_at,
      }));
    },

    async listRaces(editionId) {
      const rows = unwrap(
        await context.client
          .from('races')
          .select(selectColumns('races', RACE_COLUMNS))
          .eq('edition_id', editionId)
          .order('start_datetime', { ascending: true }),
        'races.listForSite',
      );
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        startDatetime: row.start_datetime,
        timezone: row.timezone,
        distanceKm: Number(row.distance_km),
        elevationGainM: row.elevation_gain_m,
        startLocationName: row.start_location_name,
        registrationUrl: row.registration_url,
        bibCount: row.bib_count,
        priceLabel: row.price_label,
        publicVisibility: row.public_visibility,
        status: row.status,
      }));
    },

    async save(input) {
      await call(context.client, 'save_event_site', {
        p_event_id: input.eventId,
        p_accent_color: input.accentColor,
        p_heading_font: input.headingFont,
        p_contact_email: input.contactEmail,
        p_sections: input.sections,
        p_edition_id: input.registration?.editionId ?? null,
        p_edition_registration_url: input.registration?.editionUrl ?? null,
        p_race_registration_urls:
          input.registration === null
            ? null
            : input.registration.races.map((race) => ({
                raceId: race.raceId,
                url: race.url,
                bibCount: race.bibCount,
                priceLabel: race.priceLabel,
              })),
        p_content:
          input.content === null
            ? null
            : {
                presentation: input.content.presentation,
                venue: input.content.venue,
                figures: input.content.figures,
                links: input.content.links,
                videoProvider: input.content.video?.provider ?? null,
                videoId: input.content.video?.id ?? null,
                volunteers: input.content.volunteers,
              },
        p_program: input.program,
        p_edition_calendar: input.registration?.calendar ?? null,
      });
    },

    async duplicateEdition(sourceEditionId, year, startDate, endDate) {
      await call(context.client, 'duplicate_edition', {
        p_source_edition_id: sourceEditionId,
        p_year: year,
        p_start_date: startDate,
        p_end_date: endDate,
      });
    },

    async setStatus(eventId, status) {
      await call(context.client, 'set_event_site_status', {
        p_event_id: eventId,
        p_status: status,
      });
    },

    async setImage(eventId, kind, path) {
      await call(context.client, 'set_event_site_image', {
        p_event_id: eventId,
        p_kind: kind,
        p_path: path,
      });
    },

    async listDocuments(editionId) {
      // Par la fonction de 0053 : `storage_path` et `public_download_at` restent
      // hors du `select` de `authenticated`.
      const rows = unwrap(
        await context.client.rpc('event_site_documents', { p_edition_id: editionId }),
        'event_site_documents',
      );
      return rows.map((row) => ({
        id: row.id,
        title: row.title,
        sourceType: row.source_type,
        hasFile: row.has_file,
        url: row.url,
        publicDownloadAt: row.public_download_at,
      }));
    },

    async setDocumentPublic(sourceId, isPublic) {
      await call(context.client, 'set_source_public_download', {
        p_source_id: sourceId,
        p_public: isPublic,
      });
    },
  }),
);

/** Le bucket public des images de site (0049), écrit sous la session de l'éditeur (0051). */
export const EVENT_SITE_ASSETS_BUCKET = 'event-site-assets';

export interface EventSiteAssetStore {
  upload(path: string, bytes: Uint8Array, contentType: string): Promise<void>;
  remove(paths: readonly string[]): Promise<void>;
}

export function eventSiteAssetStore(context: RepositoryContext): EventSiteAssetStore {
  const bucket = () => context.client.storage.from(EVENT_SITE_ASSETS_BUCKET);

  return {
    async upload(path, bytes, contentType) {
      const { error } = await bucket().upload(path, bytes, { contentType, upsert: false });
      if (error !== null) {
        throw new DbError({
          code: 'unavailable',
          operation: 'event-site-assets.upload',
          message: error.message,
          cause: error,
        });
      }
    },

    async remove(paths) {
      if (paths.length === 0) return;
      const { error } = await bucket().remove([...paths]);
      if (error !== null) {
        throw new DbError({
          code: 'unavailable',
          operation: 'event-site-assets.remove',
          message: error.message,
          cause: error,
        });
      }
    },
  };
}
