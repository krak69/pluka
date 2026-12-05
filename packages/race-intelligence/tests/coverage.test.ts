import { describe, expect, it } from 'vitest';

import {
  RACE_INTELLIGENCE_BETA_1,
  calculateRaceIntelligence,
  coverageLabelOf,
} from '../src/index.js';
import { buildInput } from './fixtures/race.js';

/** RACE_INTELLIGENCE §49 à §51, §157 — RI01 à RI03. */

describe('couverture', () => {
  it('RI01 — aucun participant : insuffisant, RI_NO_PARTICIPANTS', () => {
    const result = calculateRaceIntelligence(buildInput({ participants: 0 }));
    expect(result.status).toBe('insufficient');
    expect(result.issues.map((issue) => issue.code)).toEqual(['RI_NO_PARTICIPANTS']);
    expect(result.waypointFlows).toEqual([]);
  });

  it('sous 10 participants : aucune sortie, pas même la couverture (§106)', () => {
    const result = calculateRaceIntelligence(
      buildInput({ participants: 9, withPlan: () => true, itra: () => 600 }),
    );
    expect(result.status).toBe('insufficient');
    expect(result.issues.map((issue) => issue.code)).toEqual(['RI_PRIVACY_GROUP_TOO_SMALL']);
    expect(result.coverage.planCount).toBe(0);
    expect(result.peloton).toBeNull();
    expect(result.members).toEqual([]);
  });

  it('RI02 — 1 000 participants, 300 Plans, 500 signaux : 800 utilisables, 80 %, 200 génériques', () => {
    const result = calculateRaceIntelligence(
      buildInput({
        participants: 1000,
        withPlan: (index) => index % 10 < 3,
        // Les 500 sans Plan d'indice pair dans le groupe sans Plan ont un ITRA.
        itra: (index) => (index % 10 >= 3 && index % 10 < 8 ? 900 - (index % 500) : null),
      }),
    );
    expect(result.coverage).toMatchObject({
      participantCount: 1000,
      planCount: 300,
      performanceCount: 500,
      usableSignalCount: 800,
      coveragePct: 80,
      genericCount: 200,
      coverageLabel: 'good',
    });
    expect(result.inputSnapshot.genericEstimateCount).toBe(200);
    expect(result.readiness.flows).toBe(true);
  });

  it('RI03 — des signaux mais pas assez de Plans : peloton possible, aucun flux, aucun chrono', () => {
    const result = calculateRaceIntelligence(
      buildInput({
        participants: 200,
        withPlan: (index) => index < 5,
        itra: (index) => 800 - index,
      }),
    );
    expect(result.readiness.flows).toBe(false);
    expect(result.readiness.peloton).toBe(true);
    expect(result.peloton?.basis).toBe('itra');
    expect(result.waypointFlows).toEqual([]);
    expect(result.cutoffSummaries).toEqual([]);
    expect(result.issues.map((issue) => issue.code)).toEqual(
      expect.arrayContaining(['RI_PLAN_ANCHORS_INSUFFICIENT', 'RI_FLOW_UNAVAILABLE']),
    );
    expect(result.observations[0]?.code).toBe('flows_unavailable');
  });

  it('les seuils de libellé viennent de la config versionnée', () => {
    expect(coverageLabelOf(24.99, RACE_INTELLIGENCE_BETA_1)).toBe('limited');
    expect(coverageLabelOf(25, RACE_INTELLIGENCE_BETA_1)).toBe('partial');
    expect(coverageLabelOf(50, RACE_INTELLIGENCE_BETA_1)).toBe('good');
  });

  it('le seuil d’ancrage tient compte du total et de la part', () => {
    // 30 Plans sur 400 = 7,5 % < 10 % : pas de flux.
    const result = calculateRaceIntelligence(
      buildInput({ participants: 400, withPlan: (index) => index < 30 }),
    );
    expect(result.readiness.flows).toBe(false);
    // 30 Plans sur 200 = 15 % : flux.
    const enough = calculateRaceIntelligence(
      buildInput({ participants: 200, withPlan: (index) => index < 30 }),
    );
    expect(enough.readiness.flows).toBe(true);
  });

  it('la météo n’est jamais calculée en beta.1 (RI15 non livré)', () => {
    const result = calculateRaceIntelligence(
      buildInput({ participants: 200, withPlan: (index) => index % 2 === 0 }),
    );
    expect(result.readiness.weatherExposure).toBe(false);
    expect(Object.keys(result)).not.toContain('weatherExposures');
  });
});
