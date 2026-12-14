import { describe, expect, it } from 'vitest';

import { siteMoment, siteSteps, type SiteCalendar, type SiteLinks } from '@/app/site/moment';

const calendar: SiteCalendar = {
  year: 2027,
  startDate: '2027-06-26',
  endDate: '2027-06-27',
  registrationUrl: 'https://inscription.example/trail',
  registrationOpensAt: '2027-01-11T11:00:00Z',
  registrationClosesAt: '2027-06-13T21:59:00Z',
  bibPickupStartsAt: '2027-06-25T14:00:00Z',
  firstStartAt: '2027-06-26T03:00:00Z',
  timezone: 'Europe/Paris',
};

const links: SiteLinks = {
  resultsUrl: 'https://resultats.example/2027',
  prepareHref: '/#epreuves',
  hasGuide: true,
};

describe('siteMoment', () => {
  it('avant l’ouverture : pas de bouton principal, la date d’ouverture', () => {
    const moment = siteMoment(calendar, links, '2026-12-14T10:00:00Z');

    expect(moment.phase).toBe('avant');
    expect(moment.cta).toBeNull();
    expect(moment.state?.title).toBe('Les inscriptions ouvrent le lundi 11 janvier 2027 à 12:00.');
  });

  it('inscriptions ouvertes : « S’inscrire », lien externe, et « Déjà inscrit ? »', () => {
    const moment = siteMoment(calendar, links, '2027-03-02T10:00:00Z');

    expect(moment.phase).toBe('ouvertes');
    expect(moment.cta).toMatchObject({ label: 'S’inscrire', external: true });
    expect(moment.secondary?.label).toBe('Déjà inscrit ? Préparer ma course');
    expect(moment.state?.title).toBe(
      'Inscriptions ouvertes jusqu’au dimanche 13 juin 2027 à 23:59.',
    );
  });

  it('clôture passée : « Préparer ma course » et le retrait des dossards', () => {
    const moment = siteMoment(calendar, links, '2027-06-23T16:00:00Z');

    expect(moment.phase).toBe('closes');
    expect(moment.cta?.label).toBe('Préparer ma course');
    expect(moment.state?.text).toBe('Retrait des dossards dès le vendredi 25 juin 2027 à 16:00.');
  });

  it('après l’édition : « Voir les résultats » s’ils existent, rien sinon', () => {
    const after = siteMoment(calendar, links, '2027-06-28T10:00:00Z');
    expect(after.phase).toBe('apres');
    expect(after.cta?.label).toBe('Voir les résultats');

    const none = siteMoment(calendar, { ...links, resultsUrl: null }, '2027-06-28T10:00:00Z');
    expect(none.cta).toBeNull();
  });

  it('sans aucune date : le lien d’inscription suffit, sans clôture supposée', () => {
    const moment = siteMoment(
      {
        ...calendar,
        registrationOpensAt: null,
        registrationClosesAt: null,
        bibPickupStartsAt: null,
      },
      links,
      '2027-03-02T10:00:00Z',
    );

    expect(moment.phase).toBe('ouvertes');
    expect(moment.state?.title).toBe('Inscriptions ouvertes.');
  });

  it('sans lien ni date : pas d’état d’inscription inventé', () => {
    const moment = siteMoment(
      {
        ...calendar,
        registrationUrl: null,
        registrationOpensAt: null,
        registrationClosesAt: null,
      },
      links,
      '2027-03-02T10:00:00Z',
    );

    expect(moment.state).toBeNull();
    expect(moment.cta?.label).toBe('Préparer ma course');
  });
});

describe('siteSteps', () => {
  it('marque la prochaine échéance et le compte à rebours', () => {
    const steps = siteSteps(calendar, '2027-03-02T10:00:00Z');

    expect(steps.map((step) => step.status)).toEqual(['past', 'next', 'todo', 'todo']);
    expect(steps[1]?.tag).toBe('Prochaine échéance · J-103');
    expect(steps[1]?.date).toBe('dim. 13 juin 2027 · 23:59');
  });

  it('une date absente reste à venir, jamais prochaine', () => {
    const steps = siteSteps({ ...calendar, bibPickupStartsAt: null }, '2027-06-20T10:00:00Z');

    expect(steps.map((step) => step.status)).toEqual(['past', 'past', 'todo', 'next']);
    expect(steps[2]?.date).toBeNull();
  });

  it('sans dates d’inscription : le premier départ seul', () => {
    const steps = siteSteps(
      {
        ...calendar,
        registrationOpensAt: null,
        registrationClosesAt: null,
        bibPickupStartsAt: null,
      },
      '2027-06-25T10:00:00Z',
    );

    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({ name: 'Premier départ', status: 'next' });
    expect(steps[0]?.tag).toBe('Prochaine échéance · demain');
  });

  it('rien à annoncer une fois tout passé', () => {
    expect(siteSteps(calendar, '2027-06-28T10:00:00Z')).toEqual([]);
  });
});
