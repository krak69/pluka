import { describe, expect, it } from 'vitest';

import { RACE_INTELLIGENCE_BETA_1, calculateRaceIntelligence } from '../src/index.js';
import { sensitivityOf } from '../src/cutoffs.js';
import { buildInput, RACE, WAVE_1, WAVE_2 } from './fixtures/race.js';

/** RACE_INTELLIGENCE §67 à §82 — RI20 à RI26. */

const config = RACE_INTELLIGENCE_BETA_1;

describe('dispersion', () => {
  it('RI20 — même provider : la vague large est plus dispersée que l’étroite', () => {
    const result = calculateRaceIntelligence(
      buildInput({
        participants: 100,
        wave: (index) => (index < 50 ? WAVE_1 : WAVE_2),
        itra: (index) => (index < 50 ? 700 + (index % 10) : 300 + 10 * (index - 50)),
      }),
    );
    const narrow = result.waveSummaries.find((wave) => wave.startWaveId === WAVE_1)!;
    const wide = result.waveSummaries.find((wave) => wave.startWaveId === WAVE_2)!;
    expect(narrow.basis).toBe('itra');
    expect(narrow.dispersionLabel).toBe('low');
    expect(wide.dispersionLabel).toBe('high');
    expect(wide.stats!.dispersionMetric).toBeGreaterThan(narrow.stats!.dispersionMetric);
    expect(result.observations.map((observation) => observation.code)).toContain(
      'wave_dispersion_high',
    );
  });

  it('RI21 — une vague de moins de 10 n’a aucun résumé', () => {
    const result = calculateRaceIntelligence(
      buildInput({
        participants: 60,
        wave: (index) => (index < 7 ? WAVE_2 : WAVE_1),
        itra: (index) => 600 + index,
      }),
    );
    expect(result.waveSummaries.map((wave) => wave.startWaveId)).toEqual([WAVE_1]);
  });

  it('RI22 — sans provider, avec assez de Plans : base Plan', () => {
    const result = calculateRaceIntelligence(
      buildInput({ participants: 60, withPlan: () => true, wave: () => WAVE_1 }),
    );
    expect(result.peloton?.basis).toBe('plan');
    expect(result.waveSummaries[0]?.basis).toBe('plan');
  });

  it('une base trop peu couverte n’est pas utilisée', () => {
    // 10 ITRA sur 60 = 17 % < 30 % : pas de base provider ; pas de Plans non plus.
    const result = calculateRaceIntelligence(
      buildInput({
        participants: 60,
        wave: () => WAVE_1,
        itra: (index) => (index < 10 ? 600 + index : null),
      }),
    );
    expect(result.peloton?.basis).toBeNull();
    expect(result.readiness.peloton).toBe(false);
    expect(result.status).toBe('insufficient');
  });
});

describe('barrières', () => {
  const base = { participants: 200, withPlan: (index: number) => index % 2 === 0 };

  function withBasis(basis: 'arrival' | 'departure') {
    const input = buildInput(base);
    return calculateRaceIntelligence({
      ...input,
      race: { ...RACE, cutoffs: RACE.cutoffs.map((cutoff) => ({ ...cutoff, basis })) },
    }).cutoffSummaries[0]!;
  }

  it('RI23, RI24 — arrivée et départ donnent des marges différentes ; le départ est plus serré', () => {
    const arrival = withBasis('arrival');
    const departure = withBasis('departure');
    expect(arrival.basis).toBe('arrival');
    expect(departure.basis).toBe('departure');
    const low = (summary: typeof arrival) =>
      summary.marginBuckets.critical.expectedPct + summary.marginBuckets.beyond.expectedPct;
    expect(low(departure)).toBeGreaterThan(low(arrival));
  });

  it('RI25 — la vague partie plus tard est plus près de la barrière', () => {
    const summary = withBasis('departure');
    const first = summary.waveBreakdown[WAVE_1]!;
    const second = summary.waveBreakdown[WAVE_2]!;
    expect(second.lowMarginPct).toBeGreaterThan(first.lowMarginPct);
  });

  it('RI26 — au-delà se nomme « beyond », jamais un abandon', () => {
    const summary = withBasis('departure');
    expect(Object.keys(summary.marginBuckets)).toEqual([
      'comfortable',
      'watch',
      'critical',
      'beyond',
    ]);
    expect(JSON.stringify(summary).toLowerCase()).not.toMatch(/dnf|risk|risque|abandon/u);
    const shares =
      summary.marginBuckets.comfortable.expectedPct +
      summary.marginBuckets.watch.expectedPct +
      summary.marginBuckets.critical.expectedPct +
      summary.marginBuckets.beyond.expectedPct;
    expect(shares).toBeCloseTo(100, 1);
  });

  it('les seuils de sensibilité suivent la config beta.1', () => {
    expect(sensitivityOf(0.05, 0, config)).toBe('normal');
    expect(sensitivityOf(0.1, 0, config)).toBe('watch');
    expect(sensitivityOf(0.25, 0, config)).toBe('high');
    expect(sensitivityOf(0.12, 0.1, config)).toBe('high');
  });

  it('une barrière sur un point sans ancres est indisponible, pas inventée', () => {
    const input = buildInput(base);
    const result = calculateRaceIntelligence({
      ...input,
      planAnchors: input.planAnchors.map((plan) => ({
        ...plan,
        waypoints: plan.waypoints.filter((point) => point.raceWaypointId !== 'wp-cut'),
      })),
    });
    expect(result.cutoffSummaries).toEqual([]);
    expect(result.issues.map((issue) => issue.code)).toContain('RI_CUTOFF_UNAVAILABLE');
  });
});
