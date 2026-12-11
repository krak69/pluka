'use client';

import { useActionState, useEffect, useRef } from 'react';

import {
  createBagTemplateAction,
  type BagTemplateActionState,
} from '@/app/(shell)/bibliotheque/sacs/actions';

const INITIAL: BagTemplateActionState = {};

/** « Créer un modèle » : un nom, et ses pièces une par ligne. */
export function NewBagTemplateForm() {
  const [state, create, pending] = useActionState(createBagTemplateAction, INITIAL);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.saved === true) form.current?.reset();
  }, [state]);

  const describedBy = state.error === undefined ? undefined : 'bt-new-error';

  return (
    <form ref={form} action={create} className="lb-form">
      <div className="pk-field">
        <label htmlFor="bt-new-name" className="pk-field-label">
          Nom du modèle
        </label>
        <input
          id="bt-new-name"
          name="name"
          className="lb-input"
          placeholder="Sac d’assistance nuit"
          maxLength={80}
          required
          autoComplete="off"
          aria-describedby={describedBy}
        />
      </div>
      <div className="pk-field">
        <label htmlFor="bt-new-labels" className="pk-field-label">
          Ce qu’il contient, une pièce par ligne
        </label>
        <textarea
          id="bt-new-labels"
          name="labels"
          className="lb-input lb-textarea"
          placeholder={'Tee-shirt sec\nChaussettes de rechange\nFrontale de secours'}
          rows={4}
          aria-describedby={describedBy}
        />
      </div>
      {state.error === undefined ? null : (
        <p id="bt-new-error" className="pk-field-error" role="alert">
          {state.error}
        </p>
      )}
      <button type="submit" className="pk-btn pk-button-primary" disabled={pending}>
        Créer ce modèle
      </button>
    </form>
  );
}
