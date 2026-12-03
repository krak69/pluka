import type {
  NewOutingInput,
  OutingFields,
  OutingPointInput,
  OutingPointRecord,
  OutingRecord,
  OutingRepository,
  OutingTrackCoordinate,
} from '@pluka/db';

import type { EntitlementState } from './entitlement-repositories.js';

/**
 * Sorties de test — une trace GPX générée et un stockage en mémoire qui se
 * comporte comme `create_outing` / `update_outing` (0120) sous la RLS du
 * propriétaire. Partagés par les tests des sorties et de leur Nutrition.
 */

/** L'horloge des sorties de test : leur création et leur usage de quota. */
export const OUTING_TEST_NOW = new Date('2026-05-01T08:00:00.000Z');
const NOW = OUTING_TEST_NOW;

/**
 * Une trace de 10 km plein nord : 5 km de montée de 500 m, puis 5 km de
 * descente. Un point tous les 50 m. 0,0899° de latitude ≈ 10 km.
 */
export function gpx(options: { withElevation?: boolean; points?: number } = {}): string {
  const count = options.points ?? 201;
  const trkpts = Array.from({ length: count }, (_, index) => {
    const ratio = index / (count - 1);
    const latitude = (45 + ratio * 0.0899).toFixed(6);
    const elevation = ratio <= 0.5 ? 1000 + ratio * 1000 : 2000 - ratio * 1000;
    const ele = options.withElevation === false ? '' : `<ele>${elevation.toFixed(1)}</ele>`;
    return `<trkpt lat="${latitude}" lon="6.000000">${ele}</trkpt>`;
  }).join('');

  return `<?xml version="1.0"?><gpx version="1.1" creator="test"><trk><name>Reco du col</name><trkseg>${trkpts}</trkseg></trk></gpx>`;
}

interface StoredOuting {
  record: OutingRecord;
  userId: string;
  points: OutingPointRecord[];
  coordinates: OutingTrackCoordinate[];
}

export function fakeOutings(state: EntitlementState, sessionUserId: string) {
  const outings = new Map<string, StoredOuting>();
  const created: NewOutingInput[] = [];
  let pointSequence = 0;

  const writePoints = (points: readonly OutingPointInput[]): OutingPointRecord[] =>
    points.map((point, index) => {
      pointSequence += 1;
      return {
        id: point.id ?? `ffffffff-0000-4000-8000-${String(pointSequence).padStart(12, '0')}`,
        name: point.name,
        pointType: point.pointType,
        distanceKm: point.distanceKm,
        latitude: point.latitude,
        longitude: point.longitude,
        altitudeM: point.altitudeM,
        plannedElapsedSeconds: point.plannedElapsedSeconds,
        plannedArrivalAt: point.plannedArrivalAt,
        sortOrder: index,
      };
    });

  // Ce que la RLS du propriétaire laisse voir.
  const visible = (id: string) => {
    const stored = outings.get(id);
    return stored !== undefined && stored.userId === sessionUserId ? stored : undefined;
  };

  const repository: OutingRepository = {
    listByUser: async (userId) =>
      [...outings.values()]
        .filter((stored) => stored.userId === userId && userId === sessionUserId)
        .map((stored) => stored.record),
    findById: async (id) => visible(id)?.record ?? null,
    listPoints: async (id) => visible(id)?.points ?? [],
    readTrack: async (id) => visible(id)?.coordinates ?? null,
    create: async (input) => {
      created.push(input);
      if (outings.has(input.id)) return input.id;

      // 0120 : le quota se revérifie sous verrou, et l'usage s'inscrit avec la sortie.
      if (input.quota !== null) {
        const used = state.usage.filter(
          (entry) =>
            entry.userId === sessionUserId &&
            entry.capability === 'outing.create_linked' &&
            entry.participantRaceId === input.linkedParticipantRaceId,
        ).length;
        if (used >= input.quota.max) {
          const { DbError } = await import('@pluka/db');
          throw new DbError({
            code: 'invalid_state',
            operation: 'outings.create',
            message: 'QUOTA_EXCEEDED',
          });
        }
        state.usage.push({
          userId: sessionUserId,
          entitlementId: input.quota.entitlementId,
          capability: 'outing.create_linked',
          participantRaceId: input.linkedParticipantRaceId as string,
          outingId: input.id,
          usageKey: `linked-outing:${input.id}`,
          occurredAt: NOW.toISOString(),
        });
      }

      const coordinates: OutingTrackCoordinate[] = [
        ...input.geometryEwkt.matchAll(/(-?[\d.]+) (-?[\d.]+) (-?[\d.]+)/gu),
      ].map((match) => [Number(match[1]), Number(match[2]), Number(match[3])] as const);

      outings.set(input.id, {
        userId: sessionUserId,
        coordinates,
        points: writePoints(input.points),
        record: {
          id: input.id,
          name: input.name,
          status: 'planned',
          linkedParticipantRaceId: input.linkedParticipantRaceId,
          plannedDate: input.plannedDate,
          plannedStartAt: input.plannedStartAt,
          timezone: input.timezone,
          plannedDurationSeconds: input.plannedDurationSeconds,
          distanceKm: input.distanceKm,
          elevationGainM: input.elevationGainM,
          elevationLossM: input.elevationLossM,
          manualConditions: input.manualConditions,
          createdAt: NOW.toISOString(),
        },
      });
      return input.id;
    },
    update: async (id, fields: OutingFields, points) => {
      const stored = visible(id);
      if (stored === undefined) {
        const { DbError } = await import('@pluka/db');
        throw new DbError({ code: 'permission_denied', operation: 'outings.update', message: 'x' });
      }
      stored.record = { ...stored.record, ...fields };
      stored.points = writePoints(points);
    },
    remove: async (id) => {
      if (visible(id) !== undefined) outings.delete(id);
    },
  };

  return { repository, outings, created };
}
