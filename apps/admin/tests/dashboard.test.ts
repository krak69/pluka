import { describe, expect, it } from 'vitest';

import { compareLastWeeks, countdown, daysUntil, parisDay, percentOf } from '@/lib/dashboard';

describe('tableau de bord (0164)', () => {
  it('compare la semaine en cours à la précédente, signe écrit', () => {
    expect(compareLastWeeks([1, 4, 7])).toEqual({ current: 7, previous: 4, delta: '+3' });
    expect(compareLastWeeks([5, 2])).toEqual({ current: 2, previous: 5, delta: '−3' });
    expect(compareLastWeeks([3, 3]).delta).toBe('=');
    expect(compareLastWeeks([])).toEqual({ current: 0, previous: 0, delta: '=' });
  });

  it('compte les jours jusqu’au départ, sans fuseau', () => {
    expect(daysUntil('2027-10-10', '2026-12-16')).toBe(298);
    expect(countdown('2026-12-20', '2026-12-16')).toBe('J-4');
    expect(countdown('2026-12-16', '2026-12-16')).toBe('Aujourd’hui');
    expect(countdown('2026-12-14', '2026-12-16')).toBe('En cours');
  });

  it('écrit une part, et « — » sans dénominateur', () => {
    expect(percentOf(2, 128)).toBe('2 %');
    expect(percentOf(0, 0)).toBe('—');
  });

  it('prend le jour civil de Paris', () => {
    // 23 h 30 UTC le 31 décembre : déjà le 1er janvier à Paris.
    expect(parisDay(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
  });
});
