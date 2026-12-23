import type { OutingFeedbackView } from '@pluka/domain';
import Link from 'next/link';

import {
  applyOutingFeedbackAction,
  saveOutingFeedbackAction,
} from '@/app/(shell)/sorties/[outingId]/feedback-actions';
import { Icon } from '@/components/icon';
import {
  adjustmentRow,
  FEEDBACK_QUESTIONS,
  feedbackError,
  feedbackSummary,
} from '@/lib/outing-feedback';

/**
 * « Comment ça s'est passé ? » — 00_PRODUCT_SPEC §19.5 ; prototype,
 * `sortieReview` ; AC-OUT-08.
 *
 * Sur une sortie liée, son jour venu : un bandeau invite au retour ; le
 * retour donné, la carte dit ce qu'il propose de changer dans la stratégie
 * Nutrition de la course. Rien n'est appliqué sans « Appliquer à {course} » ;
 * « Garder ma stratégie telle quelle » ne touche à rien.
 *
 * `?retour=1` ouvre le questionnaire ; `?retour=resultat` et `?retour=applique`
 * reviennent des deux envois.
 */
export function OutingFeedback({
  outingId,
  view,
  step,
  error,
}: {
  readonly outingId: string;
  readonly view: OutingFeedbackView;
  readonly step: string | undefined;
  readonly error: string | undefined;
}) {
  if (view.status !== 'open' || view.race === null) return null;
  const feedback = view.feedback;
  if (feedback === null && !view.canRecord) return null;
  const raceName = view.race.name;
  const message = feedbackError(error);
  const self = `/sorties/${outingId}`;

  if (view.canRecord && step === '1') {
    return (
      <section id="retour" className="so-card so-block fb-card" aria-labelledby="fb-form-title">
        <h2 id="fb-form-title" className="so-card-title">
          Comment ça s’est passé&nbsp;?
        </h2>
        <p className="so-card-sub">
          Quelques réponses rapides. Rien ne sera modifié sans ton accord.
        </p>
        {message === null ? null : (
          <p className="fb-error" role="alert">
            {message}
          </p>
        )}
        <form action={saveOutingFeedbackAction} className="fb-form">
          <input type="hidden" name="outingId" value={outingId} />
          {FEEDBACK_QUESTIONS.map((question) => (
            <fieldset key={question.field} className="fb-question">
              <legend className="fb-legend">{question.label}</legend>
              <div className="so-chips">
                {question.options.map((option) => (
                  <label key={option.value} className="so-chip">
                    <input
                      type="radio"
                      name={question.field}
                      value={option.value}
                      defaultChecked={feedback?.[question.field] === option.value}
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <label className="fb-question">
            <span className="fb-legend">Que changerais-tu&nbsp;?</span>
            <textarea
              name="notes"
              className="pk-input fb-notes"
              rows={3}
              maxLength={1000}
              defaultValue={feedback?.notes ?? ''}
              placeholder="Un produit, une quantité, un moment de la sortie…"
            />
          </label>
          <div className="fb-actions">
            <button type="submit" className="pk-btn pk-button-primary">
              Voir les ajustements proposés
            </button>
            <Link href={self} className="pk-btn pk-button-ghost">
              Annuler
            </Link>
          </div>
        </form>
      </section>
    );
  }

  if (feedback === null) {
    return (
      <section className="so-card so-block fb-invite" aria-labelledby="fb-invite-title">
        <Icon name="ClipboardText" size={20} />
        <div className="fb-invite-text">
          <h2 id="fb-invite-title" className="fb-invite-title">
            Comment ça s’est passé&nbsp;?
          </h2>
          <p className="so-card-sub">
            Ton retour sur cette sortie peut ajuster ta stratégie {raceName}.
          </p>
        </div>
        <Link href={`${self}?retour=1#retour`} className="pk-btn pk-button-primary">
          Faire mon retour
        </Link>
      </section>
    );
  }

  const rows = view.adjustments.map(adjustmentRow);
  const applied = feedback.raceChangesAppliedAt !== null;

  return (
    <section id="retour" className="so-card so-block fb-card" aria-labelledby="fb-result-title">
      <p className="fb-saved">
        <Icon name="CheckCircle" size={18} />
        {step === 'applique' ? `Stratégie ${raceName} mise à jour` : 'Retour enregistré'}
      </p>
      <h2 id="fb-result-title" className="so-card-title">
        {applied
          ? `Ajustements appliqués à ${raceName}`
          : rows.length > 0 && view.applyBlocked === null
            ? `Ajustements proposés pour ${raceName}`
            : 'Ton retour'}
      </h2>
      {feedbackSummary(feedback) === '' ? null : (
        <p className="so-card-sub">{feedbackSummary(feedback)}</p>
      )}
      {feedback.notes === null ? null : <p className="fb-note">« {feedback.notes} »</p>}
      {message === null ? null : (
        <p className="fb-error" role="alert">
          {message}
        </p>
      )}

      {applied ? (
        <Link
          href={`/courses/${view.race.participantRaceId}/plan#nutrition`}
          className="pk-btn pk-button-secondary fb-link"
        >
          Voir ma stratégie {raceName}
          <Icon name="ArrowRight" />
        </Link>
      ) : view.applyBlocked === 'no_strategy' ? (
        <p className="so-note">
          Ta course n’a pas de stratégie Nutrition active&nbsp;: il n’y a rien à y reporter.
        </p>
      ) : view.applyBlocked === 'not_entitled' ? (
        <div className="fb-actions">
          <p className="so-note">
            Reporter ces ajustements sur ta course fait partie du Race Pass et du Pass Saison.
          </p>
          <Link
            href={`/offre?course=${encodeURIComponent(view.race.participantRaceId)}`}
            className="pk-btn pk-button-secondary"
          >
            Découvrir Race Pass
          </Link>
        </div>
      ) : rows.length === 0 ? (
        <p className="so-note">
          Ta stratégie a bien tenu&nbsp;: rien à changer d’après tes réponses.
        </p>
      ) : (
        <form action={applyOutingFeedbackAction} className="fb-form">
          <input type="hidden" name="outingId" value={outingId} />
          <p className="so-card-sub">
            D’après ton retour et ta sortie, voici ce que tu peux changer dans ta stratégie{' '}
            {raceName}. Rien n’est appliqué sans ta confirmation.
          </p>
          <ul className="fb-adjustments">
            {rows.map((row) => (
              <li key={row.key} className="fb-adjustment">
                <label className="fb-adjustment-check">
                  <input type="checkbox" name={`apply-${row.key}`} defaultChecked />
                  <span className="fb-adjustment-label">{row.label}</span>
                </label>
                <span className="fb-adjustment-detail">{row.detail}</span>
                {row.value === null ? null : (
                  <label className="fb-adjustment-value">
                    <span className="pk-visually-hidden">{row.label}, nouvelle cible</span>
                    <input
                      type="number"
                      name={`value-${row.key}`}
                      className="pk-input"
                      defaultValue={row.value}
                      min={0}
                      step={row.key === 'carbs' ? 0.5 : 1}
                      inputMode="decimal"
                    />
                    <span>{row.unit}/h</span>
                  </label>
                )}
              </li>
            ))}
          </ul>
          <div className="fb-actions">
            <button type="submit" className="pk-btn pk-button-primary">
              Appliquer à {raceName}
            </button>
            <Link href={self} className="pk-btn pk-button-ghost">
              Garder ma stratégie telle quelle
            </Link>
          </div>
        </form>
      )}

      {view.canRecord && !applied ? (
        <Link href={`${self}?retour=1#retour`} className="fb-edit">
          Modifier mon retour
        </Link>
      ) : null}
    </section>
  );
}
