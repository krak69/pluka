'use client';

import { useActionState, useId } from 'react';

import { type AnswerActionState, publishAnswerAction } from '@/app/question-answer-actions';

const INITIAL: AnswerActionState = {};

/** Publier une réponse officielle sur un thème resté sans information — 00 §34.2, AC-B2B-Q-05. */
export function QuestionAnswerForm({
  organizationId,
  selection,
  raceId,
  theme,
  themeLabel,
}: {
  readonly organizationId: string;
  readonly selection: string;
  readonly raceId: string;
  readonly theme: string;
  readonly themeLabel: string;
}) {
  const [state, action, pending] = useActionState(publishAnswerAction, INITIAL);
  const id = useId();
  const error = state.fieldErrors?.['answer'];

  return (
    <form action={action} className="qi-answer">
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="selection" value={selection} />
      <input type="hidden" name="raceId" value={raceId} />
      <input type="hidden" name="theme" value={theme} />
      <div className="pk-field">
        <label className="pk-field-label" htmlFor={`${id}-answer`}>
          Réponse officielle · {themeLabel}
        </label>
        <textarea
          id={`${id}-answer`}
          name="answer"
          className="pk-input st-textarea"
          rows={3}
          maxLength={1000}
          required
          aria-describedby={`${id}-hint`}
          {...(error === undefined ? {} : { 'aria-invalid': true })}
        />
        <p id={`${id}-hint`} className="pk-field-hint">
          Publiée comme information officielle de l’épreuve : vos coureurs la voient dans Course, et
          PLUKA s’en sert pour leur répondre. Elle se corrige ensuite dans Ma course · Informations.
        </p>
        {error === undefined ? null : <p className="pk-field-error">{error}</p>}
      </div>
      <button type="submit" className="pk-btn pk-button-primary qi-cta" disabled={pending}>
        {pending ? 'Publication…' : 'Publier la réponse'}
      </button>
      {state.error === undefined ? null : (
        <p className="pk-field-error" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
