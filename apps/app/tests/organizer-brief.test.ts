import type { OrganizerBriefContent } from '@pluka/domain';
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

describe('l’échéance', () => {
  it('compte les jours calendaires dans le fuseau de la course', () => {
    // 23 h 30 à Paris la veille : déjà J-1, pas J-2.
    expect(daysToStart(CONTENT, at('2027-10-08T21:30:00Z'))).toBe(2);
    expect(daysToStart(CONTENT, at('2027-10-08T22:30:00Z'))).toBe(1);
  });

  it('J-x, Jour J, course passée ; l’alerte des trois derniers jours', () => {
    expect(
      briefPresentation(CONTENT, at('2027-09-10T10:00:00Z'), { communityEnabled: true }),
    ).toMatchObject({ stage: 'J-30', urgent: null });
    expect(
      briefPresentation(CONTENT, at('2027-10-07T10:00:00Z'), { communityEnabled: true }).urgent,
    ).toContain('J-3');
    expect(
      briefPresentation(CONTENT, at('2027-10-10T10:00:00Z'), { communityEnabled: true }).stage,
    ).toBe('Jour J');
    expect(
      briefPresentation(CONTENT, at('2027-10-12T10:00:00Z'), { communityEnabled: true }).stage,
    ).toBe('Course passée');
  });
});

describe('le contenu', () => {
  const brief = briefPresentation(CONTENT, at('2027-10-02T10:00:00Z'), { communityEnabled: true });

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
      communityEnabled: false,
    });
    expect(closed.sections.map((section) => section.key)).not.toContain('community');
  });

  it('ni peloton, ni flux, ni Conditions : le moteur n’existe pas', () => {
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
      { communityEnabled: false },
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
