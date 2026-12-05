/**
 * Le vocabulaire du bilan après-course — prototype, `postVals` : les libellés
 * du prototype, sur les valeurs de la base. Pur, sans session : l'aperçu d'un
 * retour publié l'utilise côté client.
 */

export interface Choice {
  readonly value: string;
  readonly label: string;
}

export const RESULT_CHOICES: readonly Choice[] = [
  { value: 'finisher', label: 'Finisher' },
  { value: 'dnf', label: 'Abandon' },
  { value: 'cutoff', label: 'Hors délai' },
  { value: 'dns', label: 'Non-partant' },
];

export const FEELING_CHOICES: readonly Choice[] = [
  { value: 'very_good', label: 'Très bien' },
  { value: 'good', label: 'Bien' },
  { value: 'difficult', label: 'Difficile' },
  { value: 'very_difficult', label: 'Très difficile' },
];

export const PLAN_CHOICES: readonly Choice[] = [
  { value: 'realistic', label: 'Oui' },
  { value: 'optimistic', label: 'Un peu optimiste' },
  { value: 'prudent', label: 'Un peu prudent' },
  { value: 'not_relevant', label: 'Pas vraiment' },
];

export const NUTRITION_CHOICES: readonly Choice[] = [
  { value: 'adapted', label: 'Oui' },
  { value: 'adjust', label: 'À ajuster' },
  { value: 'not_followed', label: 'Je ne l’ai pas suivi' },
];

export const ASSISTANCE_CHOICES: readonly Choice[] = [
  { value: 'worked', label: 'Oui' },
  { value: 'partial', label: 'Partiellement' },
  { value: 'failed', label: 'Non' },
];

/** Prototype, `postHelps` (0130). */
export const HELPED_CHOICES: readonly Choice[] = [
  { value: 'plan', label: 'Plan de course' },
  { value: 'equipment', label: 'Matériel' },
  { value: 'nutrition', label: 'Nutrition' },
  { value: 'assistance', label: 'Assistance' },
  { value: 'course_info', label: 'Infos course' },
  { value: 'community', label: 'Communauté' },
];

/** Prototype, `postPluka` (0130). */
export const PLUKA_HELP_CHOICES: readonly Choice[] = [
  { value: 'a_lot', label: 'Oui beaucoup' },
  { value: 'a_little', label: 'Oui un peu' },
  { value: 'not_really', label: 'Pas vraiment' },
];

/** Prototype, `postPlukaAreas` (0130). */
export const IMPROVE_CHOICES: readonly Choice[] = [
  { value: 'plan', label: 'Plan de course' },
  { value: 'nutrition', label: 'Nutrition' },
  { value: 'assistance', label: 'Assistance' },
  { value: 'preparation', label: 'Préparation' },
  { value: 'course_info', label: 'Infos course' },
  { value: 'community', label: 'Communauté' },
  { value: 'mobile', label: 'Usage mobile' },
];

/** Les libellés de plusieurs réponses, dans l'ordre du questionnaire. */
export function choiceLabels(choices: readonly Choice[], values: readonly string[]): string[] {
  return choices.filter((choice) => values.includes(choice.value)).map((choice) => choice.label);
}

/** Le libellé d'une réponse, ou nul sans réponse. */
export function choiceLabel(choices: readonly Choice[], value: string | null): string | null {
  return choices.find((choice) => choice.value === value)?.label ?? null;
}

export function formatChrono(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const rest = seconds % 60;
  return `${String(hours)}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}
