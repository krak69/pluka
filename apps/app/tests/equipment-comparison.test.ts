import type { RaceEquipmentItem } from '@pluka/domain';
import { describe, expect, it } from 'vitest';

import { comparePreviousEquipment } from '@/lib/equipment-comparison';

/** Le matériel de l'an dernier, à côté de la revue : une lecture, jamais une copie. */

function item(factKey: string, label: string, retired = false): RaceEquipmentItem {
  return {
    factId: `id-${factKey}`,
    factKey,
    label,
    requirement: 'mandatory',
    condition: null,
    detail: null,
    trustLevel: 'official',
    retired,
    versionNumber: 1,
    publishedAt: '2026-05-01T00:00:00Z',
  } as RaceEquipmentItem;
}

describe('comparePreviousEquipment', () => {
  it('ce qui manque d’abord, puis le proposé, puis le publié ; un retrait ne revient pas', () => {
    const rows = comparePreviousEquipment(
      [
        item('equipment.couverture', 'Couverture de survie'),
        item('equipment.frontale', 'Lampe frontale'),
        item('equipment.gobelet', 'Gobelet'),
        item('equipment.sifflet', 'Sifflet'),
        item('equipment.batons', 'Bâtons', true),
      ],
      ['equipment.frontale'],
      ['equipment.gobelet'],
    );
    expect(rows.map((row) => [row.label, row.state])).toEqual([
      ['Couverture de survie', 'missing'],
      ['Sifflet', 'missing'],
      ['Lampe frontale', 'proposed'],
      ['Gobelet', 'published'],
    ]);
  });

  it('rien l’an dernier : rien à comparer', () => {
    expect(comparePreviousEquipment([], ['equipment.frontale'], [])).toEqual([]);
  });
});
