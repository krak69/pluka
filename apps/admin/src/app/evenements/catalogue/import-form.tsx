'use client';

import { Input } from '@pluka/ui';
import { useActionState } from 'react';

import type { ActionState } from '@/app/actions';
import { importRaceCatalogueAction } from '@/app/catalogue-actions';

const INITIAL: ActionState = {};

/** Import d'un fichier de courses : la lecture et les refus viennent du serveur. */
export function CatalogueImportForm() {
  const [state, action, pending] = useActionState(importRaceCatalogueAction, INITIAL);

  return (
    <form action={action} className="ad-form-narrow ad-catalogue-form">
      <Input
        id="catalogue-file"
        name="file"
        type="file"
        accept=".csv,.tsv,.txt,text/csv,text/plain"
        label="Fichier de courses (CSV)"
        required
        hint="Une ligne d’en-tête : nom ; ville ; pays ; mois ; site. Seul le nom est obligatoire. Pays en deux lettres (FR, CH), mois en chiffre ou en lettres. Une course déjà connue (même nom, même pays) est laissée telle quelle."
        error={state.fieldErrors?.['file']}
      />
      <Input
        id="catalogue-label"
        name="label"
        label="Origine de la liste"
        hint="Par exemple : Liste principale 2027, Candidats bêta."
        maxLength={120}
      />
      <div>
        <button type="submit" className="pk-btn pk-button-primary" disabled={pending}>
          {pending ? 'Import en cours…' : 'Importer'}
        </button>
      </div>
      {state.error === undefined ? null : (
        <p className="pk-field-error" role="alert">
          {state.error}
        </p>
      )}
      {state.done === undefined ? null : (
        <p className="ad-done" role="status">
          {state.done}
        </p>
      )}
    </form>
  );
}
