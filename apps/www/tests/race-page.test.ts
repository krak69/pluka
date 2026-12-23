import { describe, expect, it } from 'vitest';

import { RACE_PAGES, type RacePage, findRacePage } from '@/content/race-pages';
import {
  aidStationsOf,
  availableForPage,
  availableMinutes,
  ctaHref,
  formatClock,
  formatDuration,
  isIndexable,
  metaDescription,
  profileGeometry,
  usesPreviousEdition,
} from '@/lib/race-page';

const fictional = RACE_PAGES[0] as RacePage;

/** La course fictive, rendue réelle et complète : le point de départ des cas d'indexation. */
const complete: RacePage = { ...fictional, fictional: false };

describe('temps disponible à une barrière (brief §3.2)', () => {
  it('soustrait le départ de la barrière', () => {
    expect(availableMinutes('2027-06-12T05:30:00+02:00', '2027-06-12T09:00:00+02:00')).toBe(210);
  });

  it('reste juste pour une barrière après minuit', () => {
    expect(availableMinutes('2027-06-12T18:00:00+02:00', '2027-06-13T02:30:00+02:00')).toBe(510);
  });

  it('reste juste quand le départ est donné dans un autre fuseau', () => {
    // Départ à 6 h à Londres (UTC+1), barrière à 10 h à Paris (UTC+2) : 3 h.
    expect(availableMinutes('2027-06-12T06:00:00+01:00', '2027-06-12T10:00:00+02:00')).toBe(180);
  });

  it('ne suppose rien d’un instant illisible ou d’une barrière avant le départ', () => {
    expect(availableMinutes('pas une date', '2027-06-12T09:00:00+02:00')).toBeNull();
    expect(availableMinutes('2027-06-12T09:00:00+02:00', '2027-06-12T05:30:00+02:00')).toBeNull();
  });

  it('se tait quand il y a plusieurs vagues', () => {
    const point = {
      name: 'B',
      km: 10,
      altitudeM: 1000,
      gainM: 500,
      cutoffAt: '2027-06-12T09:00:00+02:00',
    };
    const twoWaves: RacePage = {
      ...complete,
      waves: [
        { label: 'Vague 1', startAt: '2027-06-12T05:30:00+02:00' },
        { label: 'Vague 2', startAt: '2027-06-12T05:45:00+02:00' },
      ],
    };

    expect(availableForPage(complete, point)).toBe(210);
    expect(availableForPage(twoWaves, point)).toBeNull();
  });
});

describe('affichage', () => {
  it('écrit les durées et les heures à la française, dans le fuseau de la course', () => {
    expect(formatDuration(210)).toBe('3\u00a0h\u00a030');
    expect(formatDuration(720)).toBe('12\u00a0h');
    expect(formatDuration(45)).toBe('45\u00a0min');
    expect(formatClock('2027-06-12T09:00:00+02:00', 'Europe/Paris')).toBe('9\u00a0h');
    expect(formatClock('2027-06-12T10:30:00Z', 'Europe/Paris')).toBe('12\u00a0h\u00a030');
  });

  it('donne la distance depuis le ravitaillement précédent', () => {
    expect(aidStationsOf(fictional).map((entry) => entry.fromPreviousKm)).toEqual([
      13.5, 13.9, 13.2, 5.6,
    ]);
  });
});

describe('indexation (brief §3.6)', () => {
  it('n’indexe jamais une course fictive', () => {
    expect(isIndexable(fictional)).toBe(false);
  });

  it('indexe une page complète', () => {
    expect(isIndexable(complete)).toBe(true);
  });

  it('accepte des barrières vérifiées absentes', () => {
    expect(isIndexable({ ...complete, cutoffs: { state: 'none' } })).toBe(true);
  });

  it('refuse une page incomplète', () => {
    expect(isIndexable({ ...complete, cutoffs: { state: 'unverified' } })).toBe(false);
    expect(isIndexable({ ...complete, cutoffs: { state: 'not_published' } })).toBe(false);
    expect(isIndexable({ ...complete, course: { state: 'unverified' } })).toBe(false);
    expect(isIndexable({ ...complete, sources: [] })).toBe(false);
    const { gainM: _gain, ...withoutGain } = complete;
    expect(isIndexable(withoutGain)).toBe(false);
    expect(
      isIndexable({
        ...complete,
        aidStations: { state: 'not_published' },
        equipment: { state: 'unverified' },
      }),
    ).toBe(false);
  });
});

describe('ce que la page annonce', () => {
  it('ne décrit que ce que la page affiche (brief §3.1)', () => {
    expect(metaDescription(complete)).toBe(
      'Grand Tour 46 km 2027 : 46,2\u00a0km, 2\u202f850\u00a0m D+. Barrières horaires, ravitaillements, matériel obligatoire et assistance, avec la source de chaque info.',
    );
    expect(
      metaDescription({
        ...complete,
        cutoffs: { state: 'unverified' },
        assistance: { state: 'none' },
      }),
    ).toBe(
      'Grand Tour 46 km 2027 : 46,2\u00a0km, 2\u202f850\u00a0m D+. Ravitaillements et matériel obligatoire, avec la source de chaque info.',
    );
  });

  it('signale une donnée de l’édition précédente (S3)', () => {
    expect(usesPreviousEdition(complete)).toBe(false);
    expect(
      usesPreviousEdition({
        ...complete,
        equipment: {
          ...(complete.equipment as Extract<RacePage['equipment'], { state: 'published' }>),
          edition: 2026,
        },
      }),
    ).toBe(true);
  });

  it('envoie vers la liste d’attente avec la course, sans UTM (brief §3.4, §5)', () => {
    const href = new URL(ctaHref(fictional, 'https://app.pluka.run'));
    expect(href.origin + href.pathname).toBe('https://pluka.run/');
    expect(href.searchParams.get('course')).toBe('Grand Tour 46 km — Trail des Cimes Fictives');
    expect(href.hash).toBe('#inscription');
    expect([...href.searchParams.keys()].some((key) => key.startsWith('utm_'))).toBe(false);
  });

  it('trouve une page par son événement et sa course, et rien d’autre', () => {
    expect(findRacePage('cimes-fictives', 'grand-tour-46k')).toBe(fictional);
    expect(findRacePage('cimes-fictives', 'autre')).toBeUndefined();
  });
});

describe('image de partage', () => {
  it('trace le profil dans la boîte, du premier au dernier point, et place les barrières', () => {
    const geometry = profileGeometry(
      [
        { name: 'Départ', km: 0, altitudeM: 1000, gainM: 0 },
        { name: 'Col', km: 5, altitudeM: 2000, gainM: 1000, cutoffAt: '2027-06-12T09:00:00+02:00' },
        { name: 'Arrivée', km: 10, altitudeM: 1000, gainM: 1000 },
      ],
      { width: 100, height: 50 },
    );

    expect(geometry?.line).toBe('M0.0 50.0 L50.0 0.0 L100.0 50.0');
    expect(geometry?.cutoffs).toEqual([{ x: 50, y: 0 }]);
  });

  it('ne dessine rien sans parcours', () => {
    expect(profileGeometry([], { width: 100, height: 50 })).toBeNull();
  });
});
