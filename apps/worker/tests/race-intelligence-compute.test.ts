import { WeatherProviderError, type HourlySeries } from '@pluka/weather';
import { describe, expect, it } from 'vitest';

import {
  MAX_RACE_INTELLIGENCE_ATTEMPTS,
  handleRaceIntelligenceMessage,
  isRaceIntelligenceMessage,
} from '../src/jobs/race-intelligence-compute.js';
import type { QueueMessage, WorkerPorts } from '../src/ports.js';

/**
 * Job `race-intelligence.compute` — RACE_INTELLIGENCE §142 à §149, §186 ;
 * migration 0132. Données SIMULÉES, aucune course réelle.
 */

const RACE = '10000000-0000-4000-8000-000000000001';
const uuid = (prefix: string, n: number) =>
  `${prefix}000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
// Situés près de Paris : la nuit y tombe vers 19:58 UTC à la mi-juin.
const PLACE = { latitude: 48.85, longitude: 2.35, altitudeM: 60 };
const WAYPOINTS = [
  { id: uuid('a0', 0), sortOrder: 0, label: 'Départ', distanceKm: 0, type: 'start', ...PLACE },
  {
    id: uuid('a0', 1),
    sortOrder: 1,
    label: 'Ravito',
    distanceKm: 20,
    type: 'aid_station',
    ...PLACE,
  },
  { id: uuid('a0', 2), sortOrder: 2, label: 'Arrivée', distanceKm: 40, type: 'finish', ...PLACE },
];

const SEGMENTS = [uuid('d0', 0), uuid('d0', 1)] as const;

/** Une série horaire plate sur trois jours, à partir de la veille du départ. */
function flatSeries(): HourlySeries {
  const from = Date.parse('2027-06-12T00:00:00Z') / 1000;
  const times = Array.from({ length: 72 }, (_, index) => from + index * 3600);
  return {
    times,
    temperatureC: times.map(() => 9),
    apparentTemperatureC: times.map(() => 7),
    weatherCode: times.map(() => 0),
    windSpeedKmh: times.map(() => 15),
    windDirectionDeg: times.map(() => 270),
    precipitationProbabilityPct: times.map(() => 5),
    precipitationAmountMm: times.map(() => 0),
    windGustKmh: times.map(() => 30),
    providerElevationM: 60,
  };
}

function snapshot(pilot = true, startDatetime = '2027-06-12T05:00:00+00:00') {
  const participants = Array.from({ length: 60 }, (_, index) => ({
    participantRaceId: uuid('b0', index),
    status: 'active',
    joined: index % 2 === 0,
    startWaveId: null,
    personalStartDatetime: null,
  }));
  const planAnchors = participants.slice(0, 40).map((participant, index) => {
    const hours = 4 + index / 10;
    return {
      participantRaceId: participant.participantRaceId,
      racePlanId: uuid('c0', index),
      planVersion: 1,
      waypoints: [
        { raceWaypointId: WAYPOINTS[0]!.id, arrivalElapsedSeconds: 0, departureElapsedSeconds: 0 },
        {
          raceWaypointId: WAYPOINTS[1]!.id,
          arrivalElapsedSeconds: hours * 1800,
          departureElapsedSeconds: hours * 1800 + 300,
        },
        {
          raceWaypointId: WAYPOINTS[2]!.id,
          arrivalElapsedSeconds: hours * 3600,
          departureElapsedSeconds: hours * 3600,
        },
      ],
    };
  });
  return {
    raceId: RACE,
    timezone: 'Europe/Paris',
    startDatetime,
    status: 'published',
    pilot,
    waves: [],
    waypoints: WAYPOINTS,
    segments: [
      {
        id: SEGMENTS[0],
        fromWaypointId: WAYPOINTS[0]!.id,
        toWaypointId: WAYPOINTS[1]!.id,
        sortOrder: 0,
      },
      {
        id: SEGMENTS[1],
        fromWaypointId: WAYPOINTS[1]!.id,
        toWaypointId: WAYPOINTS[2]!.id,
        sortOrder: 1,
      },
    ],
    cutoffs: [],
    participants,
    planAnchors,
    performanceSignals: [],
  };
}

function setup(
  options: {
    enabled?: boolean;
    input?: unknown;
    fail?: boolean;
    weather?: boolean;
    segments?: boolean;
    now?: string;
    providerDown?: boolean;
  } = {},
) {
  const recorded: { run: unknown; members: unknown }[] = [];
  const providerCalls: unknown[] = [];
  const saved: unknown[] = [];
  const failures: string[] = [];
  const logs: { level: string; message: string; context: unknown }[] = [];
  const log = (level: string) => (message: string, context?: unknown) =>
    logs.push({ level, message, context });
  const ports = {
    weather: {
      identity: {
        provider: 'open-meteo',
        providerModel: null,
        providerConfigVersion: 'open-meteo-test',
        normalizerVersion: 'n1',
      },
      store: {
        series: async () => [],
        saveSeries: async (rows: unknown[]) => {
          saved.push(...rows);
        },
      },
      provider: {
        getSeries: async (request: { locations: { key: string }[] }) => {
          providerCalls.push(request);
          if (options.providerDown === true)
            throw new WeatherProviderError('timeout', 'délai dépassé');
          return {
            provider: 'open-meteo',
            providerConfigVersion: 'open-meteo-test',
            providerModel: null,
            fetchedAt: '2027-06-05T06:00:00Z',
            windowStart: '2027-06-12T00:00:00Z',
            windowEnd: '2027-06-15T00:00:00Z',
            series: new Map(request.locations.map((location) => [location.key, flatSeries()])),
          };
        },
      },
    },
    raceIntelligence: {
      enabled: options.enabled ?? true,
      weatherEnabled: options.weather ?? false,
      weatherSegmentsEnabled: options.segments ?? false,
      now: () => new Date(options.now ?? '2027-05-01T08:00:00Z'),
      store: {
        input: async () => {
          if (options.fail === true) throw new Error('base indisponible');
          return (options.input ?? snapshot()) as never;
        },
        record: async (_race: string, run: unknown, members: unknown) => {
          recorded.push({ run, members });
          return { runId: 'run-1', created: recorded.length === 1 };
        },
        recordFailure: async (
          _race: string,
          _mode: string,
          _a: string,
          _c: string,
          code: string,
        ) => {
          failures.push(code);
        },
      },
    },
    logger: { info: log('info'), warn: log('warn'), error: log('error'), debug: log('debug') },
  } as unknown as WorkerPorts;
  return { ports, recorded, failures, logs, providerCalls, saved };
}

function message(payload: Record<string, unknown> = {}, readCount = 1): QueueMessage {
  return {
    msgId: 7,
    readCount,
    payload: { raceId: RACE, requestedMode: 'beta', reason: 'nightly', ...payload },
  };
}

describe('race-intelligence.compute', () => {
  it('reconnaît son message', () => {
    expect(isRaceIntelligenceMessage(message())).toBe(true);
    expect(
      isRaceIntelligenceMessage({ msgId: 1, readCount: 1, payload: { racePlanId: 'x' } }),
    ).toBe(false);
  });

  it('flag coupé : rien n’existe', async () => {
    const { ports, recorded } = setup({ enabled: false });
    await expect(handleRaceIntelligenceMessage(ports, message())).resolves.toEqual({
      kind: 'skipped',
      reason: 'flag_off',
    });
    expect(recorded).toHaveLength(0);
  });

  it('organisation retirée des pilotes : rien à calculer', async () => {
    const { ports, recorded } = setup({ input: snapshot(false) });
    await expect(handleRaceIntelligenceMessage(ports, message())).resolves.toEqual({
      kind: 'skipped',
      reason: 'not_pilot',
    });
    expect(recorded).toHaveLength(0);
  });

  it('enregistre un run masqué ; les membres partent à part, vers private', async () => {
    const { ports, recorded, logs } = setup();
    const outcome = await handleRaceIntelligenceMessage(ports, message());
    expect(outcome).toEqual({ kind: 'recorded', runId: 'run-1', created: true });
    const [{ run, members }] = recorded as unknown as [
      { run: Record<string, unknown>; members: unknown[] },
    ];
    const json = JSON.stringify(run);
    expect(json).not.toContain(uuid('b0', 0));
    expect(json).not.toContain('participantRaceId');
    expect(json).not.toContain('expectedRaw');
    expect(run.startedAt).toBe('2027-05-01T08:00:00.000Z');
    expect(members).toHaveLength(60);
    // §149 : les journaux portent des comptes, jamais un participant.
    expect(JSON.stringify(logs)).not.toContain(uuid('b0', 0));
    expect(
      logs.find((entry) => entry.message === 'Race Intelligence calculé')?.context,
    ).toMatchObject({
      participantCount: 60,
      planCount: 40,
      flowsReady: true,
    });
  });

  it('RI38 — un retry du même snapshot ne crée pas de second run', async () => {
    const { ports, recorded } = setup();
    await handleRaceIntelligenceMessage(ports, message());
    const second = await handleRaceIntelligenceMessage(ports, message());
    expect(second).toEqual({ kind: 'recorded', runId: 'run-1', created: false });
    const [first, again] = recorded as unknown as [
      { run: { metadata: { inputHash: string } } },
      { run: { metadata: { inputHash: string } } },
    ];
    expect(again.run.metadata.inputHash).toBe(first.run.metadata.inputHash);
  });

  it('production demandée sans calibration : refusée et tracée, rien d’écrit', async () => {
    const { ports, recorded, failures } = setup();
    await expect(
      handleRaceIntelligenceMessage(ports, message({ requestedMode: 'production' })),
    ).resolves.toEqual({ kind: 'skipped', reason: 'refused' });
    expect(failures).toEqual(['RI_PRODUCTION_NOT_APPROVED']);
    expect(recorded).toHaveLength(0);
  });

  it('demo n’est jamais calculé sur des données réelles', async () => {
    const { ports } = setup();
    await expect(
      handleRaceIntelligenceMessage(ports, message({ requestedMode: 'demo' })),
    ).resolves.toEqual({ kind: 'abandoned', code: 'PAYLOAD_INVALID' });
  });

  it('une panne se retente, puis s’enregistre comme run échoué', async () => {
    const { ports, failures } = setup({ fail: true });
    await expect(handleRaceIntelligenceMessage(ports, message({}, 1))).resolves.toEqual({
      kind: 'retry',
      code: 'DB_UNAVAILABLE',
    });
    await expect(
      handleRaceIntelligenceMessage(ports, message({}, MAX_RACE_INTELLIGENCE_ATTEMPTS)),
    ).resolves.toEqual({ kind: 'abandoned', code: 'DB_UNAVAILABLE' });
    expect(failures).toEqual(['DB_UNAVAILABLE']);
  });

  describe('RI15 — la nuit et sa prévision', () => {
    // Départ à 16:00 UTC : les arrivées tombent entre 20:00 et minuit, de nuit.
    const evening = snapshot(true, '2027-06-12T16:00:00+00:00');

    it('flag coupé : le fournisseur n’est jamais appelé', async () => {
      const { ports, providerCalls, recorded } = setup({
        input: evening,
        now: '2027-06-05T08:00:00Z',
      });
      await handleRaceIntelligenceMessage(ports, message());
      expect(providerCalls).toHaveLength(0);
      const [{ run }] = recorded as unknown as [{ run: { weatherExposures: unknown[] } }];
      expect(run.weatherExposures).toEqual([]);
    });

    it('RI27 — hors J-14 : ni appel ni exposition', async () => {
      const { ports, providerCalls } = setup({ input: evening, weather: true });
      await handleRaceIntelligenceMessage(ports, message());
      expect(providerCalls).toHaveLength(0);
    });

    it('RI28 — à J-7 : séries partagées, exposition agrégée à la nuit', async () => {
      const { ports, providerCalls, saved, recorded, logs } = setup({
        input: evening,
        weather: true,
        now: '2027-06-05T08:00:00Z',
      });
      await handleRaceIntelligenceMessage(ports, message());
      // Le ravitaillement et l'arrivée ; jamais le départ.
      expect(providerCalls).toHaveLength(1);
      expect(saved).toHaveLength(2);
      const [{ run }] = recorded as unknown as [
        {
          run: {
            readiness: { weatherExposure: boolean };
            weatherExposures: {
              raceWaypointId: string;
              conditionType: string;
              expectedExposedPct: number;
              summary: { temperatureMinC: number };
              providerUpdatedAt: string;
            }[];
          };
        },
      ];
      expect(run.readiness.weatherExposure).toBe(true);
      const finish = run.weatherExposures.find(
        (exposure) => exposure.raceWaypointId === WAYPOINTS[2]!.id,
      );
      expect(finish?.conditionType).toBe('night');
      expect(finish?.expectedExposedPct).toBeGreaterThan(50);
      expect(finish?.summary.temperatureMinC).toBe(9);
      expect(finish?.providerUpdatedAt).toBe('2027-06-05T06:00:00Z');
      expect(
        logs.find((entry) => entry.message === 'Race Intelligence calculé')?.context,
      ).toMatchObject({ weatherExposures: run.weatherExposures.length });
    });

    it('fournisseur en panne : l’analyse se calcule sans météo, sans retry', async () => {
      const { ports, recorded, logs } = setup({
        input: evening,
        weather: true,
        now: '2027-06-05T08:00:00Z',
        providerDown: true,
      });
      await expect(handleRaceIntelligenceMessage(ports, message())).resolves.toMatchObject({
        kind: 'recorded',
      });
      const [{ run }] = recorded as unknown as [{ run: { weatherExposures: unknown[] } }];
      expect(run.weatherExposures).toEqual([]);
      expect(logs.some((entry) => entry.level === 'warn')).toBe(true);
    });

    describe('§87, §88 — la nuit par tronçon', () => {
      type SegmentRun = {
        run: {
          weatherSegmentExposures: {
            raceSegmentId: string;
            fromWaypointId: string;
            toWaypointId: string;
            expectedExposedPct: number;
            summary: { temperatureMinC: number };
          }[];
        };
      };

      it('flag coupé : aucun tronçon, et pas de série au départ', async () => {
        const { ports, saved, recorded } = setup({
          input: evening,
          weather: true,
          now: '2027-06-05T08:00:00Z',
        });
        await handleRaceIntelligenceMessage(ports, message());
        expect(saved).toHaveLength(2);
        const [{ run }] = recorded as unknown as [SegmentRun];
        expect(run.weatherSegmentExposures).toEqual([]);
      });

      it('flag allumé : les deux tronçons, la série du départ en plus', async () => {
        const { ports, saved, recorded, logs } = setup({
          input: evening,
          weather: true,
          segments: true,
          now: '2027-06-05T08:00:00Z',
        });
        await handleRaceIntelligenceMessage(ports, message());
        expect(saved).toHaveLength(3);
        const [{ run }] = recorded as unknown as [SegmentRun];
        const last = run.weatherSegmentExposures.find(
          (exposure) => exposure.raceSegmentId === SEGMENTS[1],
        );
        expect(last).toMatchObject({
          fromWaypointId: WAYPOINTS[1]!.id,
          toWaypointId: WAYPOINTS[2]!.id,
          summary: { temperatureMinC: 9 },
        });
        expect(last?.expectedExposedPct).toBeGreaterThan(50);
        expect(
          logs.find((entry) => entry.message === 'Race Intelligence calculé')?.context,
        ).toMatchObject({ weatherSegmentExposures: run.weatherSegmentExposures.length });
      });
    });
  });
});
