/**
 * Demander à PLUKA, limite du jour — migration 0146 ; décision du 2026-12-08.
 *
 * 5 questions par 24 h glissantes. Atteinte, le coureur sait dans combien de
 * temps il pourra en poser une nouvelle. L'attente est arrondie à la minute
 * supérieure : « 12 heures et 37 minutes » ne doit jamais arriver trop tôt.
 */

export const ASK_DAILY_LIMIT = 5;

/** « 12 heures et 37 minutes », « 1 heure », « 4 minutes », « moins d'une minute ». */
export function waitLabel(milliseconds: number): string {
  const totalMinutes = Math.ceil(milliseconds / 60_000);
  if (totalMinutes <= 0) return 'moins d’une minute';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const hourText = hours === 0 ? null : `${String(hours)} heure${hours > 1 ? 's' : ''}`;
  const minuteText = minutes === 0 ? null : `${String(minutes)} minute${minutes > 1 ? 's' : ''}`;
  return [hourText, minuteText].filter((part) => part !== null).join(' et ');
}

/** Le message affiché quand la limite est atteinte ; sans heure connue, il reste vague. */
export function dailyLimitMessage(retryAt: string | undefined, now: Date): string {
  const head = `Tu as déjà posé ${String(ASK_DAILY_LIMIT)} questions ces dernières 24 heures.`;
  const at = retryAt === undefined ? Number.NaN : new Date(retryAt).getTime();
  if (Number.isNaN(at)) return `${head} Reviens un peu plus tard.`;
  return `${head} Tu pourras en poser une nouvelle dans ${waitLabel(at - now.getTime())}.`;
}
