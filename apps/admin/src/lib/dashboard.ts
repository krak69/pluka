/**
 * Tableau de bord (0164) — ce que la Vue d'ensemble calcule sur les totaux
 * rendus par la base : l'écart d'une semaine à l'autre, le compte à rebours
 * d'une édition, une part. Rien n'est estimé.
 */

export interface WeekComparison {
  readonly current: number;
  readonly previous: number;
  /** « +3 », « −2 », « = » : le signe est écrit, la couleur ne le porte pas seule. */
  readonly delta: string;
}

/** La semaine en cours (la dernière) contre la précédente. */
export function compareLastWeeks(values: readonly number[]): WeekComparison {
  const current = values.at(-1) ?? 0;
  const previous = values.at(-2) ?? 0;
  const gap = current - previous;
  return {
    current,
    previous,
    delta: gap === 0 ? '=' : gap > 0 ? `+${String(gap)}` : `−${String(-gap)}`,
  };
}

/** Jours entre aujourd'hui et le départ, deux jours civils « AAAA-MM-JJ ». */
export function daysUntil(startDate: string, today: string): number {
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const now = Date.parse(`${today}T00:00:00Z`);
  return Math.round((start - now) / 86_400_000);
}

/** « J-12 », « Aujourd’hui », « En cours » une fois parti. */
export function countdown(startDate: string, today: string): string {
  const days = daysUntil(startDate, today);
  if (days > 0) return `J-${String(days)}`;
  return days === 0 ? 'Aujourd’hui' : 'En cours';
}

/** Une part entière ; « — » sans dénominateur, plutôt qu'un 0 % trompeur. */
export function percentOf(count: number, total: number): string {
  return total === 0 ? '—' : `${String(Math.round((count / total) * 100))} %`;
}

/** Le jour civil de Paris d'un instant. */
export function parisDay(instant: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(instant);
}
