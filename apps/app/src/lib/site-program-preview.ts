/**
 * L'aperçu du programme dans l'éditeur du site — EVENT_SITE §3.9 ; décision du
 * 2026-12-08 (onglet « Programme » avec aperçu).
 *
 * L'organisation voit le programme tel que ses visiteurs le verront : ses lignes
 * et les départs de ses épreuves publiques, jour par jour, à l'heure. Les
 * départs ne s'écrivent pas : ils viennent des épreuves.
 */

export interface ProgramPreviewLine {
  readonly key: number;
  /** Jour civil `AAAA-MM-JJ`. */
  readonly day: string;
  /** Heure civile `HH:MM`, vide tant qu'elle n'est pas saisie. */
  readonly time: string;
  readonly title: string;
  readonly location: string;
}

export interface ProgramPreviewStart {
  readonly key: string;
  readonly name: string;
  readonly day: string;
  readonly time: string;
  readonly location: string | null;
}

export type ProgramPreviewEntry =
  | { readonly kind: 'line'; readonly line: ProgramPreviewLine }
  | { readonly kind: 'start'; readonly start: ProgramPreviewStart };

export interface ProgramPreviewDay {
  readonly day: string;
  readonly label: string;
  readonly entries: readonly ProgramPreviewEntry[];
}

/** « samedi 9 octobre », pour un jour civil : aucun fuseau n'entre en jeu. */
export function programDayLabel(day: string): string {
  const date = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(date);
}

/**
 * Lignes et départs, groupés par jour puis rangés par heure. Une ligne sans
 * heure se range en fin de journée : elle reste visible tant qu'on la remplit.
 * Sans aucune ligne, il n'y a pas de programme : le site ne montre pas une page
 * faite des seuls départs, déjà sur les fiches d'épreuves.
 */
export function programPreview(
  lines: readonly ProgramPreviewLine[],
  starts: readonly ProgramPreviewStart[],
): readonly ProgramPreviewDay[] {
  if (lines.length === 0) return [];

  const entries: { day: string; time: string; order: number; entry: ProgramPreviewEntry }[] = [
    ...lines.map((line, index) => ({
      day: line.day,
      time: line.time === '' ? '99:99' : line.time,
      order: index,
      entry: { kind: 'line' as const, line },
    })),
    ...starts.map((start, index) => ({
      day: start.day,
      time: start.time,
      order: lines.length + index,
      entry: { kind: 'start' as const, start },
    })),
  ];

  entries.sort(
    (left, right) =>
      left.day.localeCompare(right.day) ||
      left.time.localeCompare(right.time) ||
      left.order - right.order,
  );

  const days: { day: string; label: string; entries: ProgramPreviewEntry[] }[] = [];
  for (const item of entries) {
    const last = days.at(-1);
    if (last !== undefined && last.day === item.day) {
      last.entries.push(item.entry);
    } else {
      days.push({ day: item.day, label: programDayLabel(item.day), entries: [item.entry] });
    }
  }
  return days;
}
