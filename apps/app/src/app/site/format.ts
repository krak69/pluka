/**
 * Mise en forme des pages d'un site d'événement.
 *
 * Les dates d'édition sont des dates civiles (`date`), sans fuseau ; une heure
 * de départ est un instant, lu dans le fuseau de l'épreuve (AGENTS §34).
 */

const DAY_MONTH = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'UTC',
});
const DAY_MONTH_YEAR = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

function civil(date: string): Date {
  return new Date(`${date}T00:00:00Z`);
}

/** « 20 juin 2027 », ou « 19 – 20 juin 2027 », ou « 30 juin – 1 juillet 2027 ». */
export function editionDateRange(startDate: string, endDate: string | null): string {
  const start = civil(startDate);
  if (endDate === null || endDate === startDate) return DAY_MONTH_YEAR.format(start);

  const end = civil(endDate);
  const sameMonth =
    start.getUTCMonth() === end.getUTCMonth() && start.getUTCFullYear() === end.getUTCFullYear();
  const head = sameMonth ? String(start.getUTCDate()) : DAY_MONTH.format(start);
  return `${head} – ${DAY_MONTH_YEAR.format(end)}`;
}

/** « sam. 20 juin, 06:00 » dans le fuseau de l'épreuve. */
export function raceStartLabel(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(instant));
}

/** « sam. 20 juin » et « 06:00 », séparés pour une carte d'épreuve. */
export function raceDayLabel(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(new Date(instant));
}

export function raceTimeLabel(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone }).format(
    new Date(instant),
  );
}

/** Le jour civil d'un instant dans un fuseau, pour regrouper : « 2026-06-20 ». */
export function civilDayKey(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(instant));
}

/** « samedi 20 juin » dans le fuseau donné. */
export function fullDayLabel(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone,
  }).format(new Date(instant));
}

/**
 * Une adresse saisie ailleurs, rendue en lien seulement si elle est `http` ou
 * `https`. Un site partage le site navigateur de l'app (EVENT_SITE §7.2) : un
 * `javascript:` dans le lien d'un partenaire y exécuterait du script.
 */
export function safeHttpUrl(value: string | null): string | null {
  if (value === null) return null;

  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Le compte à rebours de l'accueil, en jours civils : « J-12 », « C'est
 * aujourd'hui », « En cours » pendant une édition de plusieurs jours, et rien
 * une fois l'édition passée. `today` est la date civile du visiteur, passée
 * explicitement (AGENTS §35).
 */
export function editionCountdown(
  startDate: string,
  endDate: string | null,
  today: string,
): string | null {
  const days = Math.round((civil(startDate).getTime() - civil(today).getTime()) / 86_400_000);
  if (days > 0) return `J-${String(days)}`;
  if (days === 0) return 'C’est aujourd’hui';
  return endDate !== null && today <= endDate ? 'En cours' : null;
}
