import type { OrganizerBriefContent, OrganizerBriefIntelligence } from '@pluka/domain';
import { describe, expect, it } from 'vitest';

import { briefPresentation, daysToStart, updatedLine } from '@/lib/organizer-brief';

/**
 * Mise en forme du Brief organisateur — 00_PRODUCT_SPEC §27 ;
 * 06_DESIGN_SYSTEM §126 ; AC-BRIEF-02 ; décisions du 2026-12-05.
 */

const CONTENT: OrganizerBriefContent = {
  version: 1,
  eventName: 'Les 9 clochers',
  editionYear: 2027,
  timezone: 'Europe/Paris',
  firstStartAt: '2027-10-10T05:00:00Z',
  lastStartAt: '2027-10-10T05:20:00Z',
  races: [
    {
      name: 'Les 9 clochers',
      startAt: '2027-10-10T05:20:00Z',
      info: { cutoffs: false, aidStations: true, equipment: true },
      conflicts: 1,
      toCheck: 2,
      registered: 48,
      activated: 12,
      waves: 2,
      activeNotices: 1,
    },
    {
      name: 'Les 2 clochers',
      startAt: '2027-10-10T05:00:00Z',
      info: { cutoffs: true, aidStations: true, equipment: true },
      conflicts: 0,
      toCheck: 0,
      registered: 0,
      activated: 0,
      waves: 0,
      activeNotices: 0,
    },
  ],
  changes: [
    {
      kind: 'notice',
      raceName: 'Les 9 clochers',
      noticeType: 'route_change',
      severity: 'important',
      title: 'Déviation au col',
      at: '2027-10-01T08:00:00Z',
    },
    { kind: 'fact', raceName: 'Les 9 clochers', category: 'cutoff', at: '2027-09-30T08:00:00Z' },
  ],
  community: { topics: 5, topicsThisWeek: 2, topCategory: 'logistics' },
};

const at = (iso: string) => new Date(iso);

const RI_OFF = { intelligenceEnabled: false, weatherEnabled: false } as const;

describe('l’échéance', () => {
  it('compte les jours calendaires dans le fuseau de la course', () => {
    // 23 h 30 à Paris la veille : déjà J-1, pas J-2.
    expect(daysToStart(CONTENT, at('2027-10-08T21:30:00Z'))).toBe(2);
    expect(daysToStart(CONTENT, at('2027-10-08T22:30:00Z'))).toBe(1);
  });

  it('J-x, Jour J, course passée ; l’alerte des trois derniers jours', () => {
    expect(
      briefPresentation(CONTENT, at('2027-09-10T10:00:00Z'), { ...RI_OFF, communityEnabled: true }),
    ).toMatchObject({ stage: 'J-30', urgent: null });
    expect(
      briefPresentation(CONTENT, at('2027-10-07T10:00:00Z'), { ...RI_OFF, communityEnabled: true })
        .urgent,
    ).toContain('J-3');
    expect(
      briefPresentation(CONTENT, at('2027-10-10T10:00:00Z'), { ...RI_OFF, communityEnabled: true })
        .stage,
    ).toBe('Jour J');
    expect(
      briefPresentation(CONTENT, at('2027-10-12T10:00:00Z'), { ...RI_OFF, communityEnabled: true })
        .stage,
    ).toBe('Course passée');
  });
});

describe('le contenu', () => {
  const brief = briefPresentation(CONTENT, at('2027-10-02T10:00:00Z'), {
    ...RI_OFF,
    communityEnabled: true,
  });

  it('les conclusions d’abord, trois au plus, la contradiction en tête', () => {
    expect(brief.takeaways).toHaveLength(3);
    expect(brief.takeaways[0]).toBe(
      '1 contradiction reste à trancher dans les informations de course.',
    );
    expect(brief.takeaways[1]).toBe('À compléter : barrières horaires (1 épreuve).');
    expect(brief.takeaways[2]).toBe('12 participants ont activé PLUKA, sur 48 inscrits.');
  });

  it('une ligne par épreuve, sans rien d’individuel', () => {
    const course = brief.sections.find((section) => section.key === 'course');
    expect(course?.lines).toEqual([
      'Les 9 clochers : à compléter — barrières horaires · 1 contradiction · 2 informations à vérifier · 1 avis officiel en cours',
      'Les 2 clochers : informations principales publiées',
    ]);
    const participants = brief.sections.find((section) => section.key === 'participants');
    expect(participants?.lines).toEqual([
      'Les 9 clochers : 48 inscrits, 12 ont activé PLUKA, 2 vagues de départ.',
      'Les 2 clochers : aucun inscrit importé.',
    ]);
  });

  it('les changements officiels récents, datés dans le fuseau de la course', () => {
    const changes = brief.sections.find((section) => section.key === 'changes');
    expect(changes?.lines).toEqual([
      '1 oct. · Les 9 clochers · Avis important : Déviation au col',
      '30 sept. · Les 9 clochers · Mise à jour : Barrières horaires',
    ]);
  });

  it('la Communauté seulement quand elle est ouverte', () => {
    expect(brief.sections.map((section) => section.key)).toContain('community');
    const closed = briefPresentation(CONTENT, at('2027-10-02T10:00:00Z'), {
      ...RI_OFF,
      communityEnabled: false,
    });
    expect(closed.sections.map((section) => section.key)).not.toContain('community');
  });

  it('sans analyse Race Intelligence : ni peloton, ni flux, ni Conditions', () => {
    expect(brief.sections.map((section) => section.title)).toEqual([
      'Course',
      'Participants',
      'Changements récents',
      'Communauté',
    ]);
  });

  it('aucun activé se dit en mots, pas « 0 »', () => {
    const none = briefPresentation(
      { ...CONTENT, races: [{ ...CONTENT.races[0]!, activated: 0, waves: 0 }] },
      at('2027-10-02T10:00:00Z'),
      { ...RI_OFF, communityEnabled: false },
    );
    expect(none.sections.find((section) => section.key === 'participants')?.lines).toEqual([
      'Les 9 clochers : 48 inscrits, aucun n’a encore activé PLUKA.',
    ]);
  });

  it('dit l’heure de mise à jour dans le fuseau de la course', () => {
    expect(updatedLine('2027-10-02T09:29:00Z', 'Europe/Paris')).toBe(
      'Mis à jour le 2 oct. à 11:29',
    );
  });
});

/**
 * RI16 — Race Intelligence dans le Brief : 00_PRODUCT_SPEC §27.1, §27.2 ;
 * RACE_INTELLIGENCE §117 à §119, RI35. Données SIMULÉES, déjà masquées comme
 * la base les rend (0134).
 */
describe('RI16 — l’analyse dans le Brief', () => {
  const INTELLIGENCE: OrganizerBriefIntelligence = {
    completedAt: '2027-10-02T06:00:00Z',
    mode: 'beta',
    coveragePct: 62,
    coverageLabel: 'good',
    participantCount: 48,
    planCount: 20,
    peloton: { basis: 'itra', usableCount: 30, dispersionLabel: 'medium' },
    observations: [
      {
        code: 'cutoff_watch',
        attention: 'verify',
        entityType: 'cutoff',
        entityId: 'c1',
        metrics: { lowMarginPct: 18 },
      },
      // Une vague sous 10 : la base l'a déjà retirée, la phrase se tait.
      {
        code: 'wave_dispersion_high',
        attention: 'know',
        entityType: 'wave',
        entityId: 'w-small',
        metrics: {},
      },
      {
        code: 'waypoint_peak',
        attention: 'know',
        entityType: 'waypoint',
        entityId: 'p2',
        metrics: {
          peakStart: '2027-10-10T09:40:00Z',
          peakEnd: '2027-10-10T10:20:00Z',
          peakLower: 30,
          peakUpper: 45,
        },
      },
      {
        code: 'weather_exposure',
        attention: 'know',
        entityType: 'weather',
        entityId: 'p2',
        metrics: { startDatetime: '2027-10-10T17:30:00Z' },
      },
    ],
    waves: [],
    flows: [
      flow('p1', 'Ravito 1', 40),
      flow('p2', 'Col', 45),
      flow('p3', 'Refuge', 20),
      flow('p4', 'Arrivée', 30),
    ],
    cutoffs: [
      {
        raceCutoffId: 'c1',
        waypointName: 'Refuge',
        cutoffDatetime: '2027-10-10T16:00:00Z',
        sensitivity: 'watch',
      },
    ],
    weather: [
      {
        raceWaypointId: 'p2',
        name: 'Col',
        conditionType: 'night',
        startDatetime: '2027-10-10T17:30:00Z',
        endDatetime: '2027-10-11T05:00:00Z',
        expectedExposedPct: 40.5,
        lowerExposedCount: 15,
        upperExposedCount: 22,
        modeledParticipantCount: 48,
        summary: {
          temperatureMinC: 3,
          temperatureMaxC: 6,
          apparentTemperatureMinC: -1,
          windMaxKmh: 25,
          gustMaxKmh: 40,
          precipitationMm: 0,
          precipitationProbabilityMaxPct: 10,
          hours: 11,
        },
        providerUpdatedAt: '2027-10-02T04:00:00Z',
      },
    ],
    weatherSegments: [
      {
        raceSegmentId: 's2',
        fromName: 'Col',
        toName: 'Refuge',
        conditionType: 'night',
        startDatetime: '2027-10-10T17:35:00Z',
        endDatetime: '2027-10-11T04:55:00Z',
        expectedExposedPct: 62.4,
        lowerExposedCount: 26,
        upperExposedCount: 34,
        modeledParticipantCount: 48,
        summary: {
          temperatureMinC: 1,
          temperatureMaxC: 6,
          apparentTemperatureMinC: -3,
          windMaxKmh: 30,
          gustMaxKmh: 45,
          precipitationMm: 0,
          precipitationProbabilityMaxPct: 10,
          hours: 11,
        },
        providerUpdatedAt: '2027-10-02T03:00:00Z',
      },
    ],
  };

  function flow(raceWaypointId: string, name: string, peak: number) {
    return {
      raceWaypointId,
      name,
      summary: {
        firstFlowAt: '2027-10-10T08:00:00Z',
        coreStartAt: '2027-10-10T09:00:00Z',
        coreEndAt: '2027-10-10T11:00:00Z',
        mainEndAt: '2027-10-10T12:00:00Z',
        peakStart: '2027-10-10T09:40:00Z',
        peakEnd: '2027-10-10T10:20:00Z',
        peakExpectedCount: peak,
        peakLower: peak - 10,
        peakUpper: peak + 5,
      },
    };
  }

  const ANALYSED: OrganizerBriefContent = {
    ...CONTENT,
    races: [{ ...CONTENT.races[0]!, intelligence: INTELLIGENCE }, CONTENT.races[1]!],
  };
  const ON = { communityEnabled: true, intelligenceEnabled: true, weatherEnabled: true } as const;
  const J8 = at('2027-10-02T10:00:00Z');
  const section = (brief: ReturnType<typeof briefPresentation>, key: string) =>
    brief.sections.find((item) => item.key === key)?.lines ?? [];

  it('flag coupé : rien de l’analyse, ni section ni conclusion', () => {
    const off = briefPresentation(ANALYSED, J8, { ...RI_OFF, communityEnabled: true });
    expect(off).toEqual(briefPresentation(CONTENT, J8, { ...RI_OFF, communityEnabled: true }));
  });

  it('les sections suivent §27.1 : peloton et passages, puis Conditions', () => {
    expect(briefPresentation(ANALYSED, J8, ON).sections.map((item) => item.title)).toEqual([
      'Course',
      'Participants',
      'Peloton et passages',
      'Conditions',
      'Changements récents',
      'Communauté',
    ]);
  });

  it('la prévision datée, sa couverture, le peloton, les trois principaux flux', () => {
    const lines = section(briefPresentation(ANALYSED, J8, ON), 'intelligence');
    expect(lines[0]).toMatch(
      /^Les 9 clochers — Prévision PLUKA · version bêta du 2 octobre .*08:00 : 62 % des 48 participants disposent d’un signal exploitable \(couverture bonne\)\.$/u,
    );
    expect(lines[1]).toBe(
      'Les 9 clochers — Peloton intermédiaire, d’après indice ITRA de 30 participants.',
    );
    // Les trois plus forts pics, dans l'ordre du parcours ; le Refuge (20) n'y est pas.
    expect(lines.slice(2, 5)).toEqual([
      'Les 9 clochers — Ravito 1 : cœur du peloton 11:00 – 13:00, pic attendu 11:40 – 12:20 (30 à 45 passages).',
      'Les 9 clochers — Col : cœur du peloton 11:00 – 13:00, pic attendu 11:40 – 12:20 (35 à 50 passages).',
      'Les 9 clochers — Arrivée : cœur du peloton 11:00 – 13:00, pic attendu 11:40 – 12:20 (20 à 35 passages).',
    ]);
    expect(lines[5]).toBe(
      'Les 9 clochers — Barrière de Refuge à surveiller : dans le scénario actuel, environ 18 % du peloton y passerait avec moins de 30 min de marge, ou au-delà.',
    );
    expect(lines).toHaveLength(6);
  });

  it('§119 — des plages, jamais un chiffre précis à la minute', () => {
    const text = JSON.stringify(briefPresentation(ANALYSED, J8, ON));
    expect(text).not.toMatch(/DNF|abandon|risque|précisément/iu);
  });

  it('à partir de J-30, la barrière passe dans « À retenir », après la contradiction', () => {
    expect(briefPresentation(ANALYSED, J8, ON).takeaways).toEqual([
      '1 contradiction reste à trancher dans les informations de course.',
      'Les 9 clochers — Barrière de Refuge à surveiller : dans le scénario actuel, environ 18 % du peloton y passerait avec moins de 30 min de marge, ou au-delà.',
      'À compléter : barrières horaires (1 épreuve).',
    ]);
  });

  it('avant J-30, « À retenir » reste aux informations et aux participants (§27.2)', () => {
    const early = briefPresentation(ANALYSED, at('2027-08-11T10:00:00Z'), ON);
    expect(early.takeaways.join(' ')).not.toContain('Barrière');
    expect(section(early, 'intelligence').length).toBeGreaterThan(0);
  });

  it('RI15 — la nuit, sa part du peloton, ses faits et leur âge ; la décision reste à l’organisation', () => {
    const lines = section(briefPresentation(ANALYSED, J8, ON), 'conditions');
    expect(lines).toEqual([
      'Les 9 clochers — Nuit à Col, 19:30 – 07:00 (J+1) : environ 41 % du peloton, entre 15 et 22 des 48 participants. De 3 à 6 °C · Ressenti jusqu’à -1 °C · Vent jusqu’à 25 km/h, rafales 40 km/h · Pluie : 0 mm (probabilité jusqu’à 10 %). Prévision du 2 octobre.',
      'Une information : la décision reste celle de l’organisation.',
    ]);
  });

  it('§88 — flag tronçon allumé : la nuit entre deux points, après les points', () => {
    const lines = section(
      briefPresentation(ANALYSED, J8, { ...ON, weatherSegmentsEnabled: true }),
      'conditions',
    );
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('Nuit à Col');
    expect(lines[1]).toBe(
      'Les 9 clochers — Nuit entre Col et Refuge, 19:35 – 06:55 (J+1) : environ 62 % du peloton sur ce tronçon à un moment de la nuit, entre 26 et 34 des 48 participants. De 1 à 6 °C · Ressenti jusqu’à -3 °C · Vent jusqu’à 30 km/h, rafales 45 km/h · Pluie : 0 mm (probabilité jusqu’à 10 %). Prévision aux deux points du 2 octobre.',
    );
    expect(lines[2]).toBe('Une information : la décision reste celle de l’organisation.');
  });

  it('§88 — flag tronçon coupé, ou météo coupée : aucun tronçon', () => {
    expect(JSON.stringify(briefPresentation(ANALYSED, J8, ON))).not.toContain('Nuit entre');
    expect(
      JSON.stringify(
        briefPresentation(ANALYSED, J8, {
          ...ON,
          weatherEnabled: false,
          weatherSegmentsEnabled: true,
        }),
      ),
    ).not.toContain('Nuit entre');
  });

  it('flag météo coupé : ni Conditions, ni nuit dans les conclusions', () => {
    const dry = briefPresentation(ANALYSED, J8, { ...ON, weatherEnabled: false });
    expect(section(dry, 'conditions')).toEqual([]);
    expect(JSON.stringify(dry)).not.toContain('Nuit');
  });

  it('AC-BRIEF-08 — sans flux, le Brief reste utile et dit pourquoi', () => {
    const waiting: OrganizerBriefIntelligence = {
      ...INTELLIGENCE,
      peloton: null,
      flows: [],
      cutoffs: [],
      weather: [],
      weatherSegments: [],
      observations: [
        {
          code: 'flows_unavailable',
          attention: 'know',
          entityType: 'race',
          entityId: null,
          metrics: { planAnchorCount: 2, minPlanAnchors: 30, minPlanAnchorCoveragePct: 10 },
        },
      ],
    };
    const brief = briefPresentation(
      { ...CONTENT, races: [{ ...CONTENT.races[0]!, intelligence: waiting }] },
      J8,
      ON,
    );
    expect(section(brief, 'intelligence')[1]).toBe(
      'Pas encore assez de Plans PLUKA pour estimer les passages : 2 pour 30 nécessaires, et au moins 10 % des participants.',
    );
    expect(section(brief, 'course').length).toBe(1);
    expect(section(brief, 'conditions')).toEqual([]);
  });
});

describe('les sujets participants (0141)', () => {
  const WITH_QUESTIONS: OrganizerBriefContent = {
    ...CONTENT,
    races: CONTENT.races.map((race, index) =>
      index === 0
        ? {
            ...race,
            questions: {
              themes: [
                { theme: 'transport', participantCount: 14 },
                { theme: 'equipment', participantCount: 11 },
              ],
              missing: [{ theme: 'transport', participantCount: 14 }],
            },
          }
        : race,
    ),
  };

  it('une section dit les thèmes demandés et ceux sans réponse publiée', () => {
    const brief = briefPresentation(WITH_QUESTIONS, at('2027-09-01T08:00:00Z'), {
      communityEnabled: false,
      ...RI_OFF,
    });
    const section = brief.sections.find((item) => item.key === 'questions');
    expect(section?.title).toBe('Sujets participants');
    expect(section?.lines).toEqual([
      'Les 9 clochers — Sujets les plus demandés à PLUKA ces 7 derniers jours : Transport (14 participants) et Matériel obligatoire (11 participants).',
      'Les 9 clochers — Transport : 14 participants n’ont pas trouvé de réponse publiée.',
    ]);
  });

  it('les manques entrent dans « À retenir » à J-3, pas avant', () => {
    const early = briefPresentation(WITH_QUESTIONS, at('2027-09-01T08:00:00Z'), {
      communityEnabled: false,
      ...RI_OFF,
    });
    const late = briefPresentation(WITH_QUESTIONS, at('2027-10-07T08:00:00Z'), {
      communityEnabled: false,
      ...RI_OFF,
    });
    const line = 'Des participants ne trouvent pas de réponse publiée sur : transport.';
    expect(early.takeaways).not.toContain(line);
    expect(late.takeaways[1]).toBe(line);
  });

  it('sans agrégat, pas de section', () => {
    const brief = briefPresentation(CONTENT, at('2027-09-01T08:00:00Z'), {
      communityEnabled: false,
      ...RI_OFF,
    });
    expect(brief.sections.map((item) => item.key)).not.toContain('questions');
  });
});
