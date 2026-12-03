import type {
  NewOutingInput,
  OutingFields,
  OutingPointInput,
  OutingPointRecord,
  OutingRecord,
  OutingRepository,
  OutingTrackCoordinate,
} from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  addOutingPoint,
  createOuting,
  deleteOuting,
  EntitlementError,
  getMyOuting,
  getMyOutingPaceNotes,
  listMyOutings,
  outingElapsedSeconds,
  outingPaceNotes,
  OutingTrackError,
  prepareOutingTrack,
  previewOutingGpx,
  removeOutingPoint,
  trackFromCoordinates,
  updateOuting,
  type OutingContext,
} from '../src/index.js';
import {
  createFakeEntitlementRepositories,
  entitlementBaseState,
  grantBeta,
  grantEntitlement,
  type EntitlementState,
} from './fixtures/entitlement-repositories.js';
import {
  createFakeParticipationRepositories,
  participationBaseState,
  RUNNER_A,
  RUNNER_B,
  seedParticipation,
} from './fixtures/participation-repositories.js';

/**
 * Mes sorties — 00_PRODUCT_SPEC §19 ; 04_ENTITLEMENTS §27 à §34 ;
 * ACCEPTANCE AC-OUT-01 à AC-OUT-06 ; migration 0120.
 */

const NOW = new Date('2026-05-01T08:00:00.000Z');

/**
 * Une trace de 10 km plein nord : 5 km de montée de 500 m, puis 5 km de
 * descente. Un point tous les 50 m. 0,0899° de latitude ≈ 10 km.
 */
function gpx(options: { withElevation?: boolean; points?: number } = {}): string {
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

// ============================================================
// Trace et heures de passage
// ============================================================

describe('la trace d’une sortie', () => {
  it('se lit depuis un GPX : distance, dénivelé, nom, géométrie 3D', () => {
    const track = prepareOutingTrack(gpx());

    expect(track.trackName).toBe('Reco du col');
    expect(track.distanceKm).toBeGreaterThan(9.9);
    expect(track.distanceKm).toBeLessThan(10.1);
    // Le lissage d'altitude rogne un peu le sommet : environ 500 m de chaque côté.
    expect(track.elevationGainM).toBeGreaterThan(400);
    expect(track.elevationGainM).toBeLessThanOrEqual(500);
    expect(track.elevationLossM).toBeGreaterThan(400);
    expect(track.ewkt.startsWith('SRID=4326;LINESTRING Z (')).toBe(true);
  });

  it('refuse un fichier illisible, une trace sans altitude, une trace trop courte', () => {
    const problem = (source: string) => {
      try {
        prepareOutingTrack(source);
        return null;
      } catch (error) {
        return error instanceof OutingTrackError ? error.problem : 'autre';
      }
    };

    expect(problem('pas un gpx')).toBe('unreadable');
    expect(problem(gpx({ withElevation: false }))).toBe('no_elevation');
    expect(
      problem(
        '<gpx><trk><trkseg><trkpt lat="45" lon="6"><ele>1</ele></trkpt><trkpt lat="45.0001" lon="6"><ele>1</ele></trkpt></trkseg></trk></gpx>',
      ),
    ).toBe('too_short');
  });

  it('allège un enregistrement trop dense', () => {
    const dense = prepareOutingTrack(gpx({ points: 4001 }));
    // Un point tous les 2,5 m dans le fichier ; la trace en garde un tous les 5 m.
    expect(dense.points.length).toBeLessThan(2100);
    expect(dense.points[dense.points.length - 1]?.distanceMeters).toBeCloseTo(
      dense.distanceKm * 1000,
      -1,
    );
  });

  it('relue en base, retrouve les kilomètres affichés à l’import', () => {
    const coordinates: OutingTrackCoordinate[] = [
      [6, 45, 1000],
      [6, 45.05, 1500],
      [6, 45.0899, 1000],
    ];
    const track = trackFromCoordinates(coordinates, 10.4);
    expect(track[track.length - 1]?.distanceMeters).toBeCloseTo(10_400, 6);
  });

  it('répartit la durée choisie selon le relief, du départ à l’arrivée', () => {
    const track = prepareOutingTrack(gpx()).points;
    const total = track[track.length - 1]?.distanceMeters ?? 0;
    const elapsed = outingElapsedSeconds(
      track,
      [
        { key: 'start', distanceMeters: 0 },
        { key: 'top', distanceMeters: total / 2 },
        { key: 'finish', distanceMeters: total },
      ],
      7200,
    );

    expect(elapsed).not.toBeNull();
    expect(elapsed?.get('start')).toBe(0);
    expect(elapsed?.get('finish')).toBe(7200);
    // À distance égale, la montée prend plus que la descente.
    expect(elapsed?.get('top')).toBeGreaterThan(3600);
  });

  it('PaceNotes : une allure par kilomètre, juste à la seconde sur les points', () => {
    const track = prepareOutingTrack(gpx()).points;
    const total = track[track.length - 1]?.distanceMeters ?? 0;
    const stops = [
      { key: 'start', distanceMeters: 0 },
      { key: 'km5', distanceMeters: 5000 },
      { key: 'finish', distanceMeters: total },
    ];
    const elapsed = outingElapsedSeconds(track, stops, 7200);
    const notes = outingPaceNotes(track, stops, 7200);

    expect(notes).not.toBeNull();
    expect(notes?.length).toBe(Math.ceil(total / 1000));
    // La fin du km 5 est le point posé au km 5 : la même seconde.
    expect(notes?.[4]?.elapsedAtEndSeconds).toBe(elapsed?.get('km5'));
    expect(notes?.at(-1)?.elapsedAtEndSeconds).toBe(7200);
    expect(notes?.reduce((sum, note) => sum + note.movingSeconds, 0)).toBe(7200);
    // 5 km de montée puis 5 de descente : la montée est plus lente et porte le D+.
    expect(notes?.[1]?.paceSecondsPerKm).toBeGreaterThan(notes?.[7]?.paceSecondsPerKm ?? 0);
    expect(notes?.[1]?.elevationGainMeters).toBeGreaterThan(50);
    expect(notes?.[7]?.elevationGainMeters).toBe(0);
    expect(notes?.[7]?.elevationLossMeters).toBeGreaterThan(50);
  });

  it('ne fabrique pas d’heures quand le moteur ne peut pas répartir', () => {
    const track = prepareOutingTrack(gpx()).points;
    expect(
      outingElapsedSeconds(
        track,
        [
          { key: 'a', distanceMeters: 0 },
          { key: 'b', distanceMeters: 0 },
        ],
        3600,
      ),
    ).toBeNull();
  });
});

// ============================================================
// Use cases
// ============================================================

interface StoredOuting {
  record: OutingRecord;
  userId: string;
  points: OutingPointRecord[];
  coordinates: OutingTrackCoordinate[];
}

function fakeOutings(state: EntitlementState, sessionUserId: string) {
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

function setup(userId = RUNNER_A) {
  const participation = participationBaseState();
  const race = seedParticipation(participation, { userId: RUNNER_A, status: 'active' });
  const state = entitlementBaseState(participation);
  const outings = fakeOutings(state, userId);

  const context: OutingContext = {
    repositories: {
      ...createFakeParticipationRepositories(participation, userId),
      ...createFakeEntitlementRepositories(state),
      outings: outings.repository,
    },
    actor: { userId },
    now: () => NOW,
  };

  return { context, state, race, outings };
}

let idSequence = 0;
function newId(): string {
  idSequence += 1;
  return `abababab-0000-4000-8000-${String(idSequence).padStart(12, '0')}`;
}

function command(overrides: Record<string, unknown> = {}) {
  return {
    outingId: newId(),
    gpx: gpx(),
    name: 'Reco du col',
    plannedDurationMinutes: 120,
    plannedDate: null,
    startTime: null,
    linkedParticipantRaceId: null,
    ...overrides,
  };
}

async function entitlementCode(promise: Promise<unknown>): Promise<string | null> {
  try {
    await promise;
    return null;
  } catch (error) {
    return error instanceof EntitlementError ? error.code : `autre:${String(error)}`;
  }
}

describe('Mes sorties — droits', () => {
  it('Free : lit ses sorties, n’en crée aucune (§30)', async () => {
    const { context, race } = setup();

    const mine = await listMyOutings(context);
    expect(mine.outings).toEqual([]);
    expect(mine.access).toEqual({ canCreatePersonal: false, linkOptions: [], canCreate: false });

    expect(await entitlementCode(createOuting(context, command()))).toBe('ENTITLEMENT_REQUIRED');
    expect(
      await entitlementCode(createOuting(context, command({ linkedParticipantRaceId: race.id }))),
    ).toBe('ENTITLEMENT_REQUIRED');
  });

  it('Race Pass : deux sorties liées, la troisième refusée, la suppression ne rend rien (AC-OUT-04, AC-OUT-05)', async () => {
    const { context, state, race } = setup();
    const pass = grantEntitlement(state, {
      kind: 'race_pass',
      userId: RUNNER_A,
      participantRaceId: race.id,
    });

    const before = await listMyOutings(context);
    expect(before.access.canCreatePersonal).toBe(false);
    expect(before.access.linkOptions).toEqual([
      expect.objectContaining({
        participantRaceId: race.id,
        quota: { max: 2, used: 0, remaining: 2 },
        allowed: true,
      }),
    ]);

    const first = await createOuting(context, command({ linkedParticipantRaceId: race.id }));
    await createOuting(context, command({ linkedParticipantRaceId: race.id }));
    expect(state.usage.map((entry) => entry.entitlementId)).toEqual([pass.id, pass.id]);

    await deleteOuting(context, { outingId: first.outingId });
    expect(state.usage).toHaveLength(2);

    expect(
      await entitlementCode(createOuting(context, command({ linkedParticipantRaceId: race.id }))),
    ).toBe('QUOTA_EXCEEDED');

    const after = await listMyOutings(context);
    expect(after.access.linkOptions[0]).toMatchObject({
      quota: { max: 2, used: 2, remaining: 0 },
      allowed: false,
    });
    expect(after.access.canCreate).toBe(false);

    // Une sortie sans course reste PLUKA+ (§12).
    expect(await entitlementCode(createOuting(context, command()))).toBe('ENTITLEMENT_REQUIRED');
  });

  it('un double envoi du même formulaire ne consomme qu’une place (AGENTS §32)', async () => {
    const { context, state, race } = setup();
    grantEntitlement(state, { kind: 'race_pass', userId: RUNNER_A, participantRaceId: race.id });

    const same = command({ linkedParticipantRaceId: race.id });
    await createOuting(context, same);
    await createOuting(context, same);

    expect(state.usage).toHaveLength(1);
  });

  it('PLUKA+ : des sorties liées ou non, sans quota (AC-OUT-06)', async () => {
    const { context, state, race, outings } = setup();
    grantEntitlement(state, { kind: 'plus', userId: RUNNER_A });

    const mine = await listMyOutings(context);
    expect(mine.access.canCreatePersonal).toBe(true);
    expect(mine.access.linkOptions[0]).toMatchObject({ quota: null, allowed: true });

    await createOuting(context, command());
    await createOuting(context, command({ linkedParticipantRaceId: race.id }));
    await createOuting(context, command({ linkedParticipantRaceId: race.id }));
    await createOuting(context, command({ linkedParticipantRaceId: race.id }));

    expect(outings.created.map((input) => input.quota)).toEqual([null, null, null, null]);
    expect(state.usage).toEqual([]);
  });

  it('la bêta globale vaut PLUKA+ : pas de quota', async () => {
    const { context, state } = setup();
    grantBeta(state, { userId: RUNNER_A });

    await createOuting(context, command());
    expect(state.usage).toEqual([]);
  });

  it('on ne lie pas une sortie à la participation d’un autre', async () => {
    const { context, state, race } = setup(RUNNER_B);
    grantEntitlement(state, { kind: 'plus', userId: RUNNER_B });

    await expect(
      createOuting(context, command({ linkedParticipantRaceId: race.id })),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('un Race Pass expiré garde la sortie lisible, plus modifiable (§57)', async () => {
    const { context, state, race } = setup();
    const pass = grantEntitlement(state, {
      kind: 'race_pass',
      userId: RUNNER_A,
      participantRaceId: race.id,
    });
    const { outingId } = await createOuting(context, command({ linkedParticipantRaceId: race.id }));

    // Le droit arrive à son terme : la fixture est mutée comme le ferait l'expiration.
    Object.assign(pass, { status: 'expired', endsAt: '2026-04-01T00:00:00.000Z' });

    const detail = await getMyOuting(context, { outingId });
    expect(detail.outing.name).toBe('Reco du col');
    expect(detail.canEdit).toBe(false);

    expect(
      await entitlementCode(
        addOutingPoint(context, { outingId, name: 'Fontaine', pointType: 'water', distanceKm: 4 }),
      ),
    ).toBe('ENTITLEMENT_EXPIRED');
  });
});

describe('Mes sorties — contenu', () => {
  async function plusOuting(overrides: Record<string, unknown> = {}) {
    const setupResult = setup();
    grantEntitlement(setupResult.state, { kind: 'plus', userId: RUNNER_A });
    const { outingId } = await createOuting(setupResult.context, command(overrides));
    return { ...setupResult, outingId };
  }

  it('naît avec un départ et une arrivée, et leurs heures quand le départ est fixé', async () => {
    const { context, outingId } = await plusOuting({
      plannedDate: '2026-09-05',
      startTime: '07:30',
      conditions: { hot: true, cold: false, night: false },
    });

    const detail = await getMyOuting(context, { outingId });
    expect(detail.outing.plannedStartAt).toBe('2026-09-05T05:30:00.000Z');
    expect(detail.outing.manualConditions).toEqual({ hot: true, cold: false, night: false });
    expect(detail.points.map((point) => [point.pointType, point.plannedElapsedSeconds])).toEqual([
      ['start', 0],
      ['finish', 7200],
    ]);
    expect(detail.points[1]?.plannedArrivalAt).toBe('2026-09-05T07:30:00.000Z');
    expect(detail.profile.length).toBeGreaterThan(100);
    expect(detail.canEdit).toBe(true);
  });

  it('sans heure de départ : des durées, pas d’heures', async () => {
    const { context, outingId } = await plusOuting({ plannedDate: '2026-09-05' });
    const detail = await getMyOuting(context, { outingId });

    expect(detail.points[1]?.plannedElapsedSeconds).toBe(7200);
    expect(detail.points[1]?.plannedArrivalAt).toBeNull();
  });

  it('une heure sans jour est refusée', async () => {
    const { context, state } = setup();
    grantEntitlement(state, { kind: 'plus', userId: RUNNER_A });

    await expect(createOuting(context, command({ startTime: '07:30' }))).rejects.toMatchObject({
      code: 'validation',
      details: { plannedDate: expect.any(String) },
    });
  });

  it('un GPX sans altitude est refusé avec une explication', async () => {
    const { context, state } = setup();
    grantEntitlement(state, { kind: 'plus', userId: RUNNER_A });

    await expect(
      createOuting(context, command({ gpx: gpx({ withElevation: false }) })),
    ).rejects.toMatchObject({
      code: 'validation',
      details: { gpx: expect.stringContaining('altitudes') },
    });
  });

  it('les points se rangent dans l’ordre du parcours, avec leur heure', async () => {
    const { context, outingId } = await plusOuting();

    await addOutingPoint(context, {
      outingId,
      name: 'Fontaine',
      pointType: 'water',
      distanceKm: 7,
    });
    await addOutingPoint(context, { outingId, name: 'Sommet', pointType: 'other', distanceKm: 5 });

    const detail = await getMyOuting(context, { outingId });
    expect(detail.points.map((point) => point.name)).toEqual([
      'Départ',
      'Sommet',
      'Fontaine',
      'Arrivée',
    ]);

    const seconds = detail.points.map((point) => point.plannedElapsedSeconds ?? -1);
    expect(seconds).toEqual([...seconds].sort((left, right) => left - right));
    expect(seconds[3]).toBe(7200);
    // Le sommet est à mi-distance, après la montée : plus de la moitié du temps.
    expect(seconds[1]).toBeGreaterThan(3600);
  });

  it('refuse un point au-delà de l’arrivée ou collé à un autre', async () => {
    const { context, outingId } = await plusOuting();

    await expect(
      addOutingPoint(context, { outingId, name: 'Trop loin', pointType: 'aid', distanceKm: 12 }),
    ).rejects.toMatchObject({ code: 'validation', details: { distanceKm: expect.any(String) } });

    await addOutingPoint(context, {
      outingId,
      name: 'Fontaine',
      pointType: 'water',
      distanceKm: 4,
    });
    await expect(
      addOutingPoint(context, { outingId, name: 'Doublon', pointType: 'aid', distanceKm: 4.04 }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('retire un point du coureur, jamais le départ ni l’arrivée', async () => {
    const { context, outingId } = await plusOuting();
    await addOutingPoint(context, {
      outingId,
      name: 'Fontaine',
      pointType: 'water',
      distanceKm: 4,
    });

    const before = await getMyOuting(context, { outingId });
    const fontaine = before.points.find((point) => point.name === 'Fontaine');
    const start = before.points.find((point) => point.pointType === 'start');

    await expect(
      removeOutingPoint(context, { outingId, pointId: start?.id }),
    ).rejects.toMatchObject({ code: 'validation' });

    await removeOutingPoint(context, { outingId, pointId: fontaine?.id });
    const after = await getMyOuting(context, { outingId });
    expect(after.points.map((point) => point.name)).toEqual(['Départ', 'Arrivée']);
    // Le départ garde son identifiant : il est mis à jour, pas recréé.
    expect(after.points[0]?.id).toBe(start?.id);
  });

  it('modifier la durée recalcule les heures', async () => {
    const { context, outingId } = await plusOuting();

    await updateOuting(context, {
      outingId,
      name: 'Reco du col, version lente',
      plannedDurationMinutes: 180,
      plannedDate: '2026-09-06',
      startTime: '06:00',
      conditions: { hot: false, cold: true, night: true },
    });

    const detail = await getMyOuting(context, { outingId });
    expect(detail.outing.name).toBe('Reco du col, version lente');
    expect(detail.points[1]?.plannedElapsedSeconds).toBe(10_800);
    expect(detail.points[1]?.plannedArrivalAt).toBe('2026-09-06T07:00:00.000Z');
  });

  it('la sortie d’un autre est introuvable (03 §120)', async () => {
    const { outingId, outings, state } = await plusOuting();
    const other = setup(RUNNER_B);
    grantEntitlement(other.state, { kind: 'plus', userId: RUNNER_B });
    // Même stockage, autre session.
    const context: OutingContext = {
      ...other.context,
      repositories: { ...other.context.repositories, outings: fakeOutingsView(outings, state) },
    };

    await expect(getMyOuting(context, { outingId })).rejects.toMatchObject({ code: 'not_found' });
    await expect(deleteOuting(context, { outingId })).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('PaceNotes d’une sortie : les mêmes secondes que ses heures de passage', async () => {
    const { context, outingId } = await plusOuting();
    await addOutingPoint(context, {
      outingId,
      name: 'Fontaine',
      pointType: 'water',
      distanceKm: 7,
    });

    const [detail, notes] = await Promise.all([
      getMyOuting(context, { outingId }),
      getMyOutingPaceNotes(context, { outingId }),
    ]);
    const fountain = detail.points.find((point) => point.name === 'Fontaine');

    expect(notes).not.toBeNull();
    expect(notes?.[6]?.elapsedAtEndSeconds).toBe(fountain?.plannedElapsedSeconds);
    expect(notes?.at(-1)?.elapsedAtEndSeconds).toBe(7200);
    expect(notes?.at(-1)?.endMeters).toBeCloseTo((detail.outing.distanceKm ?? 0) * 1000, 3);
  });

  it('PaceNotes d’un autre coureur : introuvables', async () => {
    const { outingId, outings, state } = await plusOuting();
    const other = setup(RUNNER_B);
    const context: OutingContext = {
      ...other.context,
      repositories: { ...other.context.repositories, outings: fakeOutingsView(outings, state) },
    };

    await expect(getMyOutingPaceNotes(context, { outingId })).rejects.toMatchObject({
      code: 'not_found',
    });
  });

  it('l’aperçu d’un GPX ne crée rien', () => {
    const preview = previewOutingGpx({ gpx: gpx() });
    expect(preview.trackName).toBe('Reco du col');
    expect(preview.profile).toHaveLength(80);
  });
});

/** Le stockage de Runner A vu par la session de Runner B. */
function fakeOutingsView(
  outings: ReturnType<typeof fakeOutings>,
  _state: EntitlementState,
): OutingRepository {
  const hidden = async () => null;
  return {
    ...outings.repository,
    findById: hidden,
    readTrack: hidden,
    listPoints: async () => [],
    listByUser: async () => [],
  };
}
