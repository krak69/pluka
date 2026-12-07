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
