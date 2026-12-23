import { describe, expect, it } from 'vitest';

import { type RacePage, racePagesOfEvent } from '@/content/race-pages';
import { isEventIndexable } from '@/lib/race-page';
import { matchesSearch } from '@/lib/race-search';

describe('formats d’un événement', () => {
  it('les rend du plus long au plus court, et rien d’un autre événement', () => {
    expect(racePagesOfEvent('cimes-fictives').map((page) => page.race.slug)).toEqual([
      'grand-tour-46k',
      'petit-tour-18k',
    ]);
    expect(racePagesOfEvent('inconnu')).toEqual([]);
  });

  it('n’indexe l’événement que si l’un de ses formats s’indexe (brief §3.6)', () => {
    const formats = racePagesOfEvent('cimes-fictives');
    expect(isEventIndexable(formats)).toBe(false);

    const [grand, petit] = formats as readonly [RacePage, RacePage];
    expect(isEventIndexable([{ ...grand, fictional: false }, petit])).toBe(true);
    // Le petit format, sans matériel vérifié mais avec ses ravitos, passe aussi la règle.
    expect(isEventIndexable([grand, { ...petit, fictional: false }])).toBe(true);
    expect(isEventIndexable([])).toBe(false);
  });
});

describe('recherche de la liste des courses', () => {
  const haystack = 'Trail des Cimes Fictives Valfroide Grand Tour 46 km Petit Tour 18 km';

  it('ignore les accents, la casse et l’ordre des mots', () => {
    expect(matchesSearch(haystack, 'cimes')).toBe(true);
    expect(matchesSearch(haystack, 'VALFROÏDE')).toBe(true);
    expect(matchesSearch(haystack, 'tour fictives')).toBe(true);
  });

  it('demande tous les mots, et garde tout pour une recherche vide', () => {
    expect(matchesSearch(haystack, 'cimes chamonix')).toBe(false);
    expect(matchesSearch(haystack, '')).toBe(true);
    expect(matchesSearch(haystack, '  ')).toBe(true);
  });
});
