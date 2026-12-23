import { z } from 'zod';

import {
  DbError,
  type EntitlementRepositories,
  type OutingManualConditions,
  type OutingPointInput,
  type OutingPointType,
  type OutingRecord,
  type OutingRepositories,
  type OutingStatus,
  type ParticipationRepositories,
} from '@pluka/db';

import type { Actor } from '../authorization/organization-role.js';
import type { Capability } from '../entitlements/capabilities.js';
import { EntitlementError } from '../entitlements/errors.js';
import {
  can,
  linkedOutingUsageKey,
  QUOTA_CAPABILITY,
  resolveEntitlementContext,
  type EntitlementContext,
  type EntitlementDecision,
} from '../entitlements/resolver.js';
import {
  forbiddenError,
  notFoundError,
  parseCommand,
  validationError,
  type DomainError,
} from '../errors.js';
import { listOwnParticipations } from '../participation/use-cases.js';
import { civilToInstant } from '../site/editing.js';
import {
  OUTING_GPX_MAX_BYTES,
  OutingTrackError,
  outingElapsedSeconds,
  outingPaceNotes,
  positionAt,
  prepareOutingTrack,
  profileSamples,
  trackFromCoordinates,
  type OutingPaceNote,
  type OutingProfileSample,
  type OutingTrackPoint,
} from './track.js';

/**
 * Mes sorties — 00_PRODUCT_SPEC §19 ; 04_ENTITLEMENTS §27 à §34, §57 à §60 ;
 * 03_PRIVACY_RLS §39, §87 ; migration 0120.
 *
 * Une sortie est un objet personnel, distinct d'une course : un nom, une
 * trace GPX, une durée choisie par le coureur, un jour et une heure
 * facultatifs, des conditions qu'il déclare. Ses points — eau, ravito, autre —
 * reçoivent une heure de passage quand la durée le permet.
 *
 * LES DROITS
 *
 * - Lire ses sorties est gratuit (`outing.read`, §57) : un droit expiré ne
 *   reprend pas ce que le coureur a écrit.
 * - Race Pass et Pass Édition : deux sorties liées à la course couverte
 *   (`outing.create_linked`, quota §27, §28), qu'on peut ensuite modifier.
 * - Pass Saison : des sorties liées ou non, sans quota (§29).
 * - Free : aucune création (§30).
 *
 * Supprimer une sortie ne demande aucun droit : c'est la donnée du coureur. Et
 * cela ne rend pas sa place du quota (§32).
 */

export const OUTING_DEFAULT_TIMEZONE = 'Europe/Paris';

/** Les points qu'un coureur pose lui-même — §19.2. Départ et arrivée viennent de la trace. */
export const OUTING_POINT_KINDS = ['water', 'aid', 'other'] as const;
export type OutingPointKind = (typeof OUTING_POINT_KINDS)[number];

/** Deux points ne se superposent pas : le moteur répartit la durée entre eux. */
export const OUTING_POINT_MIN_SPACING_KM = 0.1;

export const OUTING_NAME_MAX = 120;
export const OUTING_POINT_NAME_MAX = 80;

/** Bornes de saisie : une minute à cent heures. */
export const OUTING_DURATION_MAX_MINUTES = 6000;

export interface OutingContext {
  readonly repositories: OutingRepositories & EntitlementRepositories & ParticipationRepositories;
  readonly actor: Actor;
  readonly now: () => Date;
  readonly disabledCapabilities?: ReadonlySet<Capability>;
}

/** De quoi décider d'un droit sur une sortie : la session et les droits du coureur. */
export type OutingDecisionContext = Pick<
  OutingContext,
  'actor' | 'now' | 'disabledCapabilities'
> & {
  readonly repositories: EntitlementRepositories;
};

export interface OutingLinkedRace {
  readonly participantRaceId: string;
  readonly name: string;
}

export interface OutingSummary {
  readonly id: string;
  readonly name: string;
  readonly status: OutingStatus;
  readonly plannedDate: string | null;
  readonly plannedStartAt: string | null;
  readonly timezone: string;
  readonly plannedDurationSeconds: number | null;
  readonly distanceKm: number | null;
  readonly elevationGainM: number | null;
  readonly elevationLossM: number | null;
  readonly manualConditions: OutingManualConditions;
  readonly linkedRace: OutingLinkedRace | null;
}

/** Une course à laquelle une nouvelle sortie peut être liée. */
export interface OutingLinkOption {
  readonly participantRaceId: string;
  readonly raceName: string;
  readonly startsAt: string;
  /** Le quota du droit qui s'applique ; null quand rien ne se compte (Pass Saison, bêta). */
  readonly quota: {
    readonly max: number;
    readonly used: number;
    readonly remaining: number;
  } | null;
  /** Faux quand le quota est épuisé. */
  readonly allowed: boolean;
}

export interface OutingAccess {
  /** Une sortie sans course (Pass Saison). */
  readonly canCreatePersonal: boolean;
  /** Les courses auxquelles lier une sortie, à venir d'abord. */
  readonly linkOptions: readonly OutingLinkOption[];
  readonly canCreate: boolean;
}

export interface MyOutings {
  readonly outings: readonly OutingSummary[];
  readonly access: OutingAccess;
}

export interface OutingPointView {
  readonly id: string;
  readonly name: string;
  readonly pointType: OutingPointType;
  readonly distanceKm: number;
  readonly altitudeM: number | null;
  readonly plannedElapsedSeconds: number | null;
  readonly plannedArrivalAt: string | null;
}

export interface OutingDetail {
  readonly outing: OutingSummary;
  /** Départ, points du coureur, arrivée, dans l'ordre du parcours. */
  readonly points: readonly OutingPointView[];
  readonly profile: readonly OutingProfileSample[];
  /** Le coureur peut modifier sa sortie et ses points. */
  readonly canEdit: boolean;
  /**
   * Sans ce droit, mais avec le Race Pass ou le Pass Édition de la course liée :
   * la sortie n'est pas l'une des deux incluses (04 §36). Le Pass Saison l'ouvrirait.
   */
  readonly notIncluded: boolean;
}

export interface OutingGpxPreview {
  readonly trackName: string | null;
  readonly distanceKm: number;
  readonly elevationGainM: number;
  readonly elevationLossM: number;
  readonly profile: readonly OutingProfileSample[];
}

// ============================================================
// Schémas
// ============================================================

const uuid = z.uuid();
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/u, 'Date attendue au format AAAA-MM-JJ.')
  .refine((day) => {
    const date = new Date(`${day}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(day);
  }, 'Cette date n’existe pas.');
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/u, 'Heure attendue au format HH:MM.');

const conditionsSchema = z
  .object({
    hot: z.boolean().default(false),
    cold: z.boolean().default(false),
    night: z.boolean().default(false),
  })
  .strict();

const scheduleShape = {
  name: z.string().trim().min(1, 'Donne un nom à ta sortie.').max(OUTING_NAME_MAX),
  plannedDurationMinutes: z
    .number()
    .int()
    .min(1, 'Indique une durée.')
    .max(OUTING_DURATION_MAX_MINUTES, 'Cent heures au plus.'),
  plannedDate: isoDate.nullable().default(null),
  startTime: clock.nullable().default(null),
  conditions: conditionsSchema.default({ hot: false, cold: false, night: false }),
};

export const createOutingCommandSchema = z
  .object({
    outingId: uuid,
    gpx: z.string().min(1, 'Choisis un fichier GPX.'),
    linkedParticipantRaceId: uuid.nullable().default(null),
    ...scheduleShape,
  })
  .strict();

export const updateOutingCommandSchema = z.object({ outingId: uuid, ...scheduleShape }).strict();

export const addOutingPointCommandSchema = z
  .object({
    outingId: uuid,
    name: z.string().trim().min(1, 'Donne un nom à ce point.').max(OUTING_POINT_NAME_MAX),
    pointType: z.enum(OUTING_POINT_KINDS),
    distanceKm: z.number().finite().positive('Le point doit être après le départ.'),
  })
  .strict();

export const removeOutingPointCommandSchema = z.object({ outingId: uuid, pointId: uuid }).strict();

export const outingQuerySchema = z.object({ outingId: uuid }).strict();

export const previewOutingGpxCommandSchema = z
  .object({ gpx: z.string().min(1, 'Choisis un fichier GPX.') })
  .strict();

// ============================================================
// Outils
// ============================================================

function entitlementContextOf(
  context: OutingDecisionContext,
  base: {
    readonly entitlements: Parameters<typeof resolveEntitlementContext>[0]['entitlements'];
    readonly betaGrants: Parameters<typeof resolveEntitlementContext>[0]['betaGrants'];
  },
  participantRaceId: string | null,
  linkedOutingUsage: number,
): EntitlementContext {
  return resolveEntitlementContext({
    userId: context.actor.userId,
    participantRaceId,
    entitlements: base.entitlements,
    betaGrants: base.betaGrants,
    linkedOutingUsage,
    ...(context.disabledCapabilities === undefined
      ? {}
      : { disabledCapabilities: context.disabledCapabilities }),
    now: context.now(),
  });
}

async function loadGrants(context: OutingDecisionContext) {
  const [entitlements, betaGrants] = await Promise.all([
    context.repositories.entitlements.listByUser(context.actor.userId),
    context.repositories.entitlements.listBetaGrantsByUser(context.actor.userId),
  ]);
  return { entitlements, betaGrants };
}

/** Le droit d'agir sur une sortie, relu à chaque mutation (04 §91). */
async function decide(
  context: OutingDecisionContext,
  capability: Capability,
  participantRaceId: string | null,
): Promise<EntitlementDecision> {
  const grants = await loadGrants(context);
  const usage =
    participantRaceId === null
      ? 0
      : await context.repositories.entitlements.countUsage(
          context.actor.userId,
          QUOTA_CAPABILITY,
          participantRaceId,
        );

  return can(entitlementContextOf(context, grants, participantRaceId, usage), capability);
}

async function authorize(
  context: OutingContext,
  capability: Capability,
  participantRaceId: string | null,
): Promise<EntitlementDecision> {
  const decision = await decide(context, capability, participantRaceId);
  if (!decision.allowed) throw new EntitlementError(capability, decision);
  return decision;
}

async function participationNames(context: OutingContext) {
  const participations = await listOwnParticipations({
    repositories: context.repositories,
    actor: context.actor,
    now: context.now,
  });
  return participations;
}

function summaryOf(record: OutingRecord, names: ReadonlyMap<string, string>): OutingSummary {
  const link = record.linkedParticipantRaceId;
  const name = link === null ? undefined : names.get(link);

  return {
    id: record.id,
    name: record.name,
    status: record.status,
    plannedDate: record.plannedDate,
    plannedStartAt: record.plannedStartAt,
    timezone: record.timezone,
    plannedDurationSeconds: record.plannedDurationSeconds,
    distanceKm: record.distanceKm,
    elevationGainM: record.elevationGainM,
    elevationLossM: record.elevationLossM,
    manualConditions: record.manualConditions,
    linkedRace: link === null || name === undefined ? null : { participantRaceId: link, name },
  };
}

const TRACK_MESSAGES: Readonly<Record<OutingTrackError['problem'], string>> = {
  unreadable: 'Ce fichier n’est pas une trace GPX lisible.',
  too_short: 'Cette trace est trop courte pour en tirer un profil.',
  no_elevation:
    'Cette trace n’a pas d’altitudes : PLUKA ne peut en tirer ni le profil ni les heures de passage.',
  too_large: `Ce fichier dépasse ${Math.round(OUTING_GPX_MAX_BYTES / 1024 / 1024)} Mo.`,
};

function readTrack(gpx: string, useCase: string) {
  try {
    return prepareOutingTrack(gpx);
  } catch (error) {
    if (error instanceof OutingTrackError) {
      throw validationError(useCase, 'trace GPX inexploitable', {
        gpx: TRACK_MESSAGES[error.problem],
      });
    }
    throw error;
  }
}

/** Le départ, s'il a un jour et une heure : sinon les heures restent des durées. */
function startInstant(
  plannedDate: string | null,
  startTime: string | null,
  timezone: string,
): string | null {
  return plannedDate === null || startTime === null
    ? null
    : civilToInstant(plannedDate, startTime, timezone);
}

interface PlannedPoint {
  readonly id?: string;
  readonly name: string;
  readonly pointType: OutingPointType;
  readonly distanceKm: number;
}

/**
 * Place chaque point sur la trace et lui donne son heure de passage.
 *
 * Départ et arrivée sont posés par la trace ; les points du coureur se
 * rangent entre eux, dans l'ordre du parcours. Sans durée calculable, les
 * heures restent vides plutôt que fausses.
 */
function plannedPoints(
  track: readonly OutingTrackPoint[],
  totalKm: number,
  userPoints: readonly PlannedPoint[],
  durationSeconds: number,
  startAt: string | null,
  ids: { readonly start?: string; readonly finish?: string } = {},
): OutingPointInput[] {
  const ordered: PlannedPoint[] = [
    {
      ...(ids.start === undefined ? {} : { id: ids.start }),
      name: 'Départ',
      pointType: 'start',
      distanceKm: 0,
    },
    ...[...userPoints].sort((left, right) => left.distanceKm - right.distanceKm),
    {
      ...(ids.finish === undefined ? {} : { id: ids.finish }),
      name: 'Arrivée',
      pointType: 'finish',
      distanceKm: totalKm,
    },
  ];

  const elapsed = outingElapsedSeconds(
    track,
    ordered.map((point, index) => ({
      key: String(index),
      distanceMeters: point.distanceKm * 1000,
    })),
    durationSeconds,
  );

  return ordered.map((point, index) => {
    const position = positionAt(track, point.distanceKm * 1000);
    const seconds = elapsed?.get(String(index)) ?? null;

    return {
      ...(point.id === undefined ? {} : { id: point.id }),
      name: point.name,
      pointType: point.pointType,
      distanceKm: Math.round(point.distanceKm * 100) / 100,
      latitude: Math.round(position.latitude * 1e6) / 1e6,
      longitude: Math.round(position.longitude * 1e6) / 1e6,
      altitudeM: Math.round(position.elevationMeters),
      plannedElapsedSeconds: seconds,
      plannedArrivalAt:
        seconds === null || startAt === null
          ? null
          : new Date(Date.parse(startAt) + seconds * 1000).toISOString(),
    };
  });
}

function scheduleError(useCase: string): DomainError {
  return validationError(useCase, 'heure sans jour', {
    plannedDate: 'Indique le jour de ta sortie pour fixer une heure de départ.',
  });
}

function translate(error: unknown, useCase: string): unknown {
  if (!(error instanceof DbError)) return error;

  switch (error.code) {
    case 'permission_denied':
      return forbiddenError(useCase);
    case 'not_found':
      return notFoundError(useCase, 'sortie');
    case 'constraint_violation':
      return validationError(useCase, 'sortie hors des valeurs admises');
    case 'invalid_state':
      // 0120 : une autre création a pris la dernière place entre-temps.
      return new EntitlementError(QUOTA_CAPABILITY, {
        allowed: false,
        reason: 'quota_exceeded',
        sourceEntitlementId: null,
      });
    default:
      return error;
  }
}

async function loadOwnOuting(
  context: OutingContext,
  outingId: string,
  useCase: string,
): Promise<OutingRecord> {
  // La RLS ne rend que ses propres sorties : celle d'un autre est introuvable,
  // jamais « interdite » (03_PRIVACY_RLS §120).
  const outing = await context.repositories.outings.findById(outingId);
  if (outing === null) throw notFoundError(useCase, 'sortie');
  return outing;
}

async function loadTrack(context: OutingContext, outing: OutingRecord, useCase: string) {
  const coordinates = await context.repositories.outings.readTrack(outing.id);
  if (coordinates === null || coordinates.length < 2) {
    throw notFoundError(useCase, 'trace de la sortie');
  }
  return trackFromCoordinates(coordinates, outing.distanceKm);
}

/**
 * Race Pass et Pass Édition ne valent que sur « leurs deux sorties liées »
 * (04 §36, §38) : celles dont la création a consommé leur quota (§27, §28,
 * §33). Une sortie liée créée sous le Pass Saison ou la bêta n'en a pas consommé
 * (§88) : quand ce droit s'achève, le Race Pass ne l'ouvre pas, même s'il lui
 * reste du quota (décisions du 2026-12-03). Pass Saison et la bêta valent sur
 * toutes les sorties.
 *
 * Refus : `quota_exceeded`, la sortie n'est pas l'une des deux incluses.
 */
async function decideOnIncludedOuting(
  context: OutingDecisionContext,
  capability: Capability,
  outing: Pick<OutingRecord, 'id' | 'linkedParticipantRaceId'>,
): Promise<EntitlementDecision> {
  const decision = await decide(context, capability, outing.linkedParticipantRaceId);
  if (
    !decision.allowed ||
    (decision.reason !== 'race_pass' && decision.reason !== 'organizer_included')
  ) {
    return decision;
  }
  const included = await context.repositories.entitlements.hasUsage(
    context.actor.userId,
    QUOTA_CAPABILITY,
    linkedOutingUsageKey(outing.id),
  );
  return included
    ? decision
    : {
        allowed: false,
        reason: 'quota_exceeded',
        sourceEntitlementId: decision.sourceEntitlementId,
      };
}

/**
 * Modifier une sortie, et ce qu'elle porte — sa Nutrition, son matériel : le
 * Race Pass ou le Pass Édition de sa course sur ses deux sorties incluses,
 * Pass Saison sur toutes (§57 à §60). Supprimer la sortie, ou désactiver sa
 * Nutrition, ne le demande pas.
 */
export function decideOutingEdit(
  context: OutingDecisionContext,
  outing: Pick<OutingRecord, 'id' | 'linkedParticipantRaceId'>,
): Promise<EntitlementDecision> {
  return decideOnIncludedOuting(context, 'outing.edit', outing);
}

/**
 * Les Conditions d'une sortie (04 §36 à §38) : la même règle. Une sortie
 * libre n'est jamais couverte par le Race Pass d'une course.
 */
export function decideOutingConditions(
  context: OutingDecisionContext,
  outing: Pick<OutingRecord, 'id' | 'linkedParticipantRaceId'>,
): Promise<EntitlementDecision> {
  return decideOnIncludedOuting(context, 'conditions.outing.read', outing);
}

/**
 * Préparer une sortie liée à une course (04 §31) : le droit de sa course, dans
 * la limite de ses deux sorties incluses, ou le Pass Saison.
 */
export function decideLinkedOutingCreation(
  context: OutingDecisionContext,
  participantRaceId: string,
): Promise<EntitlementDecision> {
  return decide(context, QUOTA_CAPABILITY, participantRaceId);
}

async function authorizeEdit(context: OutingContext, outing: OutingRecord): Promise<void> {
  const decision = await decideOutingEdit(context, outing);
  if (!decision.allowed) throw new EntitlementError('outing.edit', decision);
}

// ============================================================
// Lectures
// ============================================================

/** Mes sorties, et ce que le coureur peut créer. */
export async function listMyOutings(context: OutingContext): Promise<MyOutings> {
  const [records, participations, grants] = await Promise.all([
    context.repositories.outings.listByUser(context.actor.userId),
    participationNames(context),
    loadGrants(context),
  ]);

  const names = new Map(
    participations.map((participation) => [participation.participantRaceId, participation.name]),
  );

  const global = entitlementContextOf(context, grants, null, 0);
  const canCreatePersonal = can(global, 'outing.create_personal').allowed;

  const now = context.now().getTime();
  const active = participations
    .filter((participation) => participation.status === 'active')
    .sort((left, right) => {
      const leftPast = Date.parse(left.startsAt) < now;
      const rightPast = Date.parse(right.startsAt) < now;
      if (leftPast !== rightPast) return leftPast ? 1 : -1;
      return leftPast
        ? Date.parse(right.startsAt) - Date.parse(left.startsAt)
        : Date.parse(left.startsAt) - Date.parse(right.startsAt);
    });

  const linkOptions = (
    await Promise.all(
      active.map(async (participation): Promise<OutingLinkOption | null> => {
        const usage = await context.repositories.entitlements.countUsage(
          context.actor.userId,
          QUOTA_CAPABILITY,
          participation.participantRaceId,
        );
        const decision = can(
          entitlementContextOf(context, grants, participation.participantRaceId, usage),
          QUOTA_CAPABILITY,
        );

        if (!decision.allowed && decision.reason !== 'quota_exceeded') return null;

        return {
          participantRaceId: participation.participantRaceId,
          raceName: participation.name,
          startsAt: participation.startsAt,
          quota: decision.limits ?? null,
          allowed: decision.allowed,
        };
      }),
    )
  ).filter((option): option is OutingLinkOption => option !== null);

  return {
    outings: records.map((record) => summaryOf(record, names)),
    access: {
      canCreatePersonal,
      linkOptions,
      canCreate: canCreatePersonal || linkOptions.some((option) => option.allowed),
    },
  };
}

/** Une sortie : son profil, ses points et leurs heures. */
export async function getMyOuting(context: OutingContext, input: unknown): Promise<OutingDetail> {
  const useCase = 'getMyOuting';
  const query = parseCommand(outingQuerySchema, input, useCase);
  const outing = await loadOwnOuting(context, query.outingId, useCase);

  const [points, coordinates, participations, editDecision] = await Promise.all([
    context.repositories.outings.listPoints(outing.id),
    context.repositories.outings.readTrack(outing.id),
    participationNames(context),
    decideOutingEdit(context, outing),
  ]);

  const names = new Map(
    participations.map((participation) => [participation.participantRaceId, participation.name]),
  );
  const track =
    coordinates === null || coordinates.length < 2
      ? []
      : trackFromCoordinates(coordinates, outing.distanceKm);

  return {
    outing: summaryOf(outing, names),
    points: points.map((point) => ({
      id: point.id,
      name: point.name,
      pointType: point.pointType,
      distanceKm: point.distanceKm,
      altitudeM: point.altitudeM,
      plannedElapsedSeconds: point.plannedElapsedSeconds,
      plannedArrivalAt: point.plannedArrivalAt,
    })),
    profile: profileSamples(track),
    canEdit: editDecision.allowed,
    notIncluded: !editDecision.allowed && editDecision.reason === 'quota_exceeded',
  };
}

/**
 * PaceNotes d'une sortie — l'allure kilomètre par kilomètre (00_PRODUCT_SPEC
 * §19.2, PLAN_ENGINE §64.1).
 *
 * Calculées à la lecture, jamais stockées : le même moteur, la même durée et
 * les mêmes points que les heures de passage, qui tombent donc juste. Lisibles
 * avec la sortie, comme son Plan (§57). Nulles sans durée, sans trace, ou quand
 * le moteur ne peut pas répartir la durée.
 */
export async function getMyOutingPaceNotes(
  context: OutingContext,
  input: unknown,
): Promise<readonly OutingPaceNote[] | null> {
  const useCase = 'getMyOutingPaceNotes';
  const query = parseCommand(outingQuerySchema, input, useCase);
  const outing = await loadOwnOuting(context, query.outingId, useCase);
  if (outing.plannedDurationSeconds === null) return null;

  const [points, coordinates] = await Promise.all([
    context.repositories.outings.listPoints(outing.id),
    context.repositories.outings.readTrack(outing.id),
  ]);
  if (coordinates === null || coordinates.length < 2) return null;

  const track = trackFromCoordinates(coordinates, outing.distanceKm);
  const stops = [...points]
    .sort((left, right) => left.distanceKm - right.distanceKm)
    .map((point) => ({ key: point.id, distanceMeters: point.distanceKm * 1000 }));

  return outingPaceNotes(track, stops, outing.plannedDurationSeconds);
}

/**
 * Lit un GPX sans rien écrire : ce que le coureur verra avant de créer sa
 * sortie (distance, dénivelé, profil). Une sortie liée consomme une place du
 * quota ; il doit savoir ce qu'il importe avant de la dépenser.
 */
export function previewOutingGpx(input: unknown): OutingGpxPreview {
  const useCase = 'previewOutingGpx';
  const command = parseCommand(previewOutingGpxCommandSchema, input, useCase);
  const track = readTrack(command.gpx, useCase);

  return {
    trackName: track.trackName,
    distanceKm: track.distanceKm,
    elevationGainM: track.elevationGainM,
    elevationLossM: track.elevationLossM,
    profile: profileSamples(track.points, 80),
  };
}

// ============================================================
// Écritures
// ============================================================

/**
 * Crée une sortie depuis un GPX.
 *
 * Liée à une course : le droit de la course décide (Race Pass, Pass Édition,
 * Pass Saison), et le quota est consommé dans la même transaction que la création
 * (0120). Sans course : Pass Saison seulement.
 */
export async function createOuting(
  context: OutingContext,
  input: unknown,
): Promise<{ readonly outingId: string }> {
  const useCase = 'createOuting';
  const command = parseCommand(createOutingCommandSchema, input, useCase);

  if (command.startTime !== null && command.plannedDate === null) throw scheduleError(useCase);

  if (command.linkedParticipantRaceId !== null) {
    const participation = await context.repositories.participantRaces.findById(
      command.linkedParticipantRaceId,
    );
    if (participation === null || participation.userId !== context.actor.userId) {
      throw notFoundError(useCase, 'participation');
    }
  }

  const decision =
    command.linkedParticipantRaceId === null
      ? await authorize(context, 'outing.create_personal', null)
      : await authorize(context, QUOTA_CAPABILITY, command.linkedParticipantRaceId);

  const track = readTrack(command.gpx, useCase);
  const timezone = OUTING_DEFAULT_TIMEZONE;
  const startAt = startInstant(command.plannedDate, command.startTime, timezone);
  const durationSeconds = command.plannedDurationMinutes * 60;

  try {
    const outingId = await context.repositories.outings.create({
      id: command.outingId,
      linkedParticipantRaceId: command.linkedParticipantRaceId,
      name: command.name,
      plannedDate: command.plannedDate,
      plannedStartAt: startAt,
      timezone,
      plannedDurationSeconds: durationSeconds,
      manualConditions: command.conditions,
      distanceKm: track.distanceKm,
      elevationGainM: track.elevationGainM,
      elevationLossM: track.elevationLossM,
      geometryEwkt: track.ewkt,
      points: plannedPoints(track.points, track.distanceKm, [], durationSeconds, startAt),
      // Le quota ne s'écrit que s'il y a une limite : Pass Saison et bêta n'en ont
      // pas (§29).
      quota:
        decision.limits === undefined || decision.sourceEntitlementId === null
          ? null
          : { entitlementId: decision.sourceEntitlementId, max: decision.limits.max },
    });

    return { outingId };
  } catch (error) {
    throw translate(error, useCase);
  }
}

/** Nom, jour, heure, durée, conditions : les heures de passage suivent. */
export async function updateOuting(context: OutingContext, input: unknown): Promise<void> {
  const useCase = 'updateOuting';
  const command = parseCommand(updateOutingCommandSchema, input, useCase);

  if (command.startTime !== null && command.plannedDate === null) throw scheduleError(useCase);

  const outing = await loadOwnOuting(context, command.outingId, useCase);
  await authorizeEdit(context, outing);

  const [points, track] = await Promise.all([
    context.repositories.outings.listPoints(outing.id),
    loadTrack(context, outing, useCase),
  ]);

  const startAt = startInstant(command.plannedDate, command.startTime, outing.timezone);
  const durationSeconds = command.plannedDurationMinutes * 60;

  await save(context, useCase, outing, track, points, {
    name: command.name,
    plannedDate: command.plannedDate,
    plannedStartAt: startAt,
    timezone: outing.timezone,
    plannedDurationSeconds: durationSeconds,
    manualConditions: command.conditions,
  });
}

/** Ajoute un point d'eau, un ravito ou un autre repère, à un kilomètre de la trace. */
export async function addOutingPoint(context: OutingContext, input: unknown): Promise<void> {
  const useCase = 'addOutingPoint';
  const command = parseCommand(addOutingPointCommandSchema, input, useCase);
  const outing = await loadOwnOuting(context, command.outingId, useCase);
  await authorizeEdit(context, outing);

  const totalKm = outing.distanceKm ?? 0;
  const distanceKm = Math.round(command.distanceKm * 10) / 10;

  if (distanceKm >= totalKm) {
    throw validationError(useCase, 'point au-delà de l’arrivée', {
      distanceKm: `La sortie fait ${totalKm.toLocaleString('fr-FR')} km : place le point avant l’arrivée.`,
    });
  }

  const [points, track] = await Promise.all([
    context.repositories.outings.listPoints(outing.id),
    loadTrack(context, outing, useCase),
  ]);

  const tooClose = points.some(
    (point) => Math.abs(point.distanceKm - distanceKm) < OUTING_POINT_MIN_SPACING_KM - 1e-9,
  );
  if (tooClose) {
    throw validationError(useCase, 'point superposé', {
      distanceKm: 'Un autre point est déjà à cet endroit : décale-le d’au moins 100 m.',
    });
  }

  await save(
    context,
    useCase,
    outing,
    track,
    [...points, { id: undefined, name: command.name, pointType: command.pointType, distanceKm }],
    fieldsOf(outing),
  );
}

export async function removeOutingPoint(context: OutingContext, input: unknown): Promise<void> {
  const useCase = 'removeOutingPoint';
  const command = parseCommand(removeOutingPointCommandSchema, input, useCase);
  const outing = await loadOwnOuting(context, command.outingId, useCase);
  await authorizeEdit(context, outing);

  const [points, track] = await Promise.all([
    context.repositories.outings.listPoints(outing.id),
    loadTrack(context, outing, useCase),
  ]);

  const target = points.find((point) => point.id === command.pointId);
  if (target === undefined) throw notFoundError(useCase, 'point');
  if (target.pointType === 'start' || target.pointType === 'finish') {
    throw validationError(useCase, 'départ et arrivée viennent de la trace');
  }

  await save(
    context,
    useCase,
    outing,
    track,
    points.filter((point) => point.id !== command.pointId),
    fieldsOf(outing),
  );
}

/** Supprime une sortie. Sa place du quota reste consommée (§32). */
export async function deleteOuting(context: OutingContext, input: unknown): Promise<void> {
  const useCase = 'deleteOuting';
  const command = parseCommand(outingQuerySchema, input, useCase);
  const outing = await loadOwnOuting(context, command.outingId, useCase);

  try {
    await context.repositories.outings.remove(outing.id);
  } catch (error) {
    throw translate(error, useCase);
  }
}

function fieldsOf(outing: OutingRecord) {
  return {
    name: outing.name,
    plannedDate: outing.plannedDate,
    plannedStartAt: outing.plannedStartAt,
    timezone: outing.timezone,
    plannedDurationSeconds: outing.plannedDurationSeconds,
    manualConditions: outing.manualConditions,
  };
}

async function save(
  context: OutingContext,
  useCase: string,
  outing: OutingRecord,
  track: readonly OutingTrackPoint[],
  points: readonly {
    readonly id: string | undefined;
    readonly name: string;
    readonly pointType: OutingPointType;
    readonly distanceKm: number;
  }[],
  fields: ReturnType<typeof fieldsOf>,
): Promise<void> {
  const start = points.find((point) => point.pointType === 'start');
  const finish = points.find((point) => point.pointType === 'finish');
  const userPoints = points
    .filter((point) => point.pointType !== 'start' && point.pointType !== 'finish')
    .map((point) => ({
      ...(point.id === undefined ? {} : { id: point.id }),
      name: point.name,
      pointType: point.pointType,
      distanceKm: point.distanceKm,
    }));

  const planned = plannedPoints(
    track,
    outing.distanceKm ?? 0,
    userPoints,
    fields.plannedDurationSeconds ?? 0,
    fields.plannedStartAt,
    {
      ...(start?.id === undefined ? {} : { start: start.id }),
      ...(finish?.id === undefined ? {} : { finish: finish.id }),
    },
  );

  try {
    await context.repositories.outings.update(outing.id, fields, planned);
  } catch (error) {
    throw translate(error, useCase);
  }
}
