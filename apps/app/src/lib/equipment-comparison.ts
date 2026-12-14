import type { RaceEquipmentItem } from '@pluka/domain';

/**
 * Le matériel de l'édition précédente, pour comparer pendant la revue
 * (décision du 2026-12-14). Une lecture, jamais une copie : une information de
 * l'an dernier ne devient pas officielle cette année (AGENTS §13). Le
 * rapprochement se fait par la clé du matériel, comme d'une épreuve à l'autre.
 */

export type PreviousEquipmentState = 'proposed' | 'published' | 'missing';

export interface PreviousEquipmentRow {
  readonly factKey: string;
  readonly label: string;
  readonly requirement: RaceEquipmentItem['requirement'];
  readonly state: PreviousEquipmentState;
}

export function comparePreviousEquipment(
  previous: readonly RaceEquipmentItem[],
  proposedKeys: readonly string[],
  publishedKeys: readonly string[],
): readonly PreviousEquipmentRow[] {
  const proposed = new Set(proposedKeys);
  const published = new Set(publishedKeys);
  return (
    previous
      .filter((item) => !item.retired)
      .map((item) => ({
        factKey: item.factKey,
        label: item.label,
        requirement: item.requirement,
        state: published.has(item.factKey)
          ? ('published' as const)
          : proposed.has(item.factKey)
            ? ('proposed' as const)
            : ('missing' as const),
      }))
      // Ce qui manque d'abord : c'est ce que l'organisation doit regarder.
      .sort((a, b) => ORDER[a.state] - ORDER[b.state] || a.label.localeCompare(b.label, 'fr'))
  );
}

const ORDER: Readonly<Record<PreviousEquipmentState, number>> = {
  missing: 0,
  proposed: 1,
  published: 2,
};

export const PREVIOUS_EQUIPMENT_STATE_LABELS: Readonly<Record<PreviousEquipmentState, string>> = {
  missing: 'Pas encore relevé cette année',
  proposed: 'Proposé cette année',
  published: 'Déjà publié cette année',
};
