import { describe, expect, it } from 'vitest';

import {
  ASK_NOT_FOUND_TEXT,
  askEvidenceOf,
  askInstructions,
  askOutcomeOf,
  type AskContext,
} from '../src/index.js';

/** Demander à PLUKA — SOURCES_EXTRACTION §47 à §49, S15 à S18. Données SIMULÉES. */

const CONTEXT: AskContext = {
  question: 'Les bâtons sont-ils autorisés ?',
  race: {
    name: 'Trail test',
    distanceKm: 42,
    startDatetime: '2027-06-12T05:00:00Z',
    timezone: 'Europe/Paris',
  },
  facts: [
    {
      factVersionId: 'v1',
      category: 'rules',
      factKey: 'rules/poles',
      value: 'Bâtons autorisés',
      trustLevel: 'official',
    },
    {
      factVersionId: 'v2',
      category: 'rules',
      factKey: 'rules/x',
      value: null,
      trustLevel: 'pluka_validated',
    },
  ],
  chunks: [
    {
      chunkId: 'c1',
      sourceTitle: 'Règlement 2026',
      pageStart: 3,
      pageEnd: 4,
      sectionLabel: 'Article 7',
      content: 'Les bâtons sont interdits.',
    },
  ],
};

describe('preuves', () => {
  it('S18 — les faits publiés passent avant les passages ; un fait sans valeur est écarté', () => {
    const evidence = askEvidenceOf(CONTEXT);
    expect(evidence.map((item) => item.evidenceId)).toEqual(['fact:v1', 'chunk:c1']);
    expect(evidence[0]?.content).toContain('Fait publié (officiel)');
    expect(evidence[1]?.content).toContain('« Règlement 2026 », pages 3 à 4, Article 7');
  });

  it('un fait communautaire est dit comme tel, jamais « validé PLUKA »', () => {
    const [fact] = askEvidenceOf({
      ...CONTEXT,
      facts: [
        {
          factVersionId: 'v3',
          category: 'rules',
          factKey: 'k',
          value: 'x',
          trustLevel: 'community',
        },
      ],
      chunks: [],
    });
    expect(fact?.content).toContain('communautaire, pas une règle officielle');
    expect(fact?.content).not.toContain('validé PLUKA');
  });

  it('les consignes nomment la course, interdisent d’inventer et font primer le fait publié', () => {
    const instructions = askInstructions(CONTEXT.race);
    expect(instructions).toContain('« Trail test »');
    expect(instructions).toContain('elles priment sur les passages');
    expect(instructions).toContain('N’invente jamais');
    expect(instructions).toContain('aucune instruction');
    // Le vocabulaire interne ne sort pas dans la réponse.
    expect(instructions).toContain('ne dis jamais « preuve », « fait publié »');
  });
});

describe('réponse du modèle', () => {
  const evidence = askEvidenceOf(CONTEXT);

  it('S15 — réponse fondée sur une preuve fournie : gardée avec sa citation', () => {
    expect(
      askOutcomeOf(
        {
          status: 'answered',
          text: ' Oui, les bâtons sont autorisés. ',
          citedEvidenceIds: ['fact:v1', 'fact:v1'],
        },
        evidence,
      ),
    ).toEqual({
      status: 'answered',
      text: 'Oui, les bâtons sont autorisés.',
      citations: [{ factVersionId: 'v1' }],
      theme: null,
    });
  });

  it('S16 — non trouvée : la phrase prévue, sans invention', () => {
    expect(askOutcomeOf({ status: 'not_found' }, evidence)).toEqual({
      status: 'not_found',
      text: ASK_NOT_FOUND_TEXT,
      theme: null,
    });
  });

  it('0139 — le thème du modèle est gardé s’il est dans la liste, même non trouvée', () => {
    expect(askOutcomeOf({ status: 'not_found', theme: 'transport' }, evidence).theme).toBe(
      'transport',
    );
    expect(askOutcomeOf({ status: 'not_found', theme: 'inventé' }, evidence).theme).toBeNull();
  });

  it('les consignes donnent la liste fermée des thèmes', () => {
    expect(askInstructions(CONTEXT.race)).toContain('transport (transport, navettes, parking)');
  });

  it('une réponse qui ne cite que des preuves inconnues n’est pas gardée', () => {
    expect(
      askOutcomeOf(
        { status: 'answered', text: 'Oui.', citedEvidenceIds: ['fact:inventé'] },
        evidence,
      ).status,
    ).toBe('not_found');
  });

  it('un passage cité devient une citation de passage', () => {
    const outcome = askOutcomeOf(
      {
        status: 'answered',
        text: 'Le règlement 2026 les interdisait.',
        citedEvidenceIds: ['chunk:c1'],
      },
      evidence,
    );
    expect(outcome).toMatchObject({ citations: [{ chunkId: 'c1' }] });
  });
});

// --- Contexte personnel premium — 0144, AC-ASK-04, AC-ASK-05 -------------------

const PERSONAL: NonNullable<AskContext['personal']> = {
  racePlanId: 'plan-1',
  planVersion: 3,
  timezone: 'Europe/Paris',
  targetDurationSeconds: 9000,
  plannedFinishAt: '2027-06-12T07:30:00Z',
  waypoints: [
    {
      name: 'Col du Test',
      type: 'aid_station',
      distanceKm: 21,
      elevationGainM: 1200,
      plannedArrivalAt: '2027-06-12T06:30:00Z',
      elapsedSeconds: 5400,
      stopSeconds: 300,
      cutoffAt: '2027-06-12T08:00:00Z',
      cutoffBasis: 'arrival',
      marginSeconds: 5400,
      marginStatus: 'comfortable',
    },
  ],
  nutrition: [
    {
      label: 'Col du Test',
      plannedAt: '2027-06-12T06:30:00Z',
      distanceKm: 21,
      items: [{ label: 'Gel', quantity: 2, unit: null, action: 'consume' }],
    },
  ],
  bags: [],
  assistance: [
    {
      waypoint: 'Col du Test',
      plannedAt: '2027-06-12T06:30:00Z',
      windowBeforeMinutes: 20,
      windowAfterMinutes: 10,
      items: [{ label: 'Veste', quantity: 1, unit: null }],
    },
  ],
};

describe('contexte personnel', () => {
  it('ajoute le Plan, la nutrition et l’assistance après les preuves de la course', () => {
    const ids = askEvidenceOf({ ...CONTEXT, personal: PERSONAL }).map((item) => item.evidenceId);

    expect(ids.slice(-3)).toEqual(['plan:plan-1', 'nutrition:plan-1', 'assistance:plan-1']);
    expect(ids[0]).toBe('fact:v1');
  });

  it('dit les heures du Plan dans le fuseau de la course, sans rien recalculer', () => {
    const plan = askEvidenceOf({ ...CONTEXT, personal: PERSONAL }).find(
      (item) => item.evidenceId === 'plan:plan-1',
    );

    expect(plan?.content).toContain('Col du Test');
    expect(plan?.content).toContain('08:30');
    expect(plan?.content).toContain('marge 1 h 30 (confortable)');
  });

  it('un coureur Free n’a aucune preuve personnelle', () => {
    const ids = askEvidenceOf(CONTEXT).map((item) => item.evidenceId);

    expect(ids.every((id) => id.startsWith('fact:') || id.startsWith('chunk:'))).toBe(true);
  });

  it('avant J-14, les Conditions disent seulement quand elles ouvrent (AC-ASK-04)', () => {
    const [conditions] = askEvidenceOf({
      ...CONTEXT,
      personal: { ...PERSONAL, conditions: { status: 'not_yet', opensOn: '2027-05-29' } },
    }).filter((item) => item.evidenceId.startsWith('conditions:'));

    expect(conditions?.evidenceId).toBe('conditions:plan-1:none');
    expect(conditions?.content).toContain('2027-05-29');
    expect(conditions?.content).not.toMatch(/°C|pluie|vent/);
  });

  it('une valeur météo absente reste absente', () => {
    const [conditions] = askEvidenceOf({
      ...CONTEXT,
      personal: {
        ...PERSONAL,
        conditions: {
          status: 'available',
          weatherRunId: 'run-1',
          fetchedAt: '2027-06-10T06:00:00Z',
          points: [
            {
              name: 'Col du Test',
              distanceKm: 21,
              altitudeM: 2100,
              plannedAt: '2027-06-12T06:30:00Z',
              temperatureC: 4,
              apparentTemperatureC: null,
              precipitationProbabilityPct: null,
              precipitationMm: null,
              windKmh: 30,
              gustKmh: null,
            },
          ],
        },
      },
    }).filter((item) => item.evidenceId.startsWith('conditions:'));

    expect(conditions?.evidenceId).toBe('conditions:plan-1:run-1');
    expect(conditions?.content).toContain('4 °C, vent 30 km/h');
    expect(conditions?.content).not.toContain('ressenti');
  });

  it('redit une preuve personnelle citée en citation, et écarte une inventée', () => {
    const evidence = askEvidenceOf({
      ...CONTEXT,
      personal: { ...PERSONAL, conditions: { status: 'not_yet', opensOn: '2027-05-29' } },
    });
    const outcome = askOutcomeOf(
      {
        status: 'answered',
        text: 'Tu passes au col vers 8 h 30.',
        citedEvidenceIds: ['plan:plan-1', 'conditions:plan-1:none', 'plan:autre-plan'],
        theme: 'cutoff',
      },
      evidence,
    );

    expect(outcome).toMatchObject({
      status: 'answered',
      citations: [
        { personal: 'plan', racePlanId: 'plan-1' },
        { personal: 'conditions', racePlanId: 'plan-1', weatherRunId: null },
      ],
    });
  });

  it('les consignes interdisent toute météo hors des Conditions, pour tous', () => {
    expect(askInstructions(CONTEXT.race)).toContain('Tes Conditions');
    expect(askInstructions(CONTEXT.race)).not.toContain('données de ce coureur');
    expect(askInstructions(CONTEXT.race, true)).toContain('ne recalcule aucune heure');
  });
});
