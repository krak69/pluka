import { describe, expect, it } from 'vitest';

import {
  matchesParticipantSearch,
  pageOf,
  parseParticipantStatus,
  participantStatus,
  statusCounts,
} from '@/lib/participant-filters';

/** Participants : chercher et filtrer la liste d'une édition. */

const base = { activated: false, email: 'a@b.test', declined: false, invitation: null };

describe('participantStatus', () => {
  it('suit l’ordre : sur PLUKA, refus, échec, expirée, invité, sans adresse, à inviter', () => {
    expect(participantStatus({ ...base, activated: true }, true)).toBe('sur-pluka');
    expect(participantStatus({ ...base, declined: true }, true)).toBe('refus');
    expect(
      participantStatus({ ...base, invitation: { status: 'sent', sendFailed: true } }, true),
    ).toBe('echec');
    expect(
      participantStatus({ ...base, invitation: { status: 'expired', sendFailed: false } }, true),
    ).toBe('expiree');
    expect(
      participantStatus({ ...base, invitation: { status: 'pending', sendFailed: false } }, true),
    ).toBe('invite');
    expect(participantStatus({ ...base, email: null }, true)).toBe('sans-adresse');
    expect(
      participantStatus({ ...base, invitation: { status: 'revoked', sendFailed: false } }, true),
    ).toBe('a-inviter');
  });

  it('sans accès aux adresses, seul « sur PLUKA » ou non se lit', () => {
    expect(participantStatus({ ...base, email: null }, false)).toBe('pas-sur-pluka');
    expect(participantStatus({ ...base, activated: true, email: null }, false)).toBe('sur-pluka');
  });
});

describe('matchesParticipantSearch', () => {
  const loic = { firstName: 'Loïc', lastName: 'Renard', email: 'loic@x.test', bib: '1001' };

  it('ignore accents et casse, cherche nom, adresse et dossard', () => {
    expect(matchesParticipantSearch(loic, 'LOIC')).toBe(true);
    expect(matchesParticipantSearch(loic, 'renard 1001')).toBe(true);
    expect(matchesParticipantSearch(loic, 'x.test')).toBe(true);
    expect(matchesParticipantSearch(loic, 'renard 2002')).toBe(false);
  });

  it('une recherche vide garde tout le monde', () => {
    expect(matchesParticipantSearch(loic, '   ')).toBe(true);
  });
});

describe('statusCounts, parseParticipantStatus, pageOf', () => {
  it('ne garde que les statuts présents, dans l’ordre fixe', () => {
    expect(statusCounts(['echec', 'sur-pluka', 'echec'])).toEqual([
      { status: 'sur-pluka', count: 1 },
      { status: 'echec', count: 2 },
    ]);
  });

  it('refuse un statut inconnu', () => {
    expect(parseParticipantStatus('echec')).toBe('echec');
    expect(parseParticipantStatus('admin')).toBeNull();
    expect(parseParticipantStatus(['echec'])).toBeNull();
  });

  it('ramène la page dans les bornes', () => {
    const items = Array.from({ length: 120 }, (_, index) => index);
    expect(pageOf(items, '2')).toMatchObject({ page: 2, pages: 3 });
    expect(pageOf(items, '2').items[0]).toBe(50);
    expect(pageOf(items, '9').page).toBe(3);
    expect(pageOf(items, 'abc').page).toBe(1);
    expect(pageOf([], undefined)).toMatchObject({ page: 1, pages: 1, items: [] });
  });
});
