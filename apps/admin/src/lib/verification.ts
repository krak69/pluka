import type { CheckLevel, CheckNote } from '@pluka/domain';

import type { AdminIconName } from '@/components/admin-icon';
import type { ChipTone } from '@/components/admin-page';

/**
 * Les mots du niveau de vérification — SOURCES_EXTRACTION §11.2, décision du
 * 2026-12-22. Le domaine rend des codes ; l'écran les dit, toujours avec un
 * libellé et une icône, jamais par la seule couleur.
 */

/** `edited` : la valeur a été modifiée à la main, c'est la décision humaine qui compte. */
export type ShownLevel = Exclude<CheckLevel, 'absent'> | 'edited';

export const LEVEL: Readonly<
  Record<
    ShownLevel,
    { readonly label: string; readonly tone: ChipTone; readonly icon: AdminIconName }
  >
> = {
  confirmed: { label: 'Confirmée par la source', tone: 'success', icon: 'CheckCircle' },
  check: { label: 'À vérifier', tone: 'warning', icon: 'WarningDiamond' },
  deduced: { label: 'Déduite', tone: 'glacier', icon: 'MagicWand' },
  missing: { label: 'À compléter', tone: 'error', icon: 'XCircle' },
  edited: { label: 'Modifiée à la main', tone: 'neutral', icon: 'Check' },
};

export const NOTE: Readonly<Record<CheckNote, string>> = {
  past_edition_page: 'lue sur une page d’une édition passée',
  race_not_named: 'la page ne nomme pas cette épreuve près de la valeur',
  shared_quote: 'la même phrase sert à plusieurs épreuves',
  year_not_written: 'l’année n’est pas écrite dans la phrase',
  outside_edition: 'hors des dates de l’édition',
  unusual_month: 'loin du mois habituel de la course',
  steep_ratio: 'plus de 200 m de D+ par kilomètre',
  country_several_zones: 'le pays a plusieurs fuseaux horaires',
  conflicts_published: 'contredit la valeur publiée',
  flagged_for_review: 'signalée à revoir par l’extraction',
  model_unsure: 'le modèle n’est pas sûr de sa lecture',
  no_excerpt: 'sans extrait de la source',
  read_by_rule: 'lue par une règle',
  read_by_model: 'lue par un modèle',
  from_edition_date: 'reprise du premier jour de l’édition',
  from_race_dates: 'reprise des dates des épreuves',
  from_country: 'd’après le pays de la course',
  not_found: 'pas trouvée sur le site',
};

/** « 12 confirmées · 2 à vérifier · 1 à compléter » — les niveaux absents ne se disent pas. */
export function countsLine(counts: Readonly<Partial<Record<ShownLevel, number>>>): string {
  const parts: [ShownLevel, string, string][] = [
    ['confirmed', 'confirmée', 'confirmées'],
    ['deduced', 'déduite', 'déduites'],
    ['edited', 'modifiée', 'modifiées'],
    ['check', 'à vérifier', 'à vérifier'],
    ['missing', 'à compléter', 'à compléter'],
  ];
  return parts
    .map(([level, one, many]) => {
      const count = counts[level] ?? 0;
      return count === 0 ? null : `${String(count)} ${count > 1 ? many : one}`;
    })
    .filter((part) => part !== null)
    .join(' · ');
}
