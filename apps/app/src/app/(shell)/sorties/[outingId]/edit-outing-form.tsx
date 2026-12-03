'use client';

import { useActionState, useTransition, type FormEvent } from 'react';

import { updateOutingAction, type OutingFormState } from '@/app/(shell)/sorties/actions';
import {
  OutingConditionsFields,
  OutingScheduleFields,
  type OutingPacing,
  type OutingScheduleDefaults,
} from '@/app/(shell)/sorties/outing-fields';

const INITIAL: OutingFormState = {};

/**
 * Modifier une sortie : nom, jour, heure, durée, conditions. Les heures de
 * passage suivent, et la durée se relit en allure sur la trace. Ni la trace ni
 * la course liée ne changent : ce serait une autre sortie.
 */
export function EditOutingForm({
  outingId,
  name,
  defaults,
  pacing,
}: {
  readonly outingId: string;
  readonly name: string;
  readonly defaults: OutingScheduleDefaults;
  readonly pacing: OutingPacing;
}) {
  const [state, update, pending] = useActionState(updateOutingAction, INITIAL);
  const [, start] = useTransition();
  const fieldErrors = state.fieldErrors ?? {};

  // Pas de réinitialisation après l'envoi : ce qui a été saisi reste affiché.
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    start(() => update(form));
  }

  return (
    <form className="so-form" onSubmit={onSubmit} noValidate>
      <input type="hidden" name="outingId" value={outingId} />
      <div className="so-field">
        <label htmlFor="so-edit-name" className="pk-label">
          Nom de la sortie
        </label>
        <input
          id="so-edit-name"
          name="name"
          className="lb-input"
          defaultValue={name}
          maxLength={120}
          required
          aria-invalid={fieldErrors.name === undefined ? undefined : true}
        />
        {fieldErrors.name === undefined ? null : (
          <p className="pk-field-error">{fieldErrors.name}</p>
        )}
      </div>

      <OutingScheduleFields
        fieldErrors={fieldErrors}
        idPrefix="so-edit"
        defaults={defaults}
        pacing={pacing}
      />
      <OutingConditionsFields defaults={defaults} />

      {state.error === undefined ? null : (
        <p className="pk-field-error" role="alert">
          {state.error}
        </p>
      )}
      {state.done === true && state.error === undefined ? (
        <p className="lb-saved" role="status">
          Sortie enregistrée. Les heures de passage sont à jour.
        </p>
      ) : null}

      <button type="submit" className="pk-btn pk-button-primary so-submit" disabled={pending}>
        Enregistrer
      </button>
    </form>
  );
}
