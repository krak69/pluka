import { describe, expect, it } from 'vitest';

import {
  DomainError,
  actualPassagesOf,
  elapsedSecondsOf,
  runRaceIntelligenceBacktest,
  type RaceIntelligenceBacktestInput,
  type RaceIntelligenceContext,
} from '../src/index.js';

/** RACE_INTELLIGENCE §120 à §123, §195.5 — RI17. Données SIMULÉES. */

const id = (n: number) => `40000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const INPUT: RaceIntelligenceBacktestInput = {
  raceId: id(1),
  name: 'Trail test',
  startDatetime: '2027-06-12T16:00:00Z',
  timezone: 'Europe/Paris',
  waypoints: [
    { id: id(10), name: 'Départ' },
    { id: id(11), name: 'Col du Lac' },
    { id: id(12), name: 'Arrivée' },
  ],
  waves: [{ id: id(20), name: 'Vague 2', startDatetime: '2027-06-12T16:30:00Z' }],
  run: {
    id: id(30),
    completedAt: '2027-06-12T03:27:00Z',
    algorithmVersion: 'race-intelligence-v1-beta.3',
    configVersion: 'ri-config-beta.3',
    calibrationVersion: null,
    flows: [
      {
        raceWaypointId: id(11),
        bucketMinutes: 30,
        modeledCount: 12,
        buckets: [
          {
            start: '2027-06-12T18:00:00.000Z',
            expectedCount: 4,
            lowerEstimate: 2,
            upperEstimate: 6,
          },
          {
            start: '2027-06-12T18:30:00.000Z',
            expectedCount: 8,
            lowerEstimate: 6,
            upperEstimate: 10,
          },
        ],
      },
    ],
    cutoffs: [
      {
        raceCutoffId: id(40),
        raceWaypointId: id(11),
        cutoffDatetime: '2027-06-12T20:00:00Z',
        basis: 'arrival',
        forecastPct: { comfortable: 100, watch: 0, critical: 0, beyond: 0 },
      },
    ],
  },
};

/** 12 coureurs : dossard et nom jamais lus, 2:00 à 2:55 au col, un abandon à l'arrivée. */
const CSV = [
  'Dossard;Nom;Vague;Col du lac;ARRIVEE',
  ...Array.from({ length: 12 }, (_, index) => {
    const minutes = String(index * 5).padStart(2, '0');
    return `${String(index + 1)};"Coureur, ${String(index)}";;2:${minutes};${index === 0 ? 'DNF' : `5:${minutes}:00`}`;
  }),
].join('\n');

describe('lecture des passages réels', () => {
  it('temps écoulés, heures au-delà de 24 comprises', () => {
    expect(elapsedSecondsOf('2:05')).toBe(7500);
    expect(elapsedSecondsOf('26:00:30')).toBe(93630);
    expect(elapsedSecondsOf('18h32')).toBeNull();
  });

  it('les points par leur nom, sans accent ni casse ; dossard et nom ignorés', () => {
    const passages = actualPassagesOf(CSV, INPUT);
    expect(passages.rowCount).toBe(12);
    expect(passages.matchedWaypointCount).toBe(2);
    expect(passages.skippedCellCount).toBe(1);
    expect(passages.instants.get(id(11))).toHaveLength(12);
    expect(passages.instants.get(id(12))).toHaveLength(11);
    expect(passages.instants.get(id(11))?.[0]).toBe(Date.parse('2027-06-12T18:00:00Z'));
  });

  it('la vague décale le départ de ses coureurs', () => {
    const csv = CSV.replace('\n1;"Coureur, 0";;', '\n1;"Coureur, 0";vague 2;');
    expect(actualPassagesOf(csv, INPUT).instants.get(id(11))?.[0]).toBe(
      Date.parse('2027-06-12T18:30:00Z'),
    );
  });

  it('refuse une vague inconnue, un fichier sans point, moins de 10 lignes', () => {
    expect(() => actualPassagesOf(CSV.replace(';;2:00', ';Vague 9;2:00'), INPUT)).toThrow(
      /vague inconnue/,
    );
    expect(() => actualPassagesOf('Nom;Temps\nA;1:00', INPUT)).toThrow(/Aucune colonne/);
    expect(() => actualPassagesOf(CSV.split('\n').slice(0, 5).join('\n'), INPUT)).toThrow(
      /au moins 10/,
    );
  });
});

function context(input: unknown, recorded: unknown[] = []): RaceIntelligenceContext {
  return {
    repositories: {
      raceIntelligence: {
        readForOrganizer: async () => null,
        pilot: async () => null,
        setPilot: async () => undefined,
        backtestInput: async () => input as never,
        recordBacktest: async (record) => {
          recorded.push(record);
          return id(99);
        },
        backtests: async () => [],
        deleteBacktest: async () => undefined,
      },
    },
    actor: { userId: id(98) },
  };
}

const COMMAND = {
  raceId: id(1),
  csv: CSV,
  sourceLabel: 'Résultats officiels fournis par l’organisation',
  rightsConfirmed: true,
};

describe('backtest pilote', () => {
  it('enregistre un rapport agrégé, sans instant ni ligne de coureur', async () => {
    const recorded: { report: Record<string, unknown>; rowCount: number; runId: string }[] = [];
    await expect(runRaceIntelligenceBacktest(context(INPUT, recorded), COMMAND)).resolves.toBe(
      id(99),
    );
    const record = recorded[0]!;
    expect(record.runId).toBe(id(30));
    expect(record.rowCount).toBe(12);
    const report = record.report as {
      flows: { peakErrorMinutes: number; actualCount: number }[];
      cutoffs: { actualPct: Record<string, number> }[];
      actual: { histogram: { bucketMinutes: number } }[];
    };
    expect(report.flows[0]).toMatchObject({ actualCount: 12, peakErrorMinutes: 30 });
    expect(report.cutoffs[0]?.actualPct.comfortable).toBe(100);
    expect(report.actual[0]?.histogram.bucketMinutes).toBe(5);
    expect(JSON.stringify(record)).not.toMatch(/Coureur|Dossard/);
  });

  it('sans droits confirmés : refusé avant toute lecture', async () => {
    await expect(
      runRaceIntelligenceBacktest(context(INPUT), { ...COMMAND, rightsConfirmed: false }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('sans prévision terminée avant le départ : rien à comparer', async () => {
    const error = await runRaceIntelligenceBacktest(
      context({ ...INPUT, run: null }),
      COMMAND,
    ).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(DomainError);
    expect((error as DomainError).code).toBe('invalid_state');
  });
});
