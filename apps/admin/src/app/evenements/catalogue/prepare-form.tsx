'use client';

import { Button } from '@pluka/ui';
import { useActionState } from 'react';

import type { ActionState } from '@/app/actions';
import { launchRaceDiscoveryAction } from '@/app/catalogue-actions';

const INITIAL: ActionState = {};

/**
 * Préparer la fiche d'une course du catalogue sans attendre de demande —
 * SOURCES_EXTRACTION §11.2 (décision du 2026-12-18), 0174. Le geste lance la
 * lecture du site par l'IA ; la fiche à valider s'ouvre ensuite depuis la
 * ligne, préremplie avec sa proposition. Rien n'est créé ici.
 */
export function PrepareForm({
  groupKey,
  retry,
}: {
  readonly groupKey: string;
  /** La dernière lecture a échoué : le même geste la relance. */
  readonly retry: boolean;
}) {
  const [state, action, pending] = useActionState(launchRaceDiscoveryAction, INITIAL);

  return (
    <form action={action} className="ad-catalogue-prepare">
      <input type="hidden" name="groupKey" value={groupKey} />
      <Button type="submit" variant="secondary" disabled={pending} aria-busy={pending}>
        {pending ? 'Lancement…' : retry ? 'Relancer la lecture' : 'Préparer la fiche'}
      </Button>
      {state.error === undefined ? null : (
        <p className="pk-field-error" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
