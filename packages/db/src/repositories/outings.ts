import { defineRepository, type RepositoryContext } from '../repository.js';
import { selectColumns } from '../columns.js';
import { mapPostgrestError } from '../errors.js';
import { unwrap, unwrapMaybe } from '../results.js';
import type { Enum, Json } from '../types.js';

/*
 * Mes sorties — migration 0120 ; 03_PRIVACY_RLS §39, §87.
 *
 * Lecture sous la RLS du propriétaire : l'organisation ne voit jamais une
 * sortie, même liée à sa course. Écriture par `create_outing` et
 * `update_outing`, qui tiennent la propriété, le ledger du quota et
 * l'idempotence ; la suppression reste directe. Le droit (Race Pass, accès
 * offert, Pass Saison) se décide dans le domaine.
 */

export type OutingStatus = Enum<'outing_status'>;
export type OutingPointType = Enum<'outing_point_type'>;

export interface OutingManualConditions {
  readonly hot: boolean;
  readonly cold: boolean;
  readonly night: boolean;
}

export interface OutingRecord {
  readonly id: string;
  readonly name: string;
  readonly status: OutingStatus;
  readonly linkedParticipantRaceId: string | null;
  /** Jour civil, `YYYY-MM-DD`, dans `timezone`. */
  readonly plannedDate: string | null;
  readonly plannedStartAt: string | null;
  readonly timezone: string;
  readonly plannedDurationSeconds: number | null;
  readonly distanceKm: number | null;
  readonly elevationGainM: number | null;
  readonly elevationLossM: number | null;
  readonly manualConditions: OutingManualConditions;
  readonly createdAt: string;
}

export interface OutingPointRecord {
  readonly id: string;
  readonly name: string;
  readonly pointType: OutingPointType;
  readonly distanceKm: number;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly altitudeM: number | null;
  readonly plannedElapsedSeconds: number | null;
  readonly plannedArrivalAt: string | null;
  readonly sortOrder: number;
}

export interface OutingPointInput {
  /** Absent pour un point nouveau ; présent, le point est mis à jour. */
  readonly id?: string;
  readonly name: string;
  readonly pointType: OutingPointType;
  readonly distanceKm: number;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly altitudeM: number | null;
  readonly plannedElapsedSeconds: number | null;
  readonly plannedArrivalAt: string | null;
}

export interface OutingFields {
  readonly name: string;
  readonly plannedDate: string | null;
  readonly plannedStartAt: string | null;
  readonly timezone: string;
  readonly plannedDurationSeconds: number | null;
  readonly manualConditions: OutingManualConditions;
}

export interface NewOutingInput extends OutingFields {
  readonly plannedDurationSeconds: number;
  /** Porté par le formulaire : un double envoi retrouve la même sortie. */
  readonly id: string;
  readonly linkedParticipantRaceId: string | null;
  readonly distanceKm: number;
  readonly elevationGainM: number;
  readonly elevationLossM: number;
  /** `SRID=4326;LINESTRING Z (...)`, produit par `@pluka/gpx`. */
  readonly geometryEwkt: string;
  readonly points: readonly OutingPointInput[];
  /** Le droit compté qui autorise la création ; null quand rien ne se compte. */
  readonly quota: { readonly entitlementId: string; readonly max: number } | null;
}

/** Une coordonnée de trace : longitude, latitude, altitude. */
export type OutingTrackCoordinate = readonly [number, number, number];

export interface OutingRepository {
  listByUser(userId: string): Promise<readonly OutingRecord[]>;
  findById(outingId: string): Promise<OutingRecord | null>;
  listPoints(outingId: string): Promise<readonly OutingPointRecord[]>;
  /** La trace, ou null si la sortie est introuvable ou sans trace. */
  readTrack(outingId: string): Promise<readonly OutingTrackCoordinate[] | null>;
  create(input: NewOutingInput): Promise<string>;
  update(
    outingId: string,
    fields: OutingFields,
    points: readonly OutingPointInput[],
  ): Promise<void>;
  remove(outingId: string): Promise<void>;
}

const OUTING_COLUMNS = [
  'id',
  'name',
  'status',
  'linked_participant_race_id',
  'planned_date',
  'planned_start_datetime',
  'timezone',
  'planned_duration_seconds',
  'distance_km',
  'elevation_gain_m',
  'elevation_loss_m',
  'manual_conditions',
  'created_at',
] as const;

const POINT_COLUMNS = [
  'id',
  'name',
  'point_type',
  'distance_km',
  'latitude',
  'longitude',
  'altitude_m',
  'planned_elapsed_seconds',
  'planned_arrival_at',
  'sort_order',
] as const;

interface OutingRow {
  readonly id: string;
  readonly name: string;
  readonly status: OutingStatus;
  readonly linked_participant_race_id: string | null;
  readonly planned_date: string | null;
  readonly planned_start_datetime: string | null;
  readonly timezone: string;
  readonly planned_duration_seconds: number | null;
  readonly distance_km: number | null;
  readonly elevation_gain_m: number | null;
  readonly elevation_loss_m: number | null;
  readonly manual_conditions: Json;
  readonly created_at: string;
}

interface PointRow {
  readonly id: string;
  readonly name: string;
  readonly point_type: OutingPointType;
  readonly distance_km: number;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly altitude_m: number | null;
  readonly planned_elapsed_seconds: number | null;
  readonly planned_arrival_at: string | null;
  readonly sort_order: number;
}

function toConditions(value: Json): OutingManualConditions {
  const raw = (value ?? {}) as Record<string, unknown>;
  return { hot: raw.hot === true, cold: raw.cold === true, night: raw.night === true };
}

/** Seules les conditions posées s'écrivent : `{}` veut dire « normal ». */
function conditionsJson(conditions: OutingManualConditions): Json {
  return Object.fromEntries(
    (['hot', 'cold', 'night'] as const).filter((key) => conditions[key]).map((key) => [key, true]),
  );
}

function toOuting(row: OutingRow): OutingRecord {
  return {
    id: row.id,
    name: row.name,
    status: row.status,
    linkedParticipantRaceId: row.linked_participant_race_id,
    plannedDate: row.planned_date,
    plannedStartAt: row.planned_start_datetime,
    timezone: row.timezone,
    plannedDurationSeconds: row.planned_duration_seconds,
    distanceKm: row.distance_km === null ? null : Number(row.distance_km),
    elevationGainM: row.elevation_gain_m,
    elevationLossM: row.elevation_loss_m,
    manualConditions: toConditions(row.manual_conditions),
    createdAt: row.created_at,
  };
}

function toPoint(row: PointRow): OutingPointRecord {
  return {
    id: row.id,
    name: row.name,
    pointType: row.point_type,
    distanceKm: Number(row.distance_km),
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    altitudeM: row.altitude_m,
    plannedElapsedSeconds: row.planned_elapsed_seconds,
    plannedArrivalAt: row.planned_arrival_at,
    sortOrder: row.sort_order,
  };
}

function fieldsJson(fields: OutingFields): Record<string, Json> {
  return {
    name: fields.name,
    plannedDate: fields.plannedDate,
    plannedStartAt: fields.plannedStartAt,
    timezone: fields.timezone,
    plannedDurationSeconds: fields.plannedDurationSeconds,
    manualConditions: conditionsJson(fields.manualConditions),
  };
}

function pointsJson(points: readonly OutingPointInput[]): Json {
  return points.map((point) => ({
    ...(point.id === undefined ? {} : { id: point.id }),
    name: point.name,
    pointType: point.pointType,
    distanceKm: point.distanceKm,
    latitude: point.latitude,
    longitude: point.longitude,
    altitudeM: point.altitudeM,
    plannedElapsedSeconds: point.plannedElapsedSeconds,
    plannedArrivalAt: point.plannedArrivalAt,
  }));
}

function isCoordinate(value: unknown): value is OutingTrackCoordinate {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    value.every((part) => typeof part === 'number' && Number.isFinite(part))
  );
}

export const outingRepository = defineRepository<OutingRepository>((context) => ({
  async listByUser(userId) {
    const rows = unwrap(
      await context.client
        .from('outings')
        .select(selectColumns('outings', OUTING_COLUMNS))
        .eq('user_id', userId)
        .order('created_at', { ascending: false }),
      'outings.listByUser',
    );

    return (rows as readonly OutingRow[]).map(toOuting);
  },

  async findById(outingId) {
    const row = unwrapMaybe(
      await context.client
        .from('outings')
        .select(selectColumns('outings', OUTING_COLUMNS))
        .eq('id', outingId)
        .maybeSingle(),
      'outings.findById',
    );

    return row === null ? null : toOuting(row as OutingRow);
  },

  async listPoints(outingId) {
    const rows = unwrap(
      await context.client
        .from('outing_waypoints')
        .select(selectColumns('outing_waypoints', POINT_COLUMNS))
        .eq('outing_id', outingId)
        .order('sort_order', { ascending: true }),
      'outings.listPoints',
    );

    return (rows as readonly PointRow[]).map(toPoint);
  },

  async readTrack(outingId) {
    const result = await context.client.rpc('outing_track', { p_outing_id: outingId });
    if (result.error !== null) throw mapPostgrestError(result.error, 'outings.readTrack');

    const data: unknown = result.data;
    if (!Array.isArray(data)) return null;

    // Une trace écrite par `create_outing` est en 3D ; une altitude absente
    // se lit 0, comme `toEwktLineStringZ` l'a écrite.
    return data
      .filter(isCoordinate)
      .map((coordinate) => [coordinate[0], coordinate[1], coordinate[2] ?? 0] as const);
  },

  async create(input) {
    const id = unwrap(
      await context.client.rpc('create_outing', {
        p_outing: {
          id: input.id,
          linkedParticipantRaceId: input.linkedParticipantRaceId,
          distanceKm: input.distanceKm,
          elevationGainM: input.elevationGainM,
          elevationLossM: input.elevationLossM,
          ...fieldsJson(input),
        },
        p_geometry_ewkt: input.geometryEwkt,
        p_points: pointsJson(input.points),
        ...(input.quota === null
          ? {}
          : { p_quota: { entitlementId: input.quota.entitlementId, max: input.quota.max } }),
      }),
      'outings.create',
    );

    return id;
  },

  async update(outingId, fields, points) {
    const result = await context.client.rpc('update_outing', {
      p_outing_id: outingId,
      p_outing: fieldsJson(fields),
      p_points: pointsJson(points),
    });
    if (result.error !== null) throw mapPostgrestError(result.error, 'outings.update');
  },

  async remove(outingId) {
    const result = await context.client.from('outings').delete().eq('id', outingId);
    if (result.error !== null) throw mapPostgrestError(result.error, 'outings.remove');
  },
}));

export interface OutingRepositories {
  readonly outings: OutingRepository;
}

export function createOutingRepositories(context: RepositoryContext): OutingRepositories {
  return { outings: outingRepository(context) };
}
