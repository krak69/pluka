import { describe, expect, it } from 'vitest';

import {
  RACE_INTELLIGENCE_BETA_1,
  RACE_INTELLIGENCE_BETA_2,
  applyRaceIntelligencePrivacyMask,
  calculateRaceIntelligence,
  type RaceIntelligenceInput,
  type WeatherConditionInput,
} from '../src/index.js';
import { buildInput, WAVE_1, WAVE_2 } from './fixtures/race.js';

/**
 * RI15 — exposition agrégée à une Condition : RACE_INTELLIGENCE §85, §86,
 * §90, §137, §156 ; RI28 à RI30. FIXTURE SIMULÉE : les périodes sont posées à
 * la main, la nuit réelle se calcule hors du moteur.
 */

const config = RACE_INTELLIGENCE_BETA_2;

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

function condition(
  raceWaypointId: string,
  startDatetime: string,
  endDatetime: string,
): WeatherConditionInput {
  return {
    raceWaypointId,
    conditionType: 'night',
    startDatetime,
    endDatetime,
    provider: 'open-meteo',
    providerUpdatedAt: '2027-06-05T03:00:00.000Z',
    summary: SUMMARY,
  };
}

function withConditions(
  conditions: readonly WeatherConditionInput[],
  base: Partial<Parameters<typeof buildInput>[0]> = {},
): RaceIntelligenceInput {
  return {
    ...buildInput({ participants: 300, withPlan: (index) => index % 3 === 0, ...base }),
    config,
    weatherConditions: conditions,
  };
}

describe('RI15 — exposition', () => {
  it('sans Condition (hors J-14, RI27), aucune exposition', () => {
    const result = calculateRaceIntelligence({ ...withConditions([]), weatherConditions: [] });
    expect(result.weatherExposures).toEqual([]);
    expect(result.readiness.weatherExposure).toBe(false);
    expect(result.observations.some((item) => item.code === 'weather_exposure')).toBe(false);
  });

  it('beta.1 ne calcule aucune exposition, même avec des Conditions', () => {
    const result = calculateRaceIntelligence({
      ...withConditions([condition('wp-finish', '2027-06-12T00:00:00Z', '2027-06-13T00:00:00Z')]),
      config: RACE_INTELLIGENCE_BETA_1,
    });
    expect(result.weatherExposures).toEqual([]);
  });

  it('RI28 — une période qui couvre tout le flux expose tout le peloton modélisé', () => {
    const result = calculateRaceIntelligence(
      withConditions([condition('wp-finish', '2027-06-12T00:00:00Z', '2027-06-13T00:00:00Z')]),
    );
    const [exposure] = result.weatherExposures;
    expect(exposure?.expectedExposedCount).toBeCloseTo(300, 6);
    expect(exposure?.expectedExposedPct).toBe(100);
    // §86 : le dénominateur est dit, pool générique compris.
    expect(exposure?.modeledParticipantCount).toBe(300);
    expect(exposure?.upperExposedCount).toBeLessThanOrEqual(300);
    expect(result.readiness.weatherExposure).toBe(true);
  });

  it('§85 — l’espérance est la masse du flux dans la période', () => {
    const from = '2027-06-12T13:00:00.000Z';
    const to = '2027-06-12T15:00:00.000Z';
    const result = calculateRaceIntelligence(withConditions([condition('wp-finish', from, to)]));
    const flow = result.waypointFlows.find((item) => item.raceWaypointId === 'wp-finish');
    const inWindow = (flow?.buckets ?? [])
      .filter((bucket) => bucket.start >= from && bucket.start < to)
      .reduce((total, bucket) => total + bucket.expectedRaw, 0);
    const [exposure] = result.weatherExposures;
    expect(exposure?.expectedExposedCount).toBeCloseTo(inWindow, 1);
    expect(exposure?.lowerExposedCount).toBeLessThanOrEqual(exposure?.expectedExposedCount ?? 0);
    expect(exposure?.upperExposedCount).toBeGreaterThanOrEqual(exposure?.expectedExposedCount ?? 0);
    expect(exposure?.expectedExposedPct).toBeGreaterThan(0);
    expect(exposure?.expectedExposedPct).toBeLessThan(100);
  });

  it('un point sans flux (sommet) ou une période vide ne s’expose pas', () => {
    const result = calculateRaceIntelligence(
      withConditions([
        condition('wp-summit', '2027-06-12T00:00:00Z', '2027-06-13T00:00:00Z'),
        // Bien après l'arrivée du dernier : moins de 10 passages attendus.
        condition('wp-aid', '2027-06-13T20:00:00Z', '2027-06-14T04:00:00Z'),
        condition('wp-aid', '2027-06-12T10:00:00Z', '2027-06-12T09:00:00Z'),
      ]),
    );
    expect(result.weatherExposures).toEqual([]);
  });

  it('RI29 — une vague sous 10 n’est pas décomposée', () => {
    const result = calculateRaceIntelligence(
      withConditions([condition('wp-finish', '2027-06-12T00:00:00Z', '2027-06-13T00:00:00Z')], {
        wave: (index) => (index < 6 ? WAVE_2 : WAVE_1),
      }),
    );
    const [exposure] = result.weatherExposures;
    expect(Object.keys(exposure?.waveBreakdown ?? {})).toEqual([WAVE_1]);
    expect(exposure?.waveBreakdown[WAVE_1]?.participantCount).toBe(294);
  });

  it('RI30 — une information, jamais une décision', () => {
    const result = calculateRaceIntelligence(
      withConditions([condition('wp-finish', '2027-06-12T00:00:00Z', '2027-06-13T00:00:00Z')]),
    );
    const observation = result.observations.find((item) => item.code === 'weather_exposure');
    expect(observation?.attention).toBe('know');
    expect(observation?.entityType).toBe('weather');
    expect(JSON.stringify(result)).not.toMatch(/activate|kit|cancel|decision/i);
  });

  it('§98 — même entrée, même sortie ; une prévision plus récente change le hash', () => {
    const conditions = [condition('wp-finish', '2027-06-12T13:00:00Z', '2027-06-12T15:00:00Z')];
    const first = calculateRaceIntelligence(withConditions(conditions));
    const again = calculateRaceIntelligence(withConditions([...conditions].reverse()));
    expect(again).toEqual(first);
    const fresher = calculateRaceIntelligence(
      withConditions([{ ...conditions[0]!, providerUpdatedAt: '2027-06-06T03:00:00.000Z' }]),
    );
    expect(fresher.metadata.inputHash).not.toBe(first.metadata.inputHash);
  });

  it('le PrivacyMask ne garde que les clés connues du résumé', () => {
    const polluted = {
      ...condition('wp-finish', '2027-06-12T00:00:00Z', '2027-06-13T00:00:00Z'),
      summary: { ...SUMMARY, raw: { debug: true } },
    } as WeatherConditionInput;
    const safe = applyRaceIntelligencePrivacyMask(
      calculateRaceIntelligence(withConditions([polluted])),
      config,
    );
    expect(Object.keys(safe.weatherExposures[0]?.summary ?? {}).sort()).toEqual(
      Object.keys(SUMMARY).sort(),
    );
  });
});
