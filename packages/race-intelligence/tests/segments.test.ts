import { describe, expect, it } from 'vitest';

import {
  RACE_INTELLIGENCE_BETA_2,
  RACE_INTELLIGENCE_BETA_3,
  applyRaceIntelligencePrivacyMask,
  calculateRaceIntelligence,
  computeRaceIntelligenceInputHash,
  traversalOverlap,
  triangularMass,
  type RaceIntelligenceInput,
  type WeatherConditionInput,
  type WeatherSegmentConditionInput,
} from '../src/index.js';
import { RACE, WAVE_1, WAVE_2, buildInput } from './fixtures/race.js';

/**
 * Exposition par tronçon — RACE_INTELLIGENCE §87, §88 (beta.3). FIXTURE
 * SIMULÉE : les périodes sont posées à la main.
 *
 * Tronçons de la course de test : départ → ravito (20 km), ravito → sommet,
 * sommet → Les Granges, Les Granges → arrivée. Le sommet n'a pas de flux :
 * les deux tronçons qui le touchent ne s'exposent pas.
 */

const SEGMENTS = [
  { id: 'seg-1', fromWaypointId: 'wp-start', toWaypointId: 'wp-aid', sortOrder: 0 },
  { id: 'seg-2', fromWaypointId: 'wp-aid', toWaypointId: 'wp-summit', sortOrder: 1 },
  { id: 'seg-3', fromWaypointId: 'wp-summit', toWaypointId: 'wp-cut', sortOrder: 2 },
  { id: 'seg-4', fromWaypointId: 'wp-cut', toWaypointId: 'wp-finish', sortOrder: 3 },
];

const SUMMARY = {
  temperatureMinC: 3,
  temperatureMaxC: 6,
  apparentTemperatureMinC: -1,
  windMaxKmh: 25,
  gustMaxKmh: 40,
  precipitationMm: 0.4,
  precipitationProbabilityMaxPct: 30,
  hours: 3,
};

function onSegment(raceSegmentId: string, from: string, to: string): WeatherSegmentConditionInput {
  return {
    raceSegmentId,
    conditionType: 'night',
    startDatetime: from,
    endDatetime: to,
    provider: 'open-meteo',
    providerUpdatedAt: '2027-06-05T03:00:00.000Z',
    summary: SUMMARY,
  };
}

function atPoint(raceWaypointId: string, from: string, to: string): WeatherConditionInput {
  const { raceSegmentId: _ignored, ...rest } = onSegment('x', from, to);
  return { ...rest, raceWaypointId };
}

function input(
  segmentConditions: readonly WeatherSegmentConditionInput[],
  options: {
    readonly conditions?: readonly WeatherConditionInput[];
    readonly config?: RaceIntelligenceInput['config'];
    readonly wave?: (index: number) => string | null;
  } = {},
): RaceIntelligenceInput {
  const base = buildInput({
    participants: 300,
    withPlan: (index) => index % 3 === 0,
    itra: (index) => (index % 3 === 1 ? 900 - index : null),
    ...(options.wave === undefined ? {} : { wave: options.wave }),
  });
  return {
    ...base,
    race: { ...RACE, segments: SEGMENTS },
    config: options.config ?? RACE_INTELLIGENCE_BETA_3,
    weatherConditions: options.conditions ?? [],
    weatherSegmentConditions: segmentConditions,
  };
}

const LEG_FROM = '2027-06-12T12:00:00.000Z';
const LEG_TO = '2027-06-12T12:30:00.000Z';

describe('§87 — la traversée chevauche la période', () => {
  const half = 20 * 60_000;
  const t = (hhmm: string) => Date.parse(`2027-06-12T${hhmm}:00.000Z`);

  it('un tronçon de longueur nulle redonne l’exposition au point', () => {
    expect(traversalOverlap(t('12:00'), t('13:00'), t('12:10'), t('12:10'), half)).toBeCloseTo(
      triangularMass(t('12:00'), t('13:00'), t('12:10'), half),
      12,
    );
  });

  it('sur le sentier pendant toute la période : exposé ; loin avant : non', () => {
    expect(traversalOverlap(t('12:00'), t('12:30'), t('10:00'), t('15:00'), half)).toBe(1);
    expect(traversalOverlap(t('12:00'), t('12:30'), t('08:00'), t('09:00'), half)).toBe(0);
  });

  it('borné entre 0 et 1, croissant avec la durée de la traversée', () => {
    const short = traversalOverlap(t('12:00'), t('12:30'), t('11:20'), t('11:40'), half);
    const long = traversalOverlap(t('12:00'), t('12:30'), t('11:20'), t('11:55'), half);
    expect(short).toBeGreaterThanOrEqual(0);
    expect(long).toBeGreaterThan(short);
    expect(long).toBeLessThanOrEqual(1);
  });
});

describe('§88 — l’exposition par tronçon', () => {
  it('beta.2 n’en calcule aucune, même avec des Conditions de tronçon', () => {
    const result = calculateRaceIntelligence(
      input([onSegment('seg-4', LEG_FROM, LEG_TO)], { config: RACE_INTELLIGENCE_BETA_2 }),
    );
    expect(result.weatherSegmentExposures).toEqual([]);
  });

  it('une période qui couvre toute la course expose tout le peloton modélisé', () => {
    const result = calculateRaceIntelligence(
      input([onSegment('seg-4', '2027-06-12T00:00:00Z', '2027-06-13T00:00:00Z')]),
    );
    const [exposure] = result.weatherSegmentExposures;
    expect(exposure).toMatchObject({
      raceSegmentId: 'seg-4',
      fromWaypointId: 'wp-cut',
      toWaypointId: 'wp-finish',
      expectedExposedPct: 100,
      modeledParticipantCount: 300,
    });
    expect(result.readiness.weatherExposure).toBe(true);
  });

  it('au milieu du tronçon : bien plus de monde sur le sentier qu’au point de sortie', () => {
    const result = calculateRaceIntelligence(
      input([onSegment('seg-4', LEG_FROM, LEG_TO)], {
        conditions: [atPoint('wp-finish', LEG_FROM, LEG_TO)],
      }),
    );
    const segment = result.weatherSegmentExposures[0];
    const point = result.weatherExposures[0];
    expect(segment).toBeDefined();
    expect(point).toBeDefined();
    // La traversée contient l'arrivée : jamais moins exposé qu'au point.
    expect(segment!.expectedExposedCount).toBeGreaterThan(point!.expectedExposedCount * 2);
    expect(segment!.lowerExposedCount).toBeLessThanOrEqual(segment!.expectedExposedCount);
    expect(segment!.upperExposedCount).toBeLessThanOrEqual(300);
  });

  it('le départ sert d’entrée : départ → ravito s’expose', () => {
    const result = calculateRaceIntelligence(
      input([onSegment('seg-1', '2027-06-12T06:00:00Z', '2027-06-12T06:30:00Z')]),
    );
    // Une heure après le départ, presque tout le peloton est entre départ et ravito.
    expect(result.weatherSegmentExposures[0]?.expectedExposedPct).toBeGreaterThan(90);
  });

  it('un tronçon dont un bout n’a pas de flux (le sommet) ne s’expose pas', () => {
    const result = calculateRaceIntelligence(
      input([
        onSegment('seg-2', '2027-06-12T00:00:00Z', '2027-06-13T00:00:00Z'),
        onSegment('seg-3', '2027-06-12T00:00:00Z', '2027-06-13T00:00:00Z'),
        onSegment('seg-inconnu', '2027-06-12T00:00:00Z', '2027-06-13T00:00:00Z'),
      ]),
    );
    expect(result.weatherSegmentExposures).toEqual([]);
  });

  it('sous 10 passages attendus, rien ne se dit', () => {
    const result = calculateRaceIntelligence(
      input([onSegment('seg-1', '2027-06-12T20:00:00Z', '2027-06-12T21:00:00Z')]),
    );
    expect(result.weatherSegmentExposures).toEqual([]);
  });

  it('RI29 — une vague sous 10 n’est pas décomposée ; le masque ne garde que les clés connues', () => {
    const result = calculateRaceIntelligence(
      input(
        [
          {
            ...onSegment('seg-4', '2027-06-12T00:00:00Z', '2027-06-13T00:00:00Z'),
            summary: { ...SUMMARY, raw: { debug: true } } as typeof SUMMARY,
          },
        ],
        { wave: (index) => (index < 6 ? WAVE_2 : WAVE_1) },
      ),
    );
    expect(Object.keys(result.weatherSegmentExposures[0]?.waveBreakdown ?? {})).toEqual([WAVE_1]);
    const safe = applyRaceIntelligencePrivacyMask(result, RACE_INTELLIGENCE_BETA_3);
    expect(Object.keys(safe.weatherSegmentExposures[0]?.summary ?? {}).sort()).toEqual(
      Object.keys(SUMMARY).sort(),
    );
  });
});

describe('§98 — déterminisme et hash', () => {
  it('même entrée, même sortie, quel que soit l’ordre des Conditions', () => {
    const conditions = [
      onSegment('seg-4', LEG_FROM, LEG_TO),
      onSegment('seg-1', '2027-06-12T06:00:00Z', '2027-06-12T06:30:00Z'),
    ];
    expect(calculateRaceIntelligence(input([...conditions].reverse()))).toEqual(
      calculateRaceIntelligence(input(conditions)),
    );
  });

  it('beta.2 : les tronçons n’entrent pas dans le hash ; beta.3 : si', () => {
    const plain = buildInput({ participants: 30, withPlan: () => true });
    const beta2 = { ...plain, config: RACE_INTELLIGENCE_BETA_2 };
    expect(
      computeRaceIntelligenceInputHash({ ...beta2, race: { ...RACE, segments: SEGMENTS } }),
    ).toBe(computeRaceIntelligenceInputHash(beta2));

    const beta3 = {
      ...plain,
      config: RACE_INTELLIGENCE_BETA_3,
      race: { ...RACE, segments: SEGMENTS },
    };
    expect(
      computeRaceIntelligenceInputHash({
        ...beta3,
        weatherSegmentConditions: [onSegment('seg-4', LEG_FROM, LEG_TO)],
      }),
    ).not.toBe(computeRaceIntelligenceInputHash(beta3));
  });
});
