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
const WAYPOINTS = [
  { id: uuid('a0', 0), sortOrder: 0, label: 'Départ', distanceKm: 0, type: 'start' },
  { id: uuid('a0', 1), sortOrder: 1, label: 'Ravito', distanceKm: 20, type: 'aid_station' },
  { id: uuid('a0', 2), sortOrder: 2, label: 'Arrivée', distanceKm: 40, type: 'finish' },
];

function snapshot(pilot = true) {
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
    startDatetime: '2027-06-12T05:00:00+00:00',
    status: 'published',
    pilot,
    waves: [],
    waypoints: WAYPOINTS,
    cutoffs: [],
    participants,
    planAnchors,
    performanceSignals: [],
  };
}

function setup(options: { enabled?: boolean; input?: unknown; fail?: boolean } = {}) {
  const recorded: { run: unknown; members: unknown }[] = [];
  const failures: string[] = [];
  const logs: { level: string; message: string; context: unknown }[] = [];
  const log = (level: string) => (message: string, context?: unknown) =>
    logs.push({ level, message, context });
  const ports = {
    raceIntelligence: {
      enabled: options.enabled ?? true,
      now: () => new Date('2027-05-01T08:00:00Z'),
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
  return { ports, recorded, failures, logs };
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
});
