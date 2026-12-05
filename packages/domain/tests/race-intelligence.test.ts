import { DbError } from '@pluka/db';
import { RACE_INTELLIGENCE_BETA_1 } from '@pluka/race-intelligence';
import { describe, expect, it } from 'vitest';

import {
  getOrganizerRaceIntelligence,
  participantStatusOf,
  raceIntelligenceInputOf,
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
