import { describe, expect, it } from 'vitest';

import { editionCountdown } from '@/app/site/format';

/** Le compte à rebours de l'accueil d'un site : des jours civils, jamais d'heure. */
describe('editionCountdown', () => {
  it('compte les jours civils, à travers un changement d’heure', () => {
    expect(editionCountdown('2027-10-10', null, '2027-03-20')).toBe('J-204');
    expect(editionCountdown('2027-10-10', null, '2027-10-09')).toBe('J-1');
  });

  it('le jour même, puis pendant une édition de plusieurs jours', () => {
    expect(editionCountdown('2027-10-10', null, '2027-10-10')).toBe('C’est aujourd’hui');
    expect(editionCountdown('2027-10-09', '2027-10-11', '2027-10-10')).toBe('En cours');
  });

  it('rien une fois l’édition passée', () => {
    expect(editionCountdown('2027-10-10', null, '2027-10-11')).toBeNull();
    expect(editionCountdown('2027-10-09', '2027-10-10', '2027-10-11')).toBeNull();
  });
});
