import {
  createOfficialChangeRepositories,
  type OfficialChangeRecord,
  type OfficialFactValue,
} from '@pluka/db';
import { equipmentValueOf, type OfficialChangeContext } from '@pluka/domain';

import { factCategoryLabel } from '@/lib/organizer-course';
import type { Session } from '@/lib/session';
import { createDataClient } from '@/lib/supabase/data';

/**
 * Les changements officiels de sa course, côté coureur — migration 0149.
 *
 * Sous sa session : la fonction SQL revérifie que la participation est à lui.
 * Le client reste ici, hors des écrans.
 */
export function officialChangeContext(session: Session): OfficialChangeContext {
  return {
    repositories: createOfficialChangeRepositories({
      client: createDataClient(session.accessToken),
    }),
  };
}

/** L'ancre de la section, cible de l'Accueil et de l'e-mail. */
export const OFFICIAL_CHANGES_ANCHOR = 'changements';

const REQUIREMENT_LABELS = {
  mandatory: 'obligatoire',
  conditional: 'conditionnel',
  recommended: 'recommandé',
} as const;

/** Une valeur telle qu'on la lit, sans reformuler ni arrondir. */
export function officialValue(
  value: OfficialFactValue,
  category: OfficialChangeRecord['category'],
): string {
  const number =
    value.valueNumber === null
      ? null
      : `${value.valueNumber.toLocaleString('fr-FR')}${value.unit === null ? '' : ` ${value.unit}`}`;
  const base = [value.valueText, number].filter((part) => part !== null).join(' · ');

  // Un matériel peut changer d'exigence sans changer de nom : « Gants » reste
  // « Gants », c'est « recommandé → obligatoire » qui compte (0045).
  if (category === 'equipment') {
    const { requirement, condition } = equipmentValueOf(value.valueJson);
    if (requirement !== null) {
      const label = REQUIREMENT_LABELS[requirement];
      const detail = requirement === 'conditional' && condition !== null ? ` (${condition})` : '';
      return `${base === '' ? 'Matériel' : base}, ${label}${detail}`;
    }
  }

  return base === '' ? 'valeur détaillée dans la course' : base;
}

export interface OfficialChangeLine {
  readonly id: string;
  readonly label: string;
  readonly before: string | null;
  /** Nul quand l'information a été retirée. */
  readonly after: string | null;
  readonly day: string;
  readonly seen: boolean;
}

/** Une ligne lisible par changement : catégorie, avant, après, jour de publication. */
export function officialChangeLines(
  changes: readonly OfficialChangeRecord[],
  timeZone: string,
): readonly OfficialChangeLine[] {
  const day = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone });

  return changes.map((change) => ({
    id: change.changeEventId,
    label: factCategoryLabel(change.category),
    before: change.previous === null ? null : officialValue(change.previous, change.category),
    after:
      change.changeKind === 'retired' || change.current === null
        ? null
        : officialValue(change.current, change.category),
    day: day.format(new Date(change.publishedAt)),
    seen: change.seen,
  }));
}

/** Les changements à signaler sur le Plan : pas encore consultés, et qui le touchent. */
export function unseenPlanChanges(
  changes: readonly OfficialChangeRecord[],
): readonly OfficialChangeRecord[] {
  return changes.filter((change) => !change.seen && change.modules.includes('plan'));
}

/** La même ligne, en une phrase : « Parcours : 31 km → 33 km ». */
export function officialChangeSentence(line: OfficialChangeLine): string {
  if (line.after === null) return `${line.label} : information retirée par l’organisation`;
  if (line.before === null) return `${line.label} : nouvelle information, ${line.after}`;
  return `${line.label} : ${line.before} → ${line.after}`;
}
