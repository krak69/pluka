import {
  DbError,
  type EventSiteAssetStore,
  type EventSiteDocumentRecord,
  type EventSiteEditingRepository,
  type EventSiteEditionRecord,
  type EventSiteEventRecord,
  type EventSiteFigureRecord,
  type EventSiteGalleryPhotoRecord,
  type EventSiteProgramItemInput,
  type EventSiteRaceRecord,
  type EventSiteRecord,
  type EventSiteSectionRecord,
  type OrganizationTeamRepository,
} from '@pluka/db';
import { z } from 'zod';

import { hasOrganizationRole, type OrganizationRole } from '../authorization/organization-role.js';
import {
  forbiddenError,
  invalidStateError,
  notFoundError,
  parseCommand,
  validationError,
} from '../errors.js';
import { SITE_HEADING_FONTS, accentContrastIssue } from './appearance.js';
import { SITE_MOMENTS, SITE_PRACTICAL_TOPIC_KEYS, sitePracticalTopic } from './practical-topics.js';
import { isSiteSubdomain } from './subdomain.js';
import { parseSiteVideoUrl } from './video.js';

/**
 * L'éditeur du site d'un événement — EVENT_SITE §4, §5, §8 ; migrations 0049, 0050.
 *
 * L'organisation édite son site depuis `/org/[id]/parametres/site`. Les rôles
 * sont ceux du spec : owner, admin et editor éditent ; owner et admin
 * publient ; un viewer voit sans rien changer. La base revérifie chaque geste
 * (0049) — la RLS protège la donnée, le use case protège l'opération.
 *
 * L'accent est refusé ici s'il n'est pas lisible : la base ne contrôle que sa
 * forme, le contraste est une règle de domaine (AA, 06_DESIGN_SYSTEM §96).
 */

export interface EventSiteImageProcessor {
  /**
   * Redimensionne, recadre et réencode une image déposée. Lève
   * `EventSiteImageRejected` si le fichier n'est pas une image lisible.
   */
  process(
    kind: EventSiteImageKind | 'gallery',
    bytes: Uint8Array,
  ): Promise<{
    readonly bytes: Uint8Array;
    readonly contentType: string;
    readonly extension: string;
  }>;
}

export class EventSiteImageRejected extends Error {
  constructor(message = 'image illisible') {
    super(message);
    this.name = 'EventSiteImageRejected';
  }
}

/** `volunteers` : la photo du bloc bénévoles (0159), traitée comme une photo de galerie. */
export type EventSiteImageKind = 'logo' | 'cover' | 'volunteers';

const EVENT_SITE_IMAGE_KINDS = ['logo', 'cover', 'volunteers'] as const;

export interface EventSiteEditingContext {
  readonly repositories: {
    readonly eventSiteEditing: EventSiteEditingRepository;
    readonly organizationTeam: Pick<OrganizationTeamRepository, 'listOwnMemberships'>;
  };
  readonly actor: { readonly userId: string };
}

/** Le dépôt des images : sous la session de l'éditeur (0051), après la garde du rôle. */
export interface EventSiteImageContext extends EventSiteEditingContext {
  readonly assets: EventSiteAssetStore;
  readonly images: EventSiteImageProcessor;
}

export interface EventSitePermissions {
  readonly role: OrganizationRole;
  readonly canEdit: boolean;
  readonly canPublish: boolean;
}

/** Ce qui empêche un site publié d'être en ligne, dit à l'organisation (EVENT_SITE §7.3). */
export type EventSiteBlocker = 'event_not_published' | 'slug_not_subdomain' | 'no_public_race';

export interface EventSiteEditor {
  readonly organizationName: string;
  readonly permissions: EventSitePermissions;
  readonly events: readonly EventSiteEventRecord[];
  /** Nul : l'organisation n'a encore aucun événement. */
  readonly event: EventSiteEventRecord | null;
  /** Nul : le site n'a jamais été enregistré. */
  readonly site: EventSiteRecord | null;
  readonly sections: readonly EventSiteSectionRecord[];
  readonly figures: readonly EventSiteFigureRecord[];
  readonly gallery: readonly EventSiteGalleryPhotoRecord[];
  /** Le programme de l'édition, en jours et heures civils. */
  readonly program: readonly EventSiteProgramItemInput[];
  /** L'édition dont le site porte l'inscription : la prochaine à venir, sinon la dernière. */
  readonly edition: EventSiteEditionRecord | null;
  readonly races: readonly EventSiteRaceRecord[];
  /** Les documents de l'édition, et ceux que l'organisation diffuse (EVENT_SITE §3.4). */
  readonly documents: readonly EventSiteDocumentRecord[];
  readonly blockers: readonly EventSiteBlocker[];
}

const uuid = z.string().uuid();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u);

/** Un instant, redit en jour et heure civils dans son fuseau : ce que l'organisation a saisi. */
export function civilMoment(instant: string, timeZone: string): { day: string; time: string } {
  const date = new Date(instant);
  return {
    day: new Intl.DateTimeFormat('en-CA', { timeZone }).format(date),
    time: new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone,
    }).format(date),
  };
}

/**
 * Un jour et une heure civils dans un fuseau, redits en instant. Le décalage se
 * lit à l'instant visé, puis se revérifie : c'est lui qui change à l'heure d'été.
 */
export function civilToInstant(day: string, time: string, timeZone: string): string {
  const wall = Date.parse(`${day}T${time}:00Z`);
  let instant = wall;

  for (let pass = 0; pass < 2; pass += 1) {
    const shown = civilMoment(new Date(instant).toISOString(), timeZone);
    instant += wall - Date.parse(`${shown.day}T${shown.time}:00Z`);
  }

  return new Date(instant).toISOString();
}

function isCalendarDay(day: string): boolean {
  const date = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
}

export const getEventSiteEditorQuerySchema = z.object({
  organizationId: uuid,
  eventSlug: z.string().trim().min(1).max(200).optional(),
  /** Aujourd'hui, en date civile : passé par l'appelant (AGENTS §35). */
  today: isoDate,
});

/**
 * L'édition dont le site porte l'inscription. Même règle que la charge
 * publique (0049) : la prochaine à venir ; à défaut, la dernière. Une édition
 * annulée ou archivée n'est pas candidate.
 */
export function currentSiteEdition(
  editions: readonly EventSiteEditionRecord[],
  today: string,
): EventSiteEditionRecord | null {
  const candidates = editions.filter(
    (edition) => edition.status !== 'cancelled' && edition.status !== 'archived',
  );
  const upcoming = candidates
    .filter((edition) => (edition.endDate ?? edition.startDate) >= today)
    .sort((left, right) => left.startDate.localeCompare(right.startDate));
  if (upcoming[0] !== undefined) return upcoming[0];

  return (
    [...candidates].sort((left, right) => right.startDate.localeCompare(left.startDate))[0] ?? null
  );
}

async function permissionsOf(
  context: EventSiteEditingContext,
  organizationId: string,
  useCase: string,
): Promise<EventSitePermissions & { readonly organizationName: string }> {
  const memberships = await context.repositories.organizationTeam.listOwnMemberships(
    context.actor.userId,
  );
  const membership = memberships.find((candidate) => candidate.organizationId === organizationId);
  // Un non-membre ne sait pas que l'organisation existe (03_PRIVACY_RLS §120).
  if (membership === undefined) throw notFoundError(useCase, 'organisation');

  return {
    organizationName: membership.organizationName,
    role: membership.role,
    canEdit: hasOrganizationRole(membership.role, 'editor'),
    canPublish: hasOrganizationRole(membership.role, 'admin'),
  };
}

async function eventOf(
  context: EventSiteEditingContext,
  organizationId: string,
  eventId: string,
  useCase: string,
): Promise<EventSiteEventRecord> {
  const events = await context.repositories.eventSiteEditing.listOrganizationEvents(organizationId);
  const event = events.find((candidate) => candidate.id === eventId);
  if (event === undefined) throw notFoundError(useCase, 'événement');
  return event;
}

function translate(error: unknown, useCase: string): unknown {
  if (!(error instanceof DbError)) return error;
  if (error.code === 'permission_denied') return forbiddenError(useCase);
  if (error.code === 'invalid_state') return invalidStateError(useCase, 'aucune modification');
  if (error.code === 'not_found') return notFoundError(useCase, 'site');
  return error;
}

export async function getEventSiteEditor(
  context: EventSiteEditingContext,
  input: unknown,
): Promise<EventSiteEditor> {
  const useCase = 'getEventSiteEditor';
  const query = parseCommand(getEventSiteEditorQuerySchema, input, useCase);
  const { organizationName, ...permissions } = await permissionsOf(
    context,
    query.organizationId,
    useCase,
  );
  const repository = context.repositories.eventSiteEditing;

  const events = await repository.listOrganizationEvents(query.organizationId);
  const event =
    (query.eventSlug === undefined
      ? undefined
      : events.find((candidate) => candidate.slug === query.eventSlug)) ??
    events[0] ??
    null;

  if (event === null) {
    return {
      organizationName,
      permissions,
      events,
      event: null,
      site: null,
      sections: [],
      figures: [],
      gallery: [],
      program: [],
      edition: null,
      races: [],
      documents: [],
      blockers: [],
    };
  }

  const [site, sections, figures, gallery, editions] = await Promise.all([
    repository.findSite(event.id),
    repository.listSections(event.id),
    repository.listFigures(event.id),
    repository.listGallery(event.id),
    repository.listEditions(event.id),
  ]);
  const edition = currentSiteEdition(editions, query.today);
  const [races, documents, program] =
    edition === null
      ? [[], [], []]
      : await Promise.all([
          repository.listRaces(edition.id),
          repository.listDocuments(edition.id),
          repository.listProgram(edition.id),
        ]);

  const blockers: EventSiteBlocker[] = [];
  if (event.status !== 'published') blockers.push('event_not_published');
  if (!isSiteSubdomain(event.slug)) blockers.push('slug_not_subdomain');
  if (!races.some((race) => race.status === 'published' && race.publicVisibility === 'public')) {
    blockers.push('no_public_race');
  }

  return {
    organizationName,
    permissions,
    events,
    event,
    site,
    sections,
    figures,
    gallery,
    program: program.map((item) => ({
      ...civilMoment(item.startsAt, item.timezone),
      title: item.title,
      location: item.location,
    })),
    edition,
    races,
    documents,
    blockers,
  };
}

export interface OrganizerCourse {
  readonly organizationName: string;
  readonly permissions: EventSitePermissions;
  readonly events: readonly EventSiteEventRecord[];
  readonly event: EventSiteEventRecord | null;
  /** Les éditions à choisir, la plus récente d'abord : ni annulées ni archivées. */
  readonly editions: readonly EventSiteEditionRecord[];
  readonly edition: EventSiteEditionRecord | null;
  readonly races: readonly EventSiteRaceRecord[];
  /** Le site PLUKA de l'événement répond au public : son adresse peut servir de source. */
  readonly siteOnline: boolean;
}

export const getOrganizerCourseQuerySchema = getEventSiteEditorQuerySchema.extend({
  year: z.number().int().min(1900).max(3000).optional(),
});

/**
 * Le périmètre de Ma course — 05_ROUTES_FLOWS §12.1. L'édition courante, sauf si
 * une année est demandée : le choix tient dans l'adresse et se partage. Une
 * année inconnue retombe sur l'édition courante plutôt que sur une erreur.
 */
export async function getOrganizerCourse(
  context: EventSiteEditingContext,
  input: unknown,
): Promise<OrganizerCourse> {
  const useCase = 'getOrganizerCourse';
  const query = parseCommand(getOrganizerCourseQuerySchema, input, useCase);
  const { organizationName, ...permissions } = await permissionsOf(
    context,
    query.organizationId,
    useCase,
  );
  const repository = context.repositories.eventSiteEditing;

  const events = await repository.listOrganizationEvents(query.organizationId);
  const event =
    (query.eventSlug === undefined
      ? undefined
      : events.find((candidate) => candidate.slug === query.eventSlug)) ??
    events[0] ??
    null;

  if (event === null) {
    return {
      organizationName,
      permissions,
      events,
      event,
      editions: [],
      edition: null,
      races: [],
      siteOnline: false,
    };
  }

  const editions = (await repository.listEditions(event.id))
    .filter((edition) => edition.status !== 'cancelled' && edition.status !== 'archived')
    .sort((left, right) => right.year - left.year);
  const edition =
    editions.find((candidate) => candidate.year === query.year) ??
    currentSiteEdition(editions, query.today);
  const [races, site] = await Promise.all([
    edition === null ? [] : repository.listRaces(edition.id),
    repository.findSite(event.id),
  ]);
  const siteOnline =
    site?.status === 'published' && event.status === 'published' && isSiteSubdomain(event.slug);

  return { organizationName, permissions, events, event, editions, edition, races, siteOnline };
}

export const duplicateEditionCommandSchema = z
  .object({
    organizationId: uuid,
    eventId: uuid,
    sourceEditionId: uuid,
    year: z.coerce.number().int().min(2000).max(2200),
    startDate: isoDate.refine(isCalendarDay, 'date invalide'),
    endDate: z
      .preprocess((value) => (value === '' ? null : value), isoDate.nullable())
      .refine((day) => day === null || isCalendarDay(day), 'date invalide'),
  })
  .refine((command) => command.endDate === null || command.endDate >= command.startDate, {
    path: ['endDate'],
    error: 'la fin doit suivre le début',
  })
  .refine((command) => command.startDate.startsWith(String(command.year)), {
    path: ['startDate'],
    error: 'la date doit tomber dans l’année de l’édition',
  });

/**
 * Préparer l'édition suivante (0059) : épreuves et distances, en brouillon. Les
 * informations publiées ne suivent pas : une édition revalide les siennes.
 */
export async function duplicateEdition(
  context: EventSiteEditingContext,
  input: unknown,
): Promise<void> {
  const useCase = 'duplicateEdition';
  const command = parseCommand(duplicateEditionCommandSchema, input, useCase);

  const permissions = await permissionsOf(context, command.organizationId, useCase);
  if (!permissions.canEdit) throw forbiddenError(useCase);
  await eventOf(context, command.organizationId, command.eventId, useCase);

  const repository = context.repositories.eventSiteEditing;
  const editions = await repository.listEditions(command.eventId);
  if (!editions.some((edition) => edition.id === command.sourceEditionId)) {
    throw notFoundError(useCase, 'édition');
  }

  try {
    await repository.duplicateEdition(
      command.sourceEditionId,
      command.year,
      command.startDate,
      command.endDate,
    );
  } catch (error) {
    if (error instanceof DbError && error.code === 'conflict') {
      throw validationError(useCase, 'édition déjà créée', {
        year: `L’édition ${String(command.year)} existe déjà.`,
      });
    }
    throw translate(error, useCase);
  }
}

const httpsUrl = z
  .string()
  .trim()
  .max(2048)
  .url('adresse invalide')
  .refine((value) => value.startsWith('https://'), 'l’adresse doit commencer par https://');

const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
    schema.nullable(),
  );

/** Un jour et une heure civils, tels qu'un champ `datetime-local` les rend. */
const civilDateTime = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/u, 'date et heure attendues')
  .refine((value) => isCalendarDay(value.slice(0, 10)), 'date invalide');

const NO_VOLUNTEERS = { text: null, contactName: null, email: null, phone: null } as const;

export const saveEventSiteCommandSchema = z.object({
  organizationId: uuid,
  eventId: uuid,
  accentColor: optional(
    z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^#[0-9a-f]{6}$/u, 'couleur attendue au format #rrggbb'),
  ),
  headingFont: optional(z.enum(SITE_HEADING_FONTS)),
  contactEmail: optional(z.string().trim().max(254).email('adresse e-mail invalide')),
  sections: z
    .array(
      z
        .object({
          // Ignoré pour une rubrique proposée : son titre et son moment viennent de la liste.
          title: z.string().trim().max(80).default(''),
          body: z.string().trim().min(1, 'texte requis').max(4000),
          moment: z.enum(SITE_MOMENTS).default('before'),
          topicKey: z.enum(SITE_PRACTICAL_TOPIC_KEYS).nullable().default(null),
        })
        .superRefine((section, context) => {
          if (section.topicKey === null && section.title === '') {
            context.addIssue({ code: 'custom', path: ['title'], message: 'titre requis' });
          }
        })
        .transform((section) => {
          if (section.topicKey === null) return section;
          const topic = sitePracticalTopic(section.topicKey);
          return { ...section, title: topic.title, moment: topic.moment };
        }),
    )
    .max(20, '20 rubriques au plus')
    .refine((sections) => {
      const keys = sections.flatMap((section) => section.topicKey ?? []);
      return new Set(keys).size === keys.length;
    }, 'une rubrique ne s’écrit qu’une fois'),
  content: z
    .object({
      presentation: optional(z.string().trim().max(4000)),
      venue: optional(z.string().trim().max(120)),
      video: z
        .preprocess(
          (value) => (typeof value === 'string' ? value.trim() : (value ?? '')),
          z.string().max(2048),
        )
        .optional()
        .transform((value, context) => {
          if (value === undefined || value === '') return null;
          const video = parseSiteVideoUrl(value);
          if (video === null) {
            context.addIssue({ code: 'custom', message: 'adresse YouTube ou Vimeo attendue' });
            return z.NEVER;
          }
          return video;
        }),
      figures: z
        .array(
          z.object({
            value: z.string().trim().min(1, 'valeur requise').max(20),
            label: z.string().trim().min(1, 'libellé requis').max(60),
          }),
        )
        .max(4, 'quatre chiffres au plus'),
      links: z.object({
        results: optional(httpsUrl),
        live: optional(httpsUrl),
        volunteers: optional(httpsUrl),
        newsletter: optional(httpsUrl),
        facebook: optional(httpsUrl),
        instagram: optional(httpsUrl),
        strava: optional(httpsUrl),
      }),
      volunteers: z
        .object({
          text: optional(z.string().trim().max(1000, '1 000 caractères au plus')).default(null),
          contactName: optional(z.string().trim().max(120)).default(null),
          email: optional(z.string().trim().max(254).email('adresse e-mail invalide')).default(
            null,
          ),
          phone: optional(
            z
              .string()
              .trim()
              .regex(/^\+?[0-9][0-9 .()-]{5,24}$/u, 'numéro de téléphone invalide'),
          ).default(null),
        })
        .default(NO_VOLUNTEERS)
        .superRefine((volunteers, context) => {
          const contact = [volunteers.contactName, volunteers.email, volunteers.phone];
          if (volunteers.text === null && contact.some((value) => value !== null)) {
            context.addIssue({
              code: 'custom',
              path: ['text'],
              message: 'présentez la mission en quelques mots : sans texte, le bloc n’apparaît pas',
            });
          }
        }),
    })
    .nullable()
    .default(null),
  program: z
    .array(
      z.object({
        day: isoDate.refine(isCalendarDay, 'date invalide'),
        time: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/u, 'heure requise'),
        title: z.string().trim().min(1, 'intitulé requis').max(120),
        location: optional(z.string().trim().max(120)),
      }),
    )
    .max(40, '40 lignes au plus')
    .nullable()
    .default(null),
  registration: z
    .object({
      editionId: uuid,
      editionUrl: optional(httpsUrl),
      races: z.array(
        z.object({
          raceId: uuid,
          url: optional(httpsUrl),
          bibCount: optional(
            z.coerce
              .number('nombre attendu')
              .int('nombre entier attendu')
              .min(1, 'au moins 1')
              .max(100000, '100 000 au plus'),
          ).default(null),
          priceLabel: optional(z.string().trim().max(40, '40 caractères au plus')).default(null),
        }),
      ),
      /** Saisis en heure locale de l'épreuve ; convertis en instants à l'enregistrement. */
      opensAt: optional(civilDateTime).default(null),
      closesAt: optional(civilDateTime).default(null),
      bibPickupAt: optional(civilDateTime).default(null),
    })
    .refine(
      (registration) =>
        registration.opensAt === null ||
        registration.closesAt === null ||
        registration.closesAt > registration.opensAt,
      { path: ['closesAt'], error: 'la clôture doit suivre l’ouverture' },
    )
    .nullable(),
});

export type SaveEventSiteCommand = z.input<typeof saveEventSiteCommandSchema>;

/** Le fuseau où l'organisation lit ses heures : celui de la première épreuve de l'édition. */
export function siteTimeZone(
  races: readonly Pick<EventSiteRaceRecord, 'startDatetime' | 'timezone'>[],
): string {
  const first = [...races].sort((left, right) =>
    left.startDatetime.localeCompare(right.startDatetime),
  )[0];
  return first?.timezone ?? 'Europe/Paris';
}

export async function saveEventSite(
  context: EventSiteEditingContext,
  input: unknown,
): Promise<void> {
  const useCase = 'saveEventSite';
  const command = parseCommand(saveEventSiteCommandSchema, input, useCase);

  const permissions = await permissionsOf(context, command.organizationId, useCase);
  if (!permissions.canEdit) throw forbiddenError(useCase);
  await eventOf(context, command.organizationId, command.eventId, useCase);

  if (command.accentColor !== null) {
    const issue = accentContrastIssue(command.accentColor);
    if (issue !== null) {
      const ratio = issue.ratio.toLocaleString('fr-FR');
      throw validationError(useCase, 'couleur d’accent trop peu contrastée', {
        accentColor:
          issue.kind === 'text_on_accent'
            ? `Le texte des boutons ne se lirait pas assez sur cette couleur (${ratio}:1, il faut 4,5:1).`
            : `Cette couleur ne se détache pas assez du fond (${ratio}:1, il faut 3:1).`,
      });
    }
  }

  if (command.program !== null && command.registration === null) {
    throw validationError(useCase, 'le programme se rattache à une édition');
  }

  let registration = null;
  if (command.registration !== null) {
    const repository = context.repositories.eventSiteEditing;
    const editions = await repository.listEditions(command.eventId);
    if (!editions.some((edition) => edition.id === command.registration?.editionId)) {
      throw notFoundError(useCase, 'édition');
    }
    const races = await repository.listRaces(command.registration.editionId);
    const known = new Set(races.map((race) => race.id));
    if (command.registration.races.some((race) => !known.has(race.raceId))) {
      throw notFoundError(useCase, 'épreuve');
    }

    // L'heure saisie est celle du lieu : le fuseau de la première épreuve (0055).
    const timeZone = siteTimeZone(races);
    const instant = (value: string | null) =>
      value === null ? null : civilToInstant(value.slice(0, 10), value.slice(11, 16), timeZone);
    const { opensAt, closesAt, bibPickupAt, ...rest } = command.registration;
    registration = {
      ...rest,
      calendar: {
        registrationOpensAt: instant(opensAt),
        registrationClosesAt: instant(closesAt),
        bibPickupStartsAt: instant(bibPickupAt),
      },
    };
  }

  try {
    await context.repositories.eventSiteEditing.save({
      eventId: command.eventId,
      accentColor: command.accentColor,
      headingFont: command.headingFont,
      contactEmail: command.contactEmail,
      sections: command.sections,
      content: command.content,
      program: command.program,
      registration,
    });
  } catch (error) {
    throw translate(error, useCase);
  }
}

export const setEventSiteStatusCommandSchema = z.object({
  organizationId: uuid,
  eventId: uuid,
  status: z.enum(['published', 'draft']),
});

/** Mettre en ligne ou retirer : owner ou admin. La suspension appartient à l'admin PLUKA. */
export async function setEventSiteStatus(
  context: EventSiteEditingContext,
  input: unknown,
): Promise<void> {
  const useCase = 'setEventSiteStatus';
  const command = parseCommand(setEventSiteStatusCommandSchema, input, useCase);

  const permissions = await permissionsOf(context, command.organizationId, useCase);
  if (!permissions.canPublish) throw forbiddenError(useCase);
  const event = await eventOf(context, command.organizationId, command.eventId, useCase);

  const site = await context.repositories.eventSiteEditing.findSite(event.id);
  if (site === null) {
    throw invalidStateError(useCase, 'enregistrez le site avant de le mettre en ligne');
  }
  if (site.status === 'suspended') {
    throw invalidStateError(useCase, 'site suspendu par PLUKA');
  }
  if (command.status === 'published' && !isSiteSubdomain(event.slug)) {
    throw validationError(useCase, 'l’adresse de l’événement ne peut pas servir de sous-domaine');
  }

  try {
    await context.repositories.eventSiteEditing.setStatus(event.id, command.status);
  } catch (error) {
    throw translate(error, useCase);
  }
}

/** Le poids maximal d'une image déposée, avant réencodage. */
export const EVENT_SITE_IMAGE_MAX_BYTES = 8 * 1024 * 1024;

const ACCEPTED_IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'] as const;

export const uploadEventSiteImageCommandSchema = z.object({
  organizationId: uuid,
  eventId: uuid,
  kind: z.enum(EVENT_SITE_IMAGE_KINDS),
  contentType: z.enum(ACCEPTED_IMAGE_TYPES, 'image PNG, JPEG ou WebP attendue'),
  bytes: z
    .instanceof(Uint8Array)
    .refine((bytes) => bytes.byteLength > 0, 'fichier vide')
    .refine((bytes) => bytes.byteLength <= EVENT_SITE_IMAGE_MAX_BYTES, 'image de 8 Mo au plus'),
});

function previousPath(site: EventSiteRecord | null, kind: EventSiteImageKind): string | null {
  if (site === null) return null;
  if (kind === 'volunteers') return site.volunteers.photoPath;
  return kind === 'logo' ? site.logoPath : site.coverPath;
}

/**
 * Déposer le logo ou la couverture. L'image est réencodée avant d'être
 * stockée (métadonnées et contenu piégé retirés), sous un nom neuf : une
 * ancienne adresse mise en cache ne montre jamais la nouvelle image à moitié.
 * L'ancienne image est retirée une fois la nouvelle en place.
 */
export async function uploadEventSiteImage(
  context: EventSiteImageContext,
  input: unknown,
): Promise<void> {
  const useCase = 'uploadEventSiteImage';
  const command = parseCommand(uploadEventSiteImageCommandSchema, input, useCase);

  // Avant tout traitement et tout dépôt : le rôle, puis l'événement.
  const permissions = await permissionsOf(context, command.organizationId, useCase);
  if (!permissions.canEdit) throw forbiddenError(useCase);
  const event = await eventOf(context, command.organizationId, command.eventId, useCase);

  let image;
  try {
    image = await context.images.process(command.kind, command.bytes);
  } catch (error) {
    if (error instanceof EventSiteImageRejected) {
      throw validationError(useCase, error.message, { file: error.message });
    }
    throw error;
  }

  const site = await context.repositories.eventSiteEditing.findSite(event.id);
  const path = `${event.id}/${command.kind}-${globalThis.crypto.randomUUID()}.${image.extension}`;

  await context.assets.upload(path, image.bytes, image.contentType);
  try {
    await context.repositories.eventSiteEditing.setImage(event.id, command.kind, path);
  } catch (error) {
    await context.assets.remove([path]).catch(() => undefined);
    throw translate(error, useCase);
  }

  const old = previousPath(site, command.kind);
  if (old !== null) await context.assets.remove([old]).catch(() => undefined);
}

export const removeEventSiteImageCommandSchema = z.object({
  organizationId: uuid,
  eventId: uuid,
  kind: z.enum(EVENT_SITE_IMAGE_KINDS),
});

export async function removeEventSiteImage(
  context: EventSiteImageContext,
  input: unknown,
): Promise<void> {
  const useCase = 'removeEventSiteImage';
  const command = parseCommand(removeEventSiteImageCommandSchema, input, useCase);

  const permissions = await permissionsOf(context, command.organizationId, useCase);
  if (!permissions.canEdit) throw forbiddenError(useCase);
  const event = await eventOf(context, command.organizationId, command.eventId, useCase);

  const site = await context.repositories.eventSiteEditing.findSite(event.id);
  const old = previousPath(site, command.kind);
  if (old === null) return;

  try {
    await context.repositories.eventSiteEditing.setImage(event.id, command.kind, null);
  } catch (error) {
    throw translate(error, useCase);
  }
  await context.assets.remove([old]).catch(() => undefined);
}

/** Le nombre de photos d'une galerie (EVENT_SITE §3.10). La base revérifie. */
export const EVENT_SITE_GALLERY_MAX_PHOTOS = 12;

export const addEventSiteGalleryPhotoCommandSchema = z.object({
  organizationId: uuid,
  eventId: uuid,
  alt: optional(z.string().trim().max(200)),
  contentType: uploadEventSiteImageCommandSchema.shape.contentType,
  bytes: uploadEventSiteImageCommandSchema.shape.bytes,
});

/** Ajouter une photo : même réencodage et même dépôt que le logo, sous un nom neuf. */
export async function addEventSiteGalleryPhoto(
  context: EventSiteImageContext,
  input: unknown,
): Promise<void> {
  const useCase = 'addEventSiteGalleryPhoto';
  const command = parseCommand(addEventSiteGalleryPhotoCommandSchema, input, useCase);

  const permissions = await permissionsOf(context, command.organizationId, useCase);
  if (!permissions.canEdit) throw forbiddenError(useCase);
  const event = await eventOf(context, command.organizationId, command.eventId, useCase);

  const repository = context.repositories.eventSiteEditing;
  const photos = await repository.listGallery(event.id);
  if (photos.length >= EVENT_SITE_GALLERY_MAX_PHOTOS) {
    throw validationError(useCase, 'douze photos au plus');
  }

  let image;
  try {
    image = await context.images.process('gallery', command.bytes);
  } catch (error) {
    if (error instanceof EventSiteImageRejected) {
      throw validationError(useCase, error.message, { file: error.message });
    }
    throw error;
  }

  const path = `${event.id}/gallery-${globalThis.crypto.randomUUID()}.${image.extension}`;

  await context.assets.upload(path, image.bytes, image.contentType);
  try {
    await repository.addGalleryPhoto(event.id, path, command.alt);
  } catch (error) {
    await context.assets.remove([path]).catch(() => undefined);
    throw translate(error, useCase);
  }
}

export const removeEventSiteGalleryPhotoCommandSchema = z.object({
  organizationId: uuid,
  eventId: uuid,
  photoId: uuid,
});

export async function removeEventSiteGalleryPhoto(
  context: EventSiteImageContext,
  input: unknown,
): Promise<void> {
  const useCase = 'removeEventSiteGalleryPhoto';
  const command = parseCommand(removeEventSiteGalleryPhotoCommandSchema, input, useCase);

  const permissions = await permissionsOf(context, command.organizationId, useCase);
  if (!permissions.canEdit) throw forbiddenError(useCase);
  const event = await eventOf(context, command.organizationId, command.eventId, useCase);

  const repository = context.repositories.eventSiteEditing;
  const photo = (await repository.listGallery(event.id)).find(
    (candidate) => candidate.id === command.photoId,
  );
  if (photo === undefined) throw notFoundError(useCase, 'photo');

  try {
    await repository.removeGalleryPhoto(photo.id);
  } catch (error) {
    throw translate(error, useCase);
  }
  await context.assets.remove([photo.path]).catch(() => undefined);
}

export const setEventSiteDocumentPublicCommandSchema = z.object({
  organizationId: uuid,
  eventId: uuid,
  sourceId: uuid,
  public: z.boolean(),
});

/**
 * Diffuser un document sur le site, ou le retirer : owner ou admin, comme la
 * mise en ligne (EVENT_SITE §3.4, AGENTS §66). Le document doit appartenir à
 * l'édition du site.
 */
export async function setEventSiteDocumentPublic(
  context: EventSiteEditingContext,
  input: unknown,
): Promise<void> {
  const useCase = 'setEventSiteDocumentPublic';
  const command = parseCommand(setEventSiteDocumentPublicCommandSchema, input, useCase);

  const permissions = await permissionsOf(context, command.organizationId, useCase);
  if (!permissions.canPublish) throw forbiddenError(useCase);
  await eventOf(context, command.organizationId, command.eventId, useCase);

  const repository = context.repositories.eventSiteEditing;
  const editions = await repository.listEditions(command.eventId);
  const documents = (
    await Promise.all(editions.map((edition) => repository.listDocuments(edition.id)))
  ).flat();
  if (!documents.some((document) => document.id === command.sourceId)) {
    throw notFoundError(useCase, 'document');
  }

  try {
    await repository.setDocumentPublic(command.sourceId, command.public);
  } catch (error) {
    throw translate(error, useCase);
  }
}
