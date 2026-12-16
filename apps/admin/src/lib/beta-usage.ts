import type { BetaUsageStep } from '@pluka/db';

/**
 * Mesure d'usage de la bêta (0163) — les libellés et les parts affichées.
 * Le compte vient de la base ; ce module ne fait que le dire.
 */

const STEP_LABELS: Readonly<Record<BetaUsageStep, string>> = {
  account_created: 'Compte créé',
  race_added: 'Course ajoutée',
  plan_generated: 'Plan calculé',
  nutrition_started: 'Nutrition commencée',
  bag_created: 'Sac préparé',
  assistant_added: 'Assistant ajouté',
  outing_created: 'Sortie créée',
  question_asked: 'Question posée à PLUKA',
  post_race_review_written: 'Bilan d’après-course écrit',
};

export function stepLabel(step: BetaUsageStep): string {
  return STEP_LABELS[step];
}

/** La part des testeurs, arrondie à l'entier ; 0 sans testeur. */
export function share(count: number, total: number): number {
  return total === 0 ? 0 : Math.round((count / total) * 100);
}

/** « 4 étapes sur 9 ». */
export function stepsReached(count: number, total: number): string {
  return `${String(count)} étape${count > 1 ? 's' : ''} sur ${String(total)}`;
}

const WEEK = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });

/** « Sem. du 14 déc. » ; la semaine en cours se dit telle. */
export function weekLabel(weekStart: string, isCurrent: boolean): string {
  if (isCurrent) return 'Cette semaine';
  const parsed = new Date(`${weekStart}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? weekStart : `Sem. du ${WEEK.format(parsed)}`;
}
