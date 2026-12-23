'use client';

import { useActionState, useEffect, useRef } from 'react';

import type { EquipmentActionState } from '@/app/(shell)/courses/[participantRaceId]/preparation/materiel/actions';

const INITIAL: EquipmentActionState = {};

/**
 * Ajout d'une pièce personnelle — prototype, « Ajouter un élément à mon
 * matériel… ». Le même formulaire pour une course et pour une sortie : l'action
 * et ses champs cachés (la course ou la sortie) viennent de la page.
 */
export function AddEquipmentForm({
  action,
  fields,
  savesToLibrary,
  saveLabel,
  placeholder,
}: {
  readonly action: (
    previous: EquipmentActionState,
    form: FormData,
  ) => Promise<EquipmentActionState>;
  readonly fields: Readonly<Record<string, string>>;
  /** Avec le Pass Saison : une case décide si la pièce rejoint aussi « Mon matériel ». */
  readonly savesToLibrary: boolean;
  readonly saveLabel: string;
  /** Ce que le champ propose d'ajouter : à « mon matériel » d'une course, à une sortie. */
  readonly placeholder: string;
}) {
  const [state, add, pending] = useActionState(action, INITIAL);
  const form = useRef<HTMLFormElement>(null);

  // Une pièce ajoutée vide le champ ; un refus le laisse tel quel, à corriger.
  useEffect(() => {
    if (!pending && state.error === undefined) form.current?.reset();
  }, [pending, state]);

  return (
    <form ref={form} action={add} className="eq-add">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <label htmlFor="eq-new" className="pk-visually-hidden">
        {placeholder.replace(/…$/u, '')}
      </label>
      <input
        id="eq-new"
        name="label"
        className="eq-add-input"
        placeholder={placeholder}
        maxLength={120}
        required
        aria-describedby={state.error === undefined ? undefined : 'eq-add-error'}
      />
      <button type="submit" className="pk-btn pk-button-primary eq-add-button" disabled={pending}>
        + Ajouter
      </button>
      {savesToLibrary ? (
        <label className="eq-add-save">
          <input type="checkbox" name="saveToLibrary" defaultChecked />
          <span>{saveLabel}</span>
        </label>
      ) : null}
      {state.error === undefined ? null : (
        <p id="eq-add-error" className="pk-field-error eq-add-error" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
