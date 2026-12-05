import type { CommunityReviewSnapshot } from '@pluka/db';

import {
  choiceLabel,
  FEELING_CHOICES,
  formatChrono,
  PLAN_CHOICES,
  RESULT_CHOICES,
} from '@/lib/post-race-labels';

/**
 * Ce qu'un retour publié montre de son bilan (0129) : le résultat, le chrono
 * s'il a choisi de le montrer, son ressenti et la justesse de son Plan quand il
 * les a remplis, et « ce que je changerais » s'il l'a publié. Le même rendu
 * dans l'aperçu et dans la Communauté.
 */
export function reviewFactLines(
  review: Omit<CommunityReviewSnapshot, 'editionYear' | 'changeText'>,
): readonly string[] {
  const result = [
    choiceLabel(RESULT_CHOICES, review.resultStatus),
    review.durationSeconds === null ? null : formatChrono(review.durationSeconds),
  ]
    .filter((part) => part !== null)
    .join(' · ');
  const feeling = choiceLabel(FEELING_CHOICES, review.overallFeeling);
  const plan = choiceLabel(PLAN_CHOICES, review.planAccuracy);
  return [
    result === '' ? null : result,
    feeling === null ? null : `Ressenti : ${feeling}`,
    plan === null ? null : `Plan réaliste : ${plan}`,
  ].filter((line) => line !== null);
}

export function ReviewFacts({
  review,
}: {
  readonly review: Omit<CommunityReviewSnapshot, 'editionYear'>;
}) {
  const lines = reviewFactLines(review);
  return (
    <div className="rv-facts">
      {lines.length === 0 ? null : (
        <ul className="rv-facts-list" aria-label="Son bilan">
          {lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {review.changeText === null ? null : (
        <p className="rv-change">
          <span>Ce que je changerais&nbsp;:</span> {review.changeText}
        </p>
      )}
    </div>
  );
}
