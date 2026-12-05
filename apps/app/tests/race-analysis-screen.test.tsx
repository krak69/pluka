import type { ReadyRaceIntelligence } from '@pluka/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { RaceAnalysisBody } from '@/components/race-analysis';

/**
 * L'écran Analyse, section Conditions — 00_PRODUCT_SPEC §33 ; RACE_INTELLIGENCE
 * §83 à §90, §156 (RI15). Données SIMULÉES.
 */

const START = '2027-06-12T16:00:00Z';
const TZ = 'Europe/Paris';

function analysis(
  weather: ReadyRaceIntelligence['weather'],
  weatherSegments: ReadyRaceIntelligence['weatherSegments'] = [],
): ReadyRaceIntelligence {
  return {
    state: 'ready',
    failedAt: null,
    run: {
      completedAt: '2027-06-05T08:00:00Z',
      mode: 'beta',
      algorithmVersion: 'race-intelligence-v1-beta.2',
      configVersion: 'ri-config-beta.2',
      calibrationVersion: null,
      coveragePct: 62,
      coverageLabel: 'good',
      participantCount: 200,
      usableSignalCount: 124,
      planCount: 50,
      genericCount: 76,
      readiness: { peloton: false, flows: true, cutoffs: false, weatherExposure: true },
      inputSnapshot: {
        performanceProviderCounts: { itra: 0, utmb: 0 },
        primaryProvider: null,
        bucketMinutes: 30,
      },
      peloton: null,
      observations: [],
    },
    waves: [],
    flows: [],
    cutoffs: [],
    weather,
    weatherSegments,
  };
}

const NIGHT: ReadyRaceIntelligence['weather'][number] = {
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
    temperatureMaxC: 6,
    apparentTemperatureMinC: -1,
    windMaxKmh: 25,
    gustMaxKmh: 40,
    precipitationMm: 0,
    precipitationProbabilityMaxPct: 10,
    hours: 9,
  },
  providerUpdatedAt: '2027-06-05T06:00:00Z',
  waves: [{ startWaveId: 'w2', name: 'Vague 2', expectedExposedPct: 70 }],
};

const SEGMENT: ReadyRaceIntelligence['weatherSegments'][number] = {
  raceSegmentId: 's1',
  fromName: 'Refuge',
  toName: 'Col',
  fromDistanceKm: 32,
  toDistanceKm: 41,
  conditionType: 'night',
  startDatetime: '2027-06-12T19:25:00Z',
  endDatetime: '2027-06-13T03:45:00Z',
  expectedExposedPct: 81.2,
  lowerExposedCount: 152,
  upperExposedCount: 172,
  modeledParticipantCount: 200,
  coveragePct: 62,
  summary: { ...NIGHT.summary, temperatureMinC: 1 },
  providerUpdatedAt: '2027-06-05T06:00:00Z',
  waves: [],
};

function render(
  weather: ReadyRaceIntelligence['weather'],
  window: Parameters<typeof RaceAnalysisBody>[0]['weatherWindow'],
  segments: {
    readonly list?: ReadyRaceIntelligence['weatherSegments'];
    readonly on?: boolean;
  } = {},
): string {
  return renderToStaticMarkup(
    <RaceAnalysisBody
      raceId="r1"
      analysis={analysis(weather, segments.list ?? [])}
      timezone={TZ}
      raceStart={START}
      weatherWindow={window}
      weatherSegments={segments.on ?? false}
    />,
  );
}

describe('Analyse — section Conditions', () => {
  it('flag coupé : la section n’existe pas', () => {
    expect(render([NIGHT], null)).not.toContain('Conditions');
  });

  it('avant J-14 : la date d’ouverture, aucune tendance', () => {
    const html = render([], { kind: 'not_yet', opensOn: '2027-05-29' });
    expect(html).toContain('à partir du samedi 29 mai, à J-14');
  });

  it('RI28 — la nuit au point, la part du peloton, les faits et leur âge', () => {
    const html = render([NIGHT], { kind: 'open' });
    expect(html).toContain('Nuit à Refuge');
    expect(html).toContain('21:20 – 05:50 (J+1)');
    expect(html).toContain('Environ 68 % du peloton');
    expect(html).toContain('entre 124 et 148 des 200 participants');
    expect(html).toContain('Vague 2 : 70 %');
    expect(html).toContain('rafales 40 km/h');
    expect(html).toContain('Prévision du 5 juin');
  });

  it('RI30 — aucune action proposée : la décision reste à l’organisation', () => {
    const html = render([NIGHT], { kind: 'open' });
    expect(html).not.toMatch(/<button|<form|activer/i);
    expect(html).toContain('reste celle de l’organisation');
  });

  it('dans la fenêtre, sans nuit au passage : dit simplement', () => {
    expect(render([], { kind: 'open' })).toContain('ne passe de nuit à aucun point estimé');
  });

  it('§88 — flag tronçon coupé : aucun tronçon, même présent dans l’analyse', () => {
    const html = render([NIGHT], { kind: 'open' }, { list: [SEGMENT], on: false });
    expect(html).not.toContain('Entre deux points');
    expect(html).not.toContain('Nuit entre');
  });

  it('§87 — la nuit entre deux points, sa part du peloton, ses faits', () => {
    const html = render([NIGHT], { kind: 'open' }, { list: [SEGMENT], on: true });
    expect(html).toContain('Entre deux points');
    expect(html).toContain('Nuit entre Refuge et Col');
    expect(html).toContain('21:25 – 05:45 (J+1)');
    expect(html).toContain('Environ 81 % du peloton devrait être sur ce');
    expect(html).toContain('entre 152 et 172 des 200 participants');
    expect(html).toContain('De 1 à 6 °C');
    expect(html).toContain('Prévision aux deux points du 5 juin');
  });

  it('un tronçon seul suffit à remplir la section', () => {
    const html = render([], { kind: 'open' }, { list: [SEGMENT], on: true });
    expect(html).toContain('Nuit entre Refuge et Col');
    expect(html).not.toContain('ne passe de nuit à aucun point estimé');
  });
});

describe('Analyse — liens vers une vue (05_ROUTES_FLOWS §12.2)', () => {
  it('chaque section a une ancre stable, préfixée par la course, et un titre qui y mène', () => {
    const html = render([NIGHT], { kind: 'open' });
    for (const id of ['peloton-r1', 'passages-r1', 'conditions-r1']) {
      expect(html).toContain(`id="${id}"`);
      expect(html).toContain(`href="#${id}"`);
    }
  });

  it('aucune route ni paramètre : la page reste celle des conclusions', () => {
    const html = render([NIGHT], { kind: 'open' });
    expect(html).not.toMatch(/href="[^#"][^"]*"/);
  });
});
