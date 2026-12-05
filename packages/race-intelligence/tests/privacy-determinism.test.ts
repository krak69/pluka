import { describe, expect, it } from 'vitest';

import {
  RACE_INTELLIGENCE_BETA_1,
  applyRaceIntelligencePrivacyMask,
  calculateRaceIntelligence,
  computeRaceIntelligenceInputHash,
} from '../src/index.js';
import { buildInput, WAVE_1, WAVE_2 } from './fixtures/race.js';

/** RACE_INTELLIGENCE §52, §97, §98, §105 à §112, §127 — RI13, RI31 à RI40. */

const config = RACE_INTELLIGENCE_BETA_1;

const input = buildInput({
  participants: 240,
  withPlan: (index) => index % 3 === 0,
  itra: (index) => (index % 3 === 1 ? 900 - index : null),
  utmb: (index) => (index % 5 === 0 ? 700 - index : null),
  wave: (index) => (index < 8 ? WAVE_2 : WAVE_1),
});

describe('confidentialité', () => {
  const result = calculateRaceIntelligence(input);
  const safe = applyRaceIntelligencePrivacyMask(result, config);
  const json = JSON.stringify(safe);

  it('RI31 — aucun identifiant de participant, de Plan ou de signal dans le payload organisateur', () => {
    expect(json).not.toMatch(/pr-\d{4}|plan-\d{4}|itra-\d|utmb-\d/u);
    expect(json).not.toContain('participantRaceId');
    expect(json).not.toContain('members');
  });

  it('RI32 — le résumé d’entrée public n’a que des comptes', () => {
    expect(Object.keys(result.inputSnapshot).sort()).toEqual([
      'bucketMinutes',
      'genericEstimateCount',
      'participantCount',
      'performanceProviderCounts',
      'planAnchorCount',
      'planAnchorCoveragePct',
      'primaryProvider',
    ]);
  });

  it('§134 — ni médiane, ni quartiles, ni sommes brutes côté organisation', () => {
    expect(json).not.toMatch(/"median"|"q1"|"q3"|"iqr"|"dispersionMetric"|"expectedRaw"|"stats"/u);
  });

  it('RI34, P41 — une vague de 8 n’apparaît nulle part', () => {
    expect(safe.waveSummaries.map((wave) => wave.startWaveId)).toEqual([WAVE_1]);
    expect(json).not.toContain(WAVE_2);
  });

  it('aucun classement possible : rien n’est ordonné par participant', () => {
    expect(json).not.toMatch(/rank|leaderboard|percentile/iu);
  });

  it('le résultat interne garde les membres pour l’audit, et eux seuls', () => {
    expect(result.members).toHaveLength(240);
    expect(new Set(result.members.map((member) => member.signalType))).toEqual(
      new Set(['plan', 'performance', 'generic']),
    );
  });
});

describe('déterminisme', () => {
  it('RI36 — même snapshot, même résultat, même hash', () => {
    expect(calculateRaceIntelligence(input)).toEqual(calculateRaceIntelligence(input));
  });

  it('RI37 — l’ordre des participants, Plans et signaux ne change rien', () => {
    const shuffled = {
      ...input,
      participants: [...input.participants].reverse(),
      planAnchors: [...input.planAnchors].reverse(),
      performanceSignals: [...input.performanceSignals].reverse(),
    };
    expect(calculateRaceIntelligence(shuffled)).toEqual(calculateRaceIntelligence(input));
  });

  it('RI13 — un Plan modifié change le hash', () => {
    const changed = {
      ...input,
      planAnchors: input.planAnchors.map((plan, index) =>
        index === 0 ? { ...plan, planVersion: 2 } : plan,
      ),
    };
    expect(computeRaceIntelligenceInputHash(changed)).not.toBe(
      computeRaceIntelligenceInputHash(input),
    );
  });

  it('RI39 — production refusée sans config approuvée ni calibration', () => {
    const result = calculateRaceIntelligence({ ...input, mode: 'production' });
    expect(result.status).toBe('error');
    expect(result.issues.map((issue) => issue.code)).toEqual(['RI_PRODUCTION_NOT_APPROVED']);
    expect(result.waypointFlows).toEqual([]);
    const calibrated = calculateRaceIntelligence({
      ...input,
      mode: 'production',
      calibrationVersion: 'cal-1',
    });
    expect(calibrated.status).toBe('error');
  });

  it('RI40 — un run demo n’a pas le hash d’un run réel : rien ne se promeut', () => {
    expect(computeRaceIntelligenceInputHash({ ...input, mode: 'demo' })).not.toBe(
      computeRaceIntelligenceInputHash(input),
    );
  });

  it('le hash change avec la config, pas avec l’ordre', () => {
    const other = { ...config, configVersion: 'ri-config-beta.2' };
    expect(computeRaceIntelligenceInputHash({ ...input, config: other })).not.toBe(
      computeRaceIntelligenceInputHash(input),
    );
  });
});
