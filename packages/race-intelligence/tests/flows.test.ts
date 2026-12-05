import { describe, expect, it } from 'vitest';

import {
  RACE_INTELLIGENCE_BETA_1,
  calculateRaceIntelligence,
  halfWidthSeconds,
  triangularCdf,
  triangularMass,
} from '../src/index.js';
import { buildInput, WAVE_1, WAVE_2 } from './fixtures/race.js';

/** RACE_INTELLIGENCE §27 à §29, §42 à §66 — RI11, RI12, RI14 à RI19. */

const config = RACE_INTELLIGENCE_BETA_1;

describe('kernels', () => {
  it('RI11 — le kernel est centré, symétrique, de masse 1', () => {
    expect(triangularCdf(100, 100, 50)).toBeCloseTo(0.5, 12);
    expect(triangularCdf(40, 100, 50)).toBe(0);
    expect(triangularCdf(160, 100, 50)).toBe(1);
    expect(triangularMass(50, 100, 100, 50)).toBeCloseTo(triangularMass(100, 150, 100, 50), 12);
    expect(triangularMass(0, 1000, 100, 50)).toBeCloseTo(1, 12);
  });

  it('RI12 — l’incertitude d’un Plan croît avec l’écoulé, entre ses bornes', () => {
    const early = halfWidthSeconds(3600, config.uncertainty.plan);
    const late = halfWidthSeconds(36_000, config.uncertainty.plan);
    expect(late).toBeGreaterThanOrEqual(early);
    expect(halfWidthSeconds(0, config.uncertainty.plan)).toBe(600);
    expect(halfWidthSeconds(200_000, config.uncertainty.plan)).toBe(5400);
    // §41 : un signal mappé n'est jamais plus précis qu'un Plan.
    for (const elapsed of [0, 3600, 20_000, 80_000]) {
      expect(halfWidthSeconds(elapsed, config.uncertainty.performance)).toBeGreaterThanOrEqual(
        halfWidthSeconds(elapsed, config.uncertainty.plan),
      );
    }
  });
});

describe('flux', () => {
  const input = buildInput({
    participants: 300,
    withPlan: (index) => index % 3 === 0,
    itra: (index) => (index % 3 === 1 ? 900 - index : null),
  });
  const result = calculateRaceIntelligence(input);

  it('les flux ne portent que sur les points utiles, sans sommet ni départ', () => {
    expect(result.waypointFlows.map((flow) => flow.raceWaypointId)).toEqual([
      'wp-aid',
      'wp-cut',
      'wp-finish',
    ]);
  });

  it('RI14 — 100 génériques : contribution groupée, aucune heure individuelle', () => {
    const generic = result.members.filter((member) => member.signalType === 'generic');
    expect(generic).toHaveLength(100);
    for (const member of generic) {
      expect(Object.keys(member).sort()).toEqual([
        'participantRaceId',
        'performanceSignalId',
        'racePlanId',
        'signalType',
      ]);
    }
  });

  it('RI15 — cohorte de Plans insuffisante : aucun flux générique, pas de faux modèle', () => {
    const thin = calculateRaceIntelligence(
      buildInput({ participants: 300, withPlan: (index) => index < 20 }),
    );
    expect(thin.waypointFlows).toEqual([]);
    expect(thin.readiness.flows).toBe(false);
  });

  it('RI16 — générique par vague : la même forme, décalée par l’heure de la vague', () => {
    const anchors = (index: number) => index < 40;
    const inWave = (wave: string) =>
      calculateRaceIntelligence(
        buildInput({
          participants: 140,
          withPlan: anchors,
          wave: (index) => (anchors(index) ? WAVE_1 : wave),
        }),
      );
    const early = inWave(WAVE_1).waypointFlows.find((flow) => flow.raceWaypointId === 'wp-finish')!;
    const late = inWave(WAVE_2).waypointFlows.find((flow) => flow.raceWaypointId === 'wp-finish')!;
    expect(
      Date.parse(late.summary.mainEndAt) - Date.parse(early.summary.mainEndAt),
    ).toBeGreaterThan(10 * 60_000);
    expect(
      Date.parse(late.summary.mainEndAt) - Date.parse(early.summary.mainEndAt),
    ).toBeLessThanOrEqual(31 * 60_000);
  });

  it('RI17 — la somme avant arrondi vaut la population modélisée', () => {
    for (const flow of result.waypointFlows) {
      const total = flow.buckets.reduce((sum, bucket) => sum + bucket.expectedRaw, 0);
      expect(total).toBeCloseTo(300, 6);
      expect(flow.modeledCount).toBe(300);
    }
  });

  it('RI18 — le pic est la première tranche la plus chargée', () => {
    for (const flow of result.waypointFlows) {
      const max = Math.max(...flow.buckets.map((bucket) => bucket.expectedCount));
      const first = flow.buckets.find((bucket) => bucket.expectedCount === max)!;
      expect(flow.summary.peakStart).toBe(first.start);
      expect(flow.summary.peakExpectedCount).toBe(max);
    }
  });

  it('RI19 — 0 ≤ bas ≤ attendu ≤ haut ≤ N, tranches contiguës de 30 min', () => {
    for (const flow of result.waypointFlows) {
      let previous: number | null = null;
      for (const bucket of flow.buckets) {
        expect(bucket.lowerEstimate).toBeGreaterThanOrEqual(0);
        expect(bucket.lowerEstimate).toBeLessThanOrEqual(bucket.expectedCount);
        expect(bucket.expectedCount).toBeLessThanOrEqual(bucket.upperEstimate);
        expect(bucket.upperEstimate).toBeLessThanOrEqual(300);
        const start = Date.parse(bucket.start);
        if (previous !== null) expect(start - previous).toBe(30 * 60_000);
        previous = start;
      }
    }
  });

  it('les repères du flux sont ordonnés : premiers, cœur, fin principale', () => {
    for (const flow of result.waypointFlows) {
      const { firstFlowAt, coreStartAt, coreEndAt, mainEndAt } = flow.summary;
      expect(Date.parse(firstFlowAt)).toBeLessThanOrEqual(Date.parse(coreStartAt));
      expect(Date.parse(coreStartAt)).toBeLessThanOrEqual(Date.parse(coreEndAt));
      expect(Date.parse(coreEndAt)).toBeLessThanOrEqual(Date.parse(mainEndAt));
    }
  });

  it('les décompositions par vague ne gardent que les vagues d’au moins 10', () => {
    const lopsided = calculateRaceIntelligence(
      buildInput({
        participants: 200,
        withPlan: (index) => index % 2 === 0,
        wave: (index) => (index < 6 ? WAVE_2 : WAVE_1),
      }),
    );
    for (const flow of lopsided.waypointFlows) {
      for (const bucket of flow.buckets) {
        expect(Object.keys(bucket.waveBreakdown)).not.toContain(WAVE_2);
      }
    }
  });
});
