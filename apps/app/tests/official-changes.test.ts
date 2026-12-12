import type { OfficialChangeRecord } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import { officialChangeLines, officialValue } from '@/lib/official-changes';

/**
 * « Changements officiels », côté coureur — migration 0149.
 *
 * Une ligne dit la catégorie, l'avant, l'après et le jour, sans reformuler ni
 * arrondir ; un matériel dit son exigence, parce qu'elle peut changer seule.
 */

function change(overrides: Partial<OfficialChangeRecord> = {}): OfficialChangeRecord {
  return {
    changeEventId: 'c1',
    publishedAt: '2026-12-12T21:30:00Z',
    changeKind: 'published',
    severity: 'critical',
    category: 'course',
    previous: { valueText: null, valueNumber: 31, unit: 'km', valueJson: null },
    current: { valueText: null, valueNumber: 33, unit: 'km', valueJson: null },
    modules: ['plan', 'course'],
    seen: false,
    ...overrides,
  };
}

describe('officialChangeLines', () => {
  it('une distance republiée : Parcours, 31 km → 33 km, le jour dans le fuseau de la course', () => {
    expect(officialChangeLines([change()], 'Europe/Paris')).toEqual([
      {
        id: 'c1',
        label: 'Parcours',
        before: '31 km',
        after: '33 km',
        day: '12 décembre',
        seen: false,
      },
    ]);
  });

  it('une première publication n’a pas d’avant', () => {
    const [line] = officialChangeLines([change({ previous: null })], 'Europe/Paris');
    expect(line?.before).toBeNull();
    expect(line?.after).toBe('33 km');
  });

  it('une information retirée n’a pas d’après', () => {
    const [line] = officialChangeLines(
      [change({ changeKind: 'retired', current: null })],
      'Europe/Paris',
    );
    expect(line?.after).toBeNull();
    expect(line?.before).toBe('31 km');
  });
});

describe('officialValue', () => {
  it('garde les décimales telles quelles, à la française', () => {
    expect(
      officialValue(
        { valueText: null, valueNumber: 42.195, unit: 'km', valueJson: null },
        'course',
      ),
    ).toBe('42,195 km');
  });

  it('un matériel dit son exigence, qui peut changer sans que le nom change', () => {
    const gloves = (requirement: string) =>
      officialValue(
        { valueText: 'Gants', valueNumber: null, unit: null, valueJson: { requirement } },
        'equipment',
      );
    expect(gloves('recommended')).toBe('Gants, recommandé');
    expect(gloves('mandatory')).toBe('Gants, obligatoire');
  });

  it('une valeur sans texte ni nombre renvoie à la course, sans rien inventer', () => {
    expect(
      officialValue(
        { valueText: null, valueNumber: null, unit: null, valueJson: { a: 1 } },
        'rules',
      ),
    ).toBe('valeur détaillée dans la course');
  });
});
