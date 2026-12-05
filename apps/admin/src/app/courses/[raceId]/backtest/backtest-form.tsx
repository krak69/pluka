'use client';

import { Input } from '@pluka/ui';
import { useActionState } from 'react';

import type { ActionState } from '@/app/actions';
import { runRaceIntelligenceBacktestAction } from '@/app/console-actions';

const INITIAL: ActionState = {};

/**
 * Import des passages réels — RI17. Aucune validation locale : le format, le
 * nombre de lignes et les droits sont jugés par `runRaceIntelligenceBacktest`,
 * et le refus s'affiche contre le champ.
 */
export function BacktestForm({ raceId }: { readonly raceId: string }) {
  const [state, action, pending] = useActionState(runRaceIntelligenceBacktestAction, INITIAL);

  return (
    <form action={action} className="ad-backtest-form">
      <input type="hidden" name="raceId" value={raceId} />

      <Input
        id="backtest-passages"
        name="passages"
        type="file"
        accept=".csv,text/csv,text/plain"
        label="Temps de passage réels (CSV)"
        required
        hint="Une ligne par coureur, une colonne par point nommé comme dans PLUKA, en temps écoulé depuis le départ (2:05 ou 26:10:30). Une colonne « Vague » décale le départ. Les autres colonnes — nom, dossard — ne sont pas lues ; le fichier n’est pas conservé."
        error={state.fieldErrors?.['csv']}
      />

      <Input
        id="backtest-source"
        name="sourceLabel"
        label="Source des résultats"
        required
        hint="Par exemple : résultats officiels transmis par l’organisation le 14 juin 2027."
        error={state.fieldErrors?.['sourceLabel']}
      />

      <label className="ad-wp-drop-bag">
        <input type="checkbox" name="rightsConfirmed" required />
        <span>PLUKA a le droit d’utiliser ces résultats pour calibrer son analyse.</span>
      </label>
      {state.fieldErrors?.['rightsConfirmed'] === undefined ? null : (
        <p className="pk-field-error" role="alert">
          {state.fieldErrors['rightsConfirmed']}
        </p>
      )}

      <div>
        <button type="submit" className="pk-btn pk-button-primary" disabled={pending}>
          {pending ? 'Comparaison en cours…' : 'Comparer à la prévision'}
        </button>
      </div>

      {state.error === undefined ? null : (
        <p className="pk-field-error" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
