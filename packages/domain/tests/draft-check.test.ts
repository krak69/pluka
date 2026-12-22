import { describe, expect, it } from 'vitest';

import {
  checkFactCandidate,
  checkRaceDraft,
  timezoneOfCountry,
  type ProposedRaceView,
  type RaceProposalView,
} from '../src/index.js';

/**
 * Niveau de vérification d'une fiche à valider — SOURCES_EXTRACTION §11.2,
 * décision du 2026-12-22. Des règles, pas un score : chaque cas attend un
 * niveau et ses raisons exactes.
 */

const URL = 'https://trail.example/';

function at<T>(value: T, quote: string, notes?: string[]) {
  return notes === undefined ? { value, url: URL, quote } : { value, url: URL, quote, notes };
}

function race(overrides: Partial<ProposedRaceView> = {}): ProposedRaceView {
  return {
    name: at('Grand Trail', 'Le Grand Trail : 42 km'),
    distanceKm: at(42, 'Le Grand Trail : 42 km'),
    elevationGainM: at(2100, 'Grand Trail, 2 100 m de D+'),
    startDate: at('2027-06-12', 'Grand Trail le samedi 12 juin 2027'),
    startTime: at('06:30', 'Grand Trail : départ à 6h30'),
    ...overrides,
  };
}

function proposal(
  races: ProposedRaceView[],
  edition: Partial<RaceProposalView['edition']> = {},
): RaceProposalView {
  return {
    version: 'race-proposal-1.3.0',
    eventName: null,
    edition: {
      startDate: at('2027-06-12', 'Rendez-vous le 12 juin 2027'),
      endDate: null,
      ...edition,
    },
    races,
    rejected: 0,
  };
}

describe('niveau de vérification — valeurs prouvées', () => {
  it('confirme une fiche dont chaque valeur a sa phrase, sans signal', () => {
    const check = checkRaceDraft({
      proposal: proposal([race()]),
      usualMonth: 6,
      countryCode: 'FR',
    });

    expect(check.edition.startDate.level).toBe('confirmed');
    expect(check.edition.endDate.level).toBe('absent');
    expect(check.races[0]?.distanceKm).toMatchObject({ value: 42, level: 'confirmed', notes: [] });
    expect(check.races[0]?.timezone).toMatchObject({
      value: 'Europe/Paris',
      level: 'deduced',
      notes: ['from_country'],
    });
    expect(check.counts).toEqual({ confirmed: 6, check: 0, deduced: 1, missing: 0 });
    expect(check.ready).toBe(true);
  });

  it('garde les signaux de la lecture : page d’édition passée, épreuve non nommée', () => {
    const check = checkRaceDraft({
      proposal: proposal([
        race({
          distanceKm: at(42, 'Le Grand Trail : 42 km', ['past_edition_page']),
          startTime: at('06:30', 'Départ à 6h30', ['race_not_named', 'code_futur']),
        }),
      ]),
      usualMonth: null,
      countryCode: 'FR',
    });

    expect(check.races[0]?.distanceKm).toMatchObject({
      level: 'check',
      notes: ['past_edition_page'],
    });
    expect(check.races[0]?.startTime).toMatchObject({
      level: 'check',
      notes: ['race_not_named'],
    });
    expect(check.ready).toBe(false);
  });

  it('signale une même phrase pour le même champ de deux épreuves', () => {
    const shared = at('09:00', 'Départ de toutes les courses à 9h');
    const check = checkRaceDraft({
      proposal: proposal([
        race({ startTime: shared }),
        race({ name: at('Petit Trail', 'Le Petit Trail : 15 km'), startTime: shared }),
      ]),
      usualMonth: null,
      countryCode: 'FR',
    });

    expect(check.races.map((checked) => checked.startTime.notes)).toEqual([
      ['shared_quote'],
      ['shared_quote'],
    ]);
  });

  it('signale une date sans année écrite, hors de l’édition, ou loin du mois habituel', () => {
    const check = checkRaceDraft({
      proposal: proposal([race({ startDate: at('2027-06-19', 'départ le samedi 19 juin') })], {
        startDate: at('2027-06-12', 'Rendez-vous le 12 juin'),
        endDate: at('2027-06-13', 'jusqu’au 13 juin 2027'),
      }),
      usualMonth: 9,
      countryCode: 'FR',
    });

    expect(check.edition.startDate.notes).toEqual(['year_not_written', 'unusual_month']);
    expect(check.races[0]?.startDate.notes).toEqual(['year_not_written', 'outside_edition']);
  });

  it('ne compte pas un mois voisin comme inhabituel, même d’une année sur l’autre', () => {
    const check = checkRaceDraft({
      proposal: proposal([race({ startDate: null })], {
        startDate: at('2027-01-08', 'le 8 janvier 2027'),
      }),
      usualMonth: 12,
      countryCode: 'FR',
    });

    expect(check.edition.startDate.level).toBe('confirmed');
  });

  it('signale plus de 200 m de D+ par kilomètre, sur la distance et le D+', () => {
    const check = checkRaceDraft({
      proposal: proposal([
        race({
          distanceKm: at(3.8, 'KV : 3,8 km'),
          elevationGainM: at(1000, 'KV, 1 000 m de D+'),
        }),
      ]),
      usualMonth: null,
      countryCode: 'FR',
    });

    expect(check.races[0]?.distanceKm.notes).toEqual(['steep_ratio']);
    expect(check.races[0]?.elevationGainM.notes).toEqual(['steep_ratio']);
  });
});

describe('niveau de vérification — déductions et manques', () => {
  it('reprend la date de l’édition pour une épreuve qui n’en a pas', () => {
    const check = checkRaceDraft({
      proposal: proposal([race({ startDate: null })]),
      usualMonth: null,
      countryCode: 'FR',
    });

    expect(check.races[0]?.startDate).toMatchObject({
      value: '2027-06-12',
      level: 'deduced',
      notes: ['from_edition_date'],
      proof: null,
    });
  });

  it('reprend les dates des épreuves pour une édition qui n’en a pas', () => {
    const check = checkRaceDraft({
      proposal: proposal(
        [
          race({ startDate: at('2027-06-13', 'dimanche 13 juin 2027') }),
          race({
            name: at('Ultra', 'L’Ultra : 110 km'),
            startDate: at('2027-06-11', 'vendredi 11 juin 2027'),
          }),
        ],
        { startDate: null },
      ),
      usualMonth: 6,
      countryCode: 'FR',
    });

    expect(check.edition.startDate).toMatchObject({ value: '2027-06-11', level: 'deduced' });
    expect(check.edition.endDate).toMatchObject({ value: '2027-06-13', level: 'deduced' });
    expect(check.races.map((checked) => checked.startDate.level)).toEqual([
      'confirmed',
      'confirmed',
    ]);
  });

  it('laisse à compléter ce que le site ne dit pas, sans rien inventer', () => {
    const check = checkRaceDraft({
      proposal: proposal([race({ distanceKm: null, startTime: null, elevationGainM: null })]),
      usualMonth: null,
      countryCode: 'FR',
    });

    expect(check.races[0]?.distanceKm).toMatchObject({ value: null, level: 'missing' });
    expect(check.races[0]?.startTime).toMatchObject({ value: null, level: 'missing' });
    expect(check.races[0]?.elevationGainM).toMatchObject({ value: null, level: 'absent' });
    expect(check.counts.missing).toBe(2);
    expect(check.ready).toBe(false);
  });

  it('sans lecture du site : l’édition est à compléter, aucune épreuve', () => {
    const check = checkRaceDraft({ proposal: null, usualMonth: 12, countryCode: 'FR' });

    expect(check.edition.startDate.level).toBe('missing');
    expect(check.races).toEqual([]);
    expect(check.ready).toBe(false);
  });

  it('donne le fuseau d’un pays à un fuseau, signale un fuseau principal, n’en invente pas', () => {
    expect(timezoneOfCountry('ch')).toMatchObject({ value: 'Europe/Zurich', level: 'deduced' });
    expect(timezoneOfCountry('ES')).toMatchObject({
      value: 'Europe/Madrid',
      level: 'check',
      notes: ['from_country', 'country_several_zones'],
    });
    expect(timezoneOfCountry('US')).toMatchObject({ value: null, level: 'missing' });
    expect(timezoneOfCountry(null)).toMatchObject({ value: null, level: 'missing' });
  });

  it('même entrée, même résultat', () => {
    const input = { proposal: proposal([race()]), usualMonth: 6, countryCode: 'FR' };
    expect(checkRaceDraft(input)).toEqual(checkRaceDraft(input));
  });
});

describe('niveau de vérification — candidats de la revue (§28)', () => {
  it('confirme un candidat avec son extrait, sans contradiction ni hésitation', () => {
    expect(
      checkFactCandidate({
        status: 'detected',
        origin: 'ai',
        confidenceLabel: 'high',
        hasExcerpt: true,
      }),
    ).toEqual({ level: 'confirmed', notes: ['read_by_model'] });
  });

  it('la confiance du modèle fait passer à vérifier, jamais confirmer', () => {
    expect(
      checkFactCandidate({
        status: 'detected',
        origin: 'ai',
        confidenceLabel: 'low',
        hasExcerpt: true,
      }),
    ).toEqual({ level: 'check', notes: ['model_unsure', 'read_by_model'] });
    expect(
      checkFactCandidate({
        status: 'conflict',
        origin: 'ai',
        confidenceLabel: 'high',
        hasExcerpt: false,
      }),
    ).toEqual({ level: 'check', notes: ['conflicts_published', 'no_excerpt', 'read_by_model'] });
  });

  it('signale un candidat à revoir ou en contradiction ouverte', () => {
    expect(
      checkFactCandidate({
        status: 'needs_review',
        conflictStatus: 'open',
        origin: 'deterministic',
        confidenceLabel: null,
      }),
    ).toEqual({
      level: 'check',
      notes: ['conflicts_published', 'flagged_for_review', 'read_by_rule'],
    });
  });
});
