import { DbError } from '@pluka/db';
import {
  RACE_INTELLIGENCE_BETA_1,
  RACE_INTELLIGENCE_BETA_2,
  RACE_INTELLIGENCE_BETA_3,
} from '@pluka/race-intelligence';
import { WEATHER_ENGINE_V1, type HourlySeries } from '@pluka/weather';
import { describe, expect, it } from 'vitest';

import {
  getOrganizerRaceIntelligence,
  participantStatusOf,
  raceIntelligenceInputOf,
  raceIntelligenceSegmentConditionsOf,
  raceIntelligenceWeatherConditionsOf,
  raceIntelligenceWeatherPlanOf,
  raceIntelligenceWeatherWindow,
  setRaceIntelligencePilot,
  type RaceIntelligenceContext,
} from '../src/index.js';

/**
 * Race Intelligence — RACE_INTELLIGENCE §14, §15, §189 ; 03_PRIVACY_RLS §74 ;
 * migration 0132 ; décisions du 2026-12-05.
 */

const RACE = '10000000-0000-4000-8000-000000000001';
const WAVE = '20000000-0000-4000-8000-000000000001';
const id = (n: number) => `30000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function snapshot(overrides: Record<string, unknown> = {}) {
  return {
    raceId: RACE,
    timezone: 'Europe/Paris',
    startDatetime: '2027-06-12T05:00:00+00:00',
    status: 'published',
    pilot: true,
    waves: [{ id: WAVE, sortOrder: 2, startDatetime: '2027-06-12T05:30:00+00:00' }],
    waypoints: [
      { id: id(900), sortOrder: 0, label: 'Départ', distanceKm: '0', type: 'start' },
      { id: id(901), sortOrder: 1, label: 'Ravito', distanceKm: '12.5', type: 'aid_station' },
    ],
    cutoffs: [],
    participants: [
      {
        participantRaceId: id(1),
        status: 'active',
        joined: true,
        startWaveId: WAVE,
        personalStartDatetime: null,
      },
      {
        participantRaceId: id(2),
        status: 'active',
        joined: false,
        startWaveId: null,
        personalStartDatetime: null,
      },
      {
        participantRaceId: id(3),
        status: 'active',
        joined: true,
        startWaveId: WAVE,
        personalStartDatetime: '2027-06-12T06:10:00+00:00',
      },
      {
        participantRaceId: id(4),
        status: 'dns',
        joined: true,
        startWaveId: null,
        personalStartDatetime: null,
      },
      {
        participantRaceId: id(5),
        status: 'archived',
        joined: false,
        startWaveId: null,
        personalStartDatetime: null,
      },
      {
        participantRaceId: id(6),
        status: 'dnf',
        joined: true,
        startWaveId: null,
        personalStartDatetime: null,
      },
    ],
    planAnchors: [],
    performanceSignals: [
      {
        signalId: id(700),
        participantRaceId: id(1),
        provider: 'itra',
        value: '612',
        category: null,
      },
    ],
    ...overrides,
  };
}

describe('snapshot d’entrée', () => {
  it('§14 — les statuts : DNS et archivée ne partent pas ; importée = invitée', () => {
    expect(participantStatusOf('active', true)).toBe('active');
    expect(participantStatusOf('active', false)).toBe('invited');
    expect(participantStatusOf('dnf', true)).toBe('other_eligible');
    expect(participantStatusOf('dns', true)).toBeNull();
    expect(participantStatusOf('archived', false)).toBeNull();
  });

  it('§15 — départ personnel, sinon vague, sinon course', () => {
    const resolution = raceIntelligenceInputOf(snapshot(), 'beta', RACE_INTELLIGENCE_BETA_1, null);
    expect(resolution.kind).toBe('ready');
    if (resolution.kind !== 'ready') return;
    const starts = Object.fromEntries(
      resolution.input.participants.map((participant) => [
        participant.participantRaceId,
        participant.effectiveStartDatetime,
      ]),
    );
    expect(starts).toEqual({
      [id(1)]: '2027-06-12T05:30:00+00:00',
      [id(2)]: '2027-06-12T05:00:00+00:00',
      [id(3)]: '2027-06-12T06:10:00+00:00',
      [id(6)]: '2027-06-12T05:00:00+00:00',
    });
    expect(resolution.input.performanceSignals[0]?.value).toBe(612);
    expect(resolution.input.race.waypoints[1]?.distanceKm).toBe(12.5);
  });

  it('une organisation retirée des pilotes, une course annulée : rien à calculer', () => {
    expect(
      raceIntelligenceInputOf(snapshot({ pilot: false }), 'beta', RACE_INTELLIGENCE_BETA_1, null),
    ).toEqual({ kind: 'skipped', reason: 'not_pilot' });
    expect(
      raceIntelligenceInputOf(
        snapshot({ status: 'cancelled' }),
        'beta',
        RACE_INTELLIGENCE_BETA_1,
        null,
      ),
    ).toEqual({ kind: 'skipped', reason: 'race_closed' });
    expect(
      raceIntelligenceInputOf({ raceId: 'x' }, 'beta', RACE_INTELLIGENCE_BETA_1, null),
    ).toEqual({
      kind: 'skipped',
      reason: 'invalid_snapshot',
    });
  });
});

describe('RI15 — Conditions de la course', () => {
  it('la fenêtre J-14, dans le fuseau de la course', () => {
    const start = '2027-06-12T05:00:00Z';
    expect(raceIntelligenceWeatherWindow(start, 'Europe/Paris', '2027-05-28T10:00:00Z')).toEqual({
      kind: 'not_yet',
      opensOn: '2027-05-29',
    });
    expect(raceIntelligenceWeatherWindow(start, 'Europe/Paris', '2027-05-29T10:00:00Z')).toEqual({
      kind: 'open',
    });
    expect(raceIntelligenceWeatherWindow(start, 'Europe/Paris', '2027-06-13T10:00:00Z')).toEqual({
      kind: 'past',
    });
  });

  // Un ravitaillement situé à Chamonix, un sommet situé, un point sans lieu.
  const situated = snapshot({
    waypoints: [
      {
        id: id(900),
        sortOrder: 0,
        label: 'Départ',
        distanceKm: '0',
        type: 'start',
        latitude: '45.9237',
        longitude: '6.8694',
        altitudeM: 1035,
      },
      {
        id: id(901),
        sortOrder: 1,
        label: 'Ravito',
        distanceKm: '12.5',
        type: 'aid_station',
        latitude: '45.9237',
        longitude: '6.8694',
        altitudeM: 1035,
      },
      {
        id: id(902),
        sortOrder: 2,
        label: 'Sommet',
        distanceKm: '20',
        type: 'summit',
        latitude: '45.95',
        longitude: '6.9',
        altitudeM: 2500,
      },
      {
        id: id(903),
        sortOrder: 3,
        label: 'Arrivée',
        distanceKm: '30',
        type: 'finish',
        latitude: null,
        longitude: null,
        altitudeM: null,
      },
    ],
  });
  const resolution = raceIntelligenceInputOf(situated, 'beta', RACE_INTELLIGENCE_BETA_2, null);
  if (resolution.kind !== 'ready') throw new Error('snapshot attendu prêt');

  it('le lieu reste hors du moteur et de son hash', () => {
    expect(Object.keys(resolution.input.race.waypoints[1] ?? {}).sort()).toEqual([
      'distanceKm',
      'id',
      'label',
      'sortOrder',
      'type',
    ]);
    expect(resolution.places.get(id(901))).toEqual({
      latitude: 45.9237,
      longitude: 6.8694,
      elevationM: 1035,
    });
    expect(resolution.places.has(id(903))).toBe(false);
  });

  const plan = (now: string) =>
    raceIntelligenceWeatherPlanOf(
      resolution.input,
      resolution.places,
      now,
      RACE_INTELLIGENCE_BETA_2,
      WEATHER_ENGINE_V1,
    );

  it('RI27 — J-15 : rien ; après le départ : rien', () => {
    expect(plan('2027-05-28T10:00:00Z')).toEqual({ kind: 'skipped', reason: 'outside_window' });
    expect(plan('2027-06-13T10:00:00Z')).toEqual({ kind: 'skipped', reason: 'outside_window' });
  });

  it('à J-7 : les points de flux situés, sans départ ni sommet', () => {
    const ready = plan('2027-06-05T10:00:00Z');
    expect(ready.kind).toBe('ready');
    if (ready.kind !== 'ready') return;
    expect(ready.points.map((point) => point.raceWaypointId)).toEqual([id(901)]);
    expect(ready.horizon).toBe('medium');
    expect(ready.window.from).toBe('2027-06-12T04:00:00.000Z');
  });

  it('une nuit par nuit, avec les faits de sa prévision ; sans prévision, rien', () => {
    const ready = plan('2027-06-05T10:00:00Z');
    if (ready.kind !== 'ready') throw new Error('plan attendu');
    const start = Date.parse('2027-06-12T04:00:00Z') / 1000;
    const hours = Array.from({ length: 30 }, (_, index) => start + index * 3600);
    const series: HourlySeries = {
      times: hours,
      temperatureC: hours.map(() => 4),
      apparentTemperatureC: hours.map(() => 1),
      weatherCode: hours.map(() => 0),
      windSpeedKmh: hours.map(() => 20),
      windDirectionDeg: hours.map(() => 270),
      precipitationProbabilityPct: hours.map(() => 10),
      precipitationAmountMm: hours.map(() => 0),
      windGustKmh: hours.map(() => 35),
      providerElevationM: 1040,
    };
    const conditions = raceIntelligenceWeatherConditionsOf(
      ready,
      new Map([[id(901), { series, fetchedAt: '2027-06-05T09:00:00Z' }]]),
      'open-meteo',
      WEATHER_ENGINE_V1,
    );
    // La série couvre 30 h : la première nuit seulement.
    expect(conditions).toHaveLength(1);
    expect(conditions[0]).toMatchObject({
      raceWaypointId: id(901),
      conditionType: 'night',
      provider: 'open-meteo',
      providerUpdatedAt: '2027-06-05T09:00:00Z',
      summary: { temperatureMinC: 4, windMaxKmh: 20, gustMaxKmh: 35 },
    });
    // Coucher vers 19:20 UTC à Chamonix mi-juin.
    expect(conditions[0]?.startDatetime.slice(0, 13)).toBe('2027-06-12T19');
    expect(
      raceIntelligenceWeatherConditionsOf(ready, new Map(), 'open-meteo', WEATHER_ENGINE_V1),
    ).toEqual([]);
  });

  describe('§87, §88 — les tronçons', () => {
    // Départ → Ravito : deux bouts dont le passage s'estime. Ravito → Sommet et
    // Sommet → Arrivée : un bout sans flux, ou sans lieu.
    const withSegments = raceIntelligenceInputOf(
      {
        ...situated,
        segments: [
          { id: id(950), fromWaypointId: id(900), toWaypointId: id(901), sortOrder: 0 },
          { id: id(951), fromWaypointId: id(901), toWaypointId: id(902), sortOrder: 1 },
          { id: id(952), fromWaypointId: id(902), toWaypointId: id(903), sortOrder: 2 },
        ],
      },
      'beta',
      RACE_INTELLIGENCE_BETA_3,
      null,
    );
    if (withSegments.kind !== 'ready') throw new Error('snapshot attendu prêt');
    const segmentPlan = (segments: boolean) =>
      raceIntelligenceWeatherPlanOf(
        withSegments.input,
        withSegments.places,
        '2027-06-05T10:00:00Z',
        RACE_INTELLIGENCE_BETA_3,
        WEATHER_ENGINE_V1,
        { segments },
      );

    function seriesOf(temperature: number, gust: number): HourlySeries {
      const start = Date.parse('2027-06-12T04:00:00Z') / 1000;
      const hours = Array.from({ length: 30 }, (_, index) => start + index * 3600);
      return {
        times: hours,
        temperatureC: hours.map(() => temperature),
        apparentTemperatureC: hours.map(() => temperature - 3),
        weatherCode: hours.map(() => 0),
        windSpeedKmh: hours.map(() => 20),
        windDirectionDeg: hours.map(() => 270),
        precipitationProbabilityPct: hours.map(() => 10),
        precipitationAmountMm: hours.map(() => 0),
        windGustKmh: hours.map(() => gust),
        providerElevationM: 1040,
      };
    }

    it('le snapshot passe les tronçons au moteur ; un snapshot sans tronçon en a zéro', () => {
      expect(withSegments.input.race.segments?.map((segment) => segment.id)).toEqual([
        id(950),
        id(951),
        id(952),
      ]);
      expect(resolution.input.race.segments).toEqual([]);
    });

    it('flag coupé : ni tronçon, ni point de plus', () => {
      const ready = segmentPlan(false);
      if (ready.kind !== 'ready') throw new Error('plan attendu');
      expect(ready.segments).toEqual([]);
      expect(ready.points.map((point) => point.raceWaypointId)).toEqual([id(901)]);
    });

    it('flag allumé : le tronçon départ → ravito, et la série du départ', () => {
      const ready = segmentPlan(true);
      if (ready.kind !== 'ready') throw new Error('plan attendu');
      expect(ready.segments.map((segment) => segment.raceSegmentId)).toEqual([id(950)]);
      expect(ready.points.map((point) => point.raceWaypointId)).toEqual([id(900), id(901)]);
    });

    it('les faits réunis des deux bouts, datés de la prévision la plus ancienne', () => {
      const ready = segmentPlan(true);
      if (ready.kind !== 'ready') throw new Error('plan attendu');
      const conditions = raceIntelligenceSegmentConditionsOf(
        ready,
        new Map([
          [id(900), { series: seriesOf(6, 30), fetchedAt: '2027-06-05T08:00:00Z' }],
          [id(901), { series: seriesOf(2, 45), fetchedAt: '2027-06-05T09:00:00Z' }],
        ]),
        'open-meteo',
        WEATHER_ENGINE_V1,
      );
      expect(conditions).toHaveLength(1);
      expect(conditions[0]).toMatchObject({
        raceSegmentId: id(950),
        conditionType: 'night',
        providerUpdatedAt: '2027-06-05T08:00:00Z',
        summary: { temperatureMinC: 2, temperatureMaxC: 6, gustMaxKmh: 45 },
      });
      // Un bout sans série : le tronçon ne s'expose pas.
      expect(
        raceIntelligenceSegmentConditionsOf(
          ready,
          new Map([[id(901), { series: seriesOf(2, 45), fetchedAt: '2027-06-05T09:00:00Z' }]]),
          'open-meteo',
          WEATHER_ENGINE_V1,
        ),
      ).toEqual([]);
    });
  });
});

function context(
  read: () => Promise<unknown>,
  setPilot = async () => undefined,
): RaceIntelligenceContext {
  return {
    repositories: {
      raceIntelligence: {
        readForOrganizer: read as never,
        pilot: async () => null,
        setPilot,
        backtestInput: async () => null,
        recordBacktest: async () => '',
        backtests: async () => [],
        deleteBacktest: async () => undefined,
      },
    },
    actor: { userId: id(99) },
  };
}

describe('lecture organisateur', () => {
  it('une organisation non pilote le dit, sans valeur', async () => {
    const view = await getOrganizerRaceIntelligence(
      context(async () => ({ state: 'not_pilot' })),
      { raceId: RACE },
    );
    expect(view).toEqual({ state: 'not_pilot' });
  });

  it('un refus de la base devient un refus du domaine', async () => {
    await expect(
      getOrganizerRaceIntelligence(
        context(async () => {
          throw new DbError({ code: 'permission_denied', operation: 'x', message: 'refus' });
        }),
        { raceId: RACE },
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('un payload d’une autre forme n’est jamais affiché à moitié', async () => {
    const view = await getOrganizerRaceIntelligence(
      context(async () => ({ state: 'ready', run: { participantRaceId: id(1) } })),
      { raceId: RACE },
    );
    expect(view).toEqual({ state: 'pending', failedAt: null });
  });

  it('un identifiant de course invalide est refusé avant la base', async () => {
    await expect(
      getOrganizerRaceIntelligence(
        context(async () => ({ state: 'not_pilot' })),
        { raceId: 'x' },
      ),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('activer un pilote : refusé à qui n’est pas admin PLUKA', async () => {
    await expect(
      setRaceIntelligencePilot(
        context(
          async () => null,
          async () => {
            throw new DbError({ code: 'permission_denied', operation: 'x', message: 'refus' });
          },
        ),
        { organizationId: id(50), enabled: true },
      ),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });
});
