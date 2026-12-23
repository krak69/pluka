import type { OutingAdjustment, OutingFeedbackView, OutingTargetKind } from '@pluka/domain';

/**
 * Le vocabulaire du retour d'une sortie test — 00_PRODUCT_SPEC §19.5 ;
 * prototype, `sortieReview` ; décisions du 2026-12-03. Les questions, les
 * réponses, et ce que disent les ajustements proposés à la course.
 */

export type FeedbackField = 'strategyEase' | 'ateEnough' | 'drankEnough' | 'digestion';

export interface FeedbackQuestion {
  readonly field: FeedbackField;
  readonly label: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
}

export const FEEDBACK_QUESTIONS: readonly FeedbackQuestion[] = [
  {
    field: 'strategyEase',
    label: 'Ta stratégie était-elle facile à suivre ?',
    options: [
      { value: 'easy', label: 'Oui' },
      { value: 'hard', label: 'Difficile à suivre' },
    ],
  },
  {
    field: 'ateEnough',
    label: 'As-tu assez mangé ?',
    options: [
      { value: 'yes', label: 'Oui' },
      { value: 'not_enough', label: 'Pas assez' },
      { value: 'too_much', label: 'Trop' },
    ],
  },
  {
    field: 'drankEnough',
    label: 'As-tu assez bu ?',
    options: [
      { value: 'yes', label: 'Oui' },
      { value: 'not_enough', label: 'Pas assez' },
    ],
  },
  {
    field: 'digestion',
    label: 'Et la digestion ?',
    options: [
      { value: 'good', label: 'Bonne' },
      { value: 'difficult', label: 'Difficile' },
    ],
  },
];

const SHORT: Record<FeedbackField, string> = {
  strategyEase: 'Stratégie',
  ateEnough: 'Mangé',
  drankEnough: 'Bu',
  digestion: 'Digestion',
};

/** « Stratégie : difficile à suivre · Mangé : pas assez · Digestion : bonne ». */
export function feedbackSummary(feedback: NonNullable<OutingFeedbackView['feedback']>): string {
  return FEEDBACK_QUESTIONS.flatMap((question) => {
    const value = feedback[question.field];
    const option = question.options.find((candidate) => candidate.value === value);
    return option === undefined ? [] : [`${SHORT[question.field]} : ${option.label.toLowerCase()}`];
  }).join(' · ');
}

const TARGETS: Record<OutingTargetKind, { readonly label: string; readonly unit: string }> = {
  carbs: { label: 'Glucides par heure', unit: 'g' },
  hydration: { label: 'Hydratation par heure', unit: 'ml' },
  sodium: { label: 'Sodium par heure', unit: 'mg' },
};

export interface AdjustmentRow {
  readonly key: OutingAdjustment['kind'];
  readonly label: string;
  readonly detail: string;
  /** La cible proposée, modifiable ; nulle pour les produits. */
  readonly value: number | null;
  readonly unit: string | null;
}

function number(value: number): string {
  return new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(value);
}

/** Une ligne par ajustement : ce qui change, et d'où vient la proposition. */
export function adjustmentRow(adjustment: OutingAdjustment): AdjustmentRow {
  if (adjustment.kind === 'products') {
    const parts = [
      adjustment.added.length === 0
        ? null
        : `ajoutés sur ta sortie : ${adjustment.added.join(', ')}`,
      adjustment.removed.length === 0 ? null : `retirés : ${adjustment.removed.join(', ')}`,
    ].filter((part): part is string => part !== null);
    return {
      key: 'products',
      label: 'Reprendre les produits de ta sortie',
      detail:
        parts.length === 0 ? 'Les produits choisis sur ta sortie.' : capitalize(parts.join(' · ')),
      value: null,
      unit: null,
    };
  }
  const target = TARGETS[adjustment.kind];
  const current = `${number(adjustment.current)} ${target.unit}`;
  const detail =
    adjustment.source === 'outing'
      ? `${number(adjustment.proposed)} ${target.unit} sur ta sortie, ${current} sur ta course.`
      : `Tu as répondu « ${adjustment.direction === 'less' ? 'trop' : 'pas assez'} » : ${current} aujourd’hui sur ta course. À toi de choisir la nouvelle cible.`;
  return {
    key: adjustment.kind,
    label: target.label,
    detail,
    value: adjustment.proposed,
    unit: target.unit,
  };
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Le jour où le retour s'ouvre : « samedi 12 septembre ». */
export function feedbackOpensOn(day: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${day}T12:00:00Z`));
}

export const FEEDBACK_ERRORS = {
  vide: 'Réponds à au moins une question, ou dis ce que tu changerais.',
  droit: 'Ton accès ne permet plus de modifier cette sortie.',
  aucun: 'Coche au moins un ajustement à appliquer.',
  plan: 'Le Plan de ta course a changé depuis ta stratégie Nutrition : valide-la d’abord sur ton Plan.',
  course: 'Régler la Nutrition de ta course fait partie du Race Pass et du Pass Saison.',
  echec: 'Le retour n’a pas pu être enregistré. Réessaie dans un instant.',
} as const;

export type FeedbackErrorCode = keyof typeof FEEDBACK_ERRORS;

export function feedbackError(code: string | undefined): string | null {
  return code !== undefined && code in FEEDBACK_ERRORS
    ? FEEDBACK_ERRORS[code as FeedbackErrorCode]
    : null;
}
