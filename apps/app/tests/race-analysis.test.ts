import type { ReadyRaceIntelligence } from '@pluka/domain';
import { describe, expect, it } from 'vitest';

import {
  clockOf,
  coverageLines,
  exposureRange,
  pelotonLine,
  sentenceOf,
  takeawaysOf,
  weatherFactsOf,
} from '@/lib/race-intelligence';

/**
 * Analyse — RACE_INTELLIGENCE §103, §171, §174 ; 00_PRODUCT_SPEC §30 à §32.
 * Données SIMULÉES.
 */

const START = '2027-06-12T03:00:00Z';
const TZ = 'Europe/Paris';

function analysis(
  observations: ReadyRaceIntelligence['run']['observations'],
): ReadyRaceIntelligence {
  return {
    state: 'ready',
    failedAt: null,
    run: {
      completedAt: '2027-05-01T03:27:00Z',
      mode: 'beta',
      algorithmVersion: 'race-intelligence-v1-beta.1',
      configVersion: 'ri-config-beta.1',
      calibrationVersion: null,
      coveragePct: 62,
      coverageLabel: 'good',
      participantCount: 200,
      usableSignalCount: 124,
      planCount: 50,
      genericCount: 76,
      readiness: { peloton: true, flows: true, cutoffs: true, weatherExposure: false },
      inputSnapshot: {
        performanceProviderCounts: { itra: 80, utmb: 40 },
        primaryProvider: 'itra',
        bucketMinutes: 30,
      },
      peloton: { basis: 'itra', usableCount: 80, coveragePct: 40, dispersionLabel: 'medium' },
      observations,
    },
    waves: [
      {
        startWaveId: 'w1',
        name: 'Vague 1',
        startDatetime: START,
        participantCount: 120,
        coveragePct: 60,
        dispersionLabel: 'high',
        basis: 'itra',
      },
    ],
    flows: [
      {
        raceWaypointId: 'p1',
        name: 'Refuge',
        type: 'aid_station',
        distanceKm: 32,
        modeledCount: 200,
        coveragePct: 62,
        bucketMinutes: 30,
        summary: null,
        buckets: [],
      },
    ],
    cutoffs: [
      {
        raceCutoffId: 'c1',
        raceWaypointId: 'p1',
        waypointName: 'Refuge',
        cutoffDatetime: '2027-06-12T22:30:00Z',
        basis: 'departure',
        sensitivity: 'high',
        participantCount: 200,
        marginBuckets: {
          comfortable: { expectedCount: 120, expectedPct: 60 },
          watch: { expectedCount: 30, expectedPct: 15 },
          critical: { expectedCount: 30, expectedPct: 15 },
          beyond: { expectedCount: 20, expectedPct: 10 },
        },
        waves: [],
      },
    ],
    weather: [
      {
        raceWaypointId: 'p1',
        name: 'Refuge',
        distanceKm: 32,
        conditionType: 'night',
        startDatetime: '2027-06-12T19:20:00Z',
        endDatetime: '2027-06-13T03:50:00Z',
        expectedExposedPct: 67.8,
        lowerExposedCount: 124,
        upperExposedCount: 148,
        modeledParticipantCount: 200,
        coveragePct: 62,
        summary: {
          temperatureMinC: 3,
          temperatureMaxC: 6.5,
          apparentTemperatureMinC: -1,
          windMaxKmh: 25,
          gustMaxKmh: 40,
          precipitationMm: 0.4,
          precipitationProbabilityMaxPct: 30,
          hours: 9,
        },
        providerUpdatedAt: '2027-06-05T06:00:00Z',
        waves: [],
      },
    ],
    weatherSegments: [],
  };
}

const ALL: ReadyRaceIntelligence['run']['observations'] = [
  {
    code: 'cutoff_high',
    attention: 'verify',
    entityType: 'cutoff',
    entityId: 'c1',
    metrics: { raceWaypointId: 'p1', basis: 'departure', lowMarginPct: 25 },
  },
  // Une vague masquée (sous 10) n'est plus dans le payload : elle ne se dit pas.
  {
    code: 'wave_dispersion_high',
    attention: 'know',
    entityType: 'wave',
    entityId: 'masquee',
    metrics: { basis: 'itra', participantCount: 8 },
  },
  {
    code: 'wave_dispersion_high',
    attention: 'know',
    entityType: 'wave',
    entityId: 'w1',
    metrics: { basis: 'itra', participantCount: 120 },
  },
  {
    code: 'waypoint_peak',
    attention: 'know',
    entityType: 'waypoint',
    entityId: 'p1',
    metrics: {
      peakStart: '2027-06-12T22:00:00Z',
      peakEnd: '2027-06-12T22:30:00Z',
      peakLower: 18,
      peakUpper: 31,
    },
  },
  {
    code: 'coverage_limited',
    attention: 'know',
    entityType: 'race',
    entityId: null,
    metrics: { coveragePct: 22 },
  },
];

describe('Analyse — formulations', () => {
  it('§103 — trois conclusions au plus, dans l’ordre du moteur', () => {
    const lines = takeawaysOf(analysis(ALL), TZ, START);
    expect(lines.map((line) => line.key)).toEqual([
      'cutoff_high:c1',
      'wave_dispersion_high:w1',
      'waypoint_peak:p1',
    ]);
    expect(lines[0]?.attention).toBe('verify');
  });

  it('§171 — jamais de risque DNF, de coureur faible ni de fiabilité chiffrée', () => {
    const text = [
      ...takeawaysOf(analysis(ALL), TZ, START).map((line) => line.text),
      ...coverageLines(analysis(ALL)),
      pelotonLine(analysis(ALL)) ?? '',
    ].join(' ');
    expect(text).not.toMatch(/DNF|abandon|faible|fiab|certain|risque/i);
    expect(text).toContain('dans le scénario actuel');
  });

  it('un pic après minuit se dit « J+1 », dans le fuseau de la course', () => {
    expect(clockOf('2027-06-12T22:30:00Z', TZ, START)).toBe('00:30 (J+1)');
    expect(clockOf('2027-06-12T09:00:00Z', TZ, START)).toBe('11:00');
  });

  it('§174 — la couverture se dit en parts, sans note de fiabilité', () => {
    expect(coverageLines(analysis([]))).toEqual([
      '62 % des 200 participants disposent d’un signal exploitable.',
      '25 % ont déjà préparé un Plan PLUKA.',
      'Le reste est intégré sous forme d’estimation agrégée, lorsque les Plans sont assez nombreux pour le permettre.',
    ]);
  });
});

describe('Analyse — Conditions (RI15)', () => {
  const night = {
    code: 'weather_exposure' as const,
    attention: 'know' as const,
    entityType: 'weather' as const,
    entityId: 'p1',
    metrics: { startDatetime: '2027-06-12T19:20:00Z', expectedExposedPct: 67.8 },
  };

  it('§33 — la part du peloton et la période, dans le fuseau de la course', () => {
    expect(sentenceOf(night, analysis([night]), TZ, START)).toBe(
      'Nuit à Refuge : environ 68 % du peloton y passerait entre 21:20 et 05:50 (J+1).',
    );
  });

  it('§86 — le dénominateur se dit avec la plage', () => {
    expect(exposureRange(analysis([]).weather[0]!)).toBe('entre 124 et 148 des 200 participants');
  });

  it('§89 — des faits, sans qualificatif ni décision', () => {
    const facts = weatherFactsOf(analysis([]).weather[0]!.summary);
    expect(facts).toEqual([
      'De 3 à 6,5 °C',
      'Ressenti jusqu’à -1 °C',
      'Vent jusqu’à 25 km/h, rafales 40 km/h',
      'Pluie : 0,4 mm (probabilité jusqu’à 30 %)',
    ]);
    expect(facts.join(' ')).not.toMatch(/froid|fort|danger|kit|activer|risque/i);
  });

  it('une valeur absente n’est pas dite', () => {
    expect(
      weatherFactsOf({
        temperatureMinC: null,
        temperatureMaxC: null,
        apparentTemperatureMinC: null,
        windMaxKmh: 12,
        gustMaxKmh: null,
        precipitationMm: null,
        precipitationProbabilityMaxPct: null,
        hours: 2,
      }),
    ).toEqual(['Vent jusqu’à 12 km/h']);
  });
});
