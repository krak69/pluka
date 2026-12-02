'use client';

import { useActionState, useEffect, useRef, useTransition, type FormEvent } from 'react';

import { addOutingPointAction, type OutingFormState } from '@/app/(shell)/sorties/actions';
import { OUTING_POINT_CHOICES } from '@/lib/outing-format';

const INITIAL: OutingFormState = {};

/** Un point d'eau, un ravito ou un autre repère, à un kilomètre de la trace — §19.2. */
export function AddPointForm({
  outingId,
  distanceKm,
}: {
  readonly outingId: string;
  readonly distanceKm: number;
}) {
  const [state, add, pending] = useActionState(addOutingPointAction, INITIAL);
  const [, start] = useTransition();
  const form = useRef<HTMLFormElement>(null);
  const fieldErrors = state.fieldErrors ?? {};

  // Vidé après un ajout réussi seulement : un refus garde ce qui a été saisi.
  useEffect(() => {
    if (state.done === true) form.current?.reset();
  }, [state]);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    start(() => add(data));
  }

  return (
    <form ref={form} onSubmit={onSubmit} className="so-form" noValidate>
      <input type="hidden" name="outingId" value={outingId} />

      <fieldset className="so-fieldset">
        <legend className="pk-label">Type</legend>
        <div className="so-chips">
          {OUTING_POINT_CHOICES.map((choice, index) => (
            <label key={choice.value} className="so-chip">
              <input
                type="radio"
                name="pointType"
                value={choice.value}
                defaultChecked={index === 0}
              />
              <span>{choice.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="so-field-row">
        <div className="so-field">
          <label htmlFor="so-point-name" className="pk-label">
            Nom
          </label>
          <input
            id="so-point-name"
            name="name"
            className="lb-input"
            placeholder="Fontaine du hameau"
            maxLength={80}
            required
            aria-invalid={fieldErrors.name === undefined ? undefined : true}
            aria-describedby={fieldErrors.name === undefined ? undefined : 'so-point-name-error'}
          />
        </div>
        <div className="so-field">
          <label htmlFor="so-point-km" className="pk-label">
            Kilomètre
          </label>
          <input
            id="so-point-km"
            name="distanceKm"
            type="number"
            inputMode="decimal"
            step={0.1}
            min={0.1}
            max={distanceKm}
            className="lb-input"
            required
            aria-invalid={fieldErrors.distanceKm === undefined ? undefined : true}
            aria-describedby={
              fieldErrors.distanceKm === undefined ? undefined : 'so-point-km-error'
            }
          />
        </div>
      </div>

      {fieldErrors.name === undefined ? null : (
        <p id="so-point-name-error" className="pk-field-error">
          {fieldErrors.name}
        </p>
      )}
      {fieldErrors.distanceKm === undefined ? null : (
        <p id="so-point-km-error" className="pk-field-error">
          {fieldErrors.distanceKm}
        </p>
      )}
      {state.error === undefined || state.fieldErrors !== undefined ? null : (
        <p className="pk-field-error" role="alert">
          {state.error}
        </p>
      )}

      <button type="submit" className="pk-btn pk-button-secondary so-submit" disabled={pending}>
        Ajouter le point
      </button>
    </form>
  );
}
