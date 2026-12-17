'use client';

import { Button } from '@pluka/ui';
import { useActionState, useId } from 'react';

import type { ActionState } from '@/app/actions';
import { launchRaceDiscoveryAction } from '@/app/catalogue-actions';

const INITIAL: ActionState = {};

/**
 * La lecture du site par l'IA — SOURCES_EXTRACTION §11.2, 0169. Elle part
 * seule à la première demande ; ici, on la relance, on la lance avant le
 * plafond du jour, ou on donne le site d'une course qui n'en avait pas. Un
 * bouton secondaire : le geste principal de la carte reste la fiche.
 */
export function DiscoveryForm({
  groupKey,
  status,
  hasSite,
  eventId,
}: {
  readonly groupKey: string;
  readonly status: string | null;
  readonly hasSite: boolean;
  /** Lancée depuis la page de l'événement (0172) : c'est elle qu'on rafraîchit. */
  readonly eventId?: string;
}) {
  const id = useId();
  const [state, action, pending] = useActionState(launchRaceDiscoveryAction, INITIAL);
  const running = status === 'queued' || status === 'running';

  const label =
    status === 'done'
      ? 'Relire le site'
      : status === 'failed'
        ? 'Relancer la lecture'
        : status === 'deferred'
          ? 'Lire maintenant'
          : 'Lire le site';

  return (
    <form action={action} className="ad-discovery-form">
      <input type="hidden" name="groupKey" value={groupKey} />
      {eventId === undefined ? null : <input type="hidden" name="eventId" value={eventId} />}
      {hasSite ? null : (
        <div className="pk-field">
          <label className="pk-field-label" htmlFor={`${id}-site`}>
            Site officiel
          </label>
          <input
            id={`${id}-site`}
            name="siteUrl"
            type="url"
            className="pk-input"
            placeholder="https://"
            autoComplete="off"
            required
          />
        </div>
      )}
      {running ? null : (
        <Button type="submit" variant="secondary" disabled={pending} aria-busy={pending}>
          {pending ? 'Lancement…' : label}
        </Button>
      )}
      {state.done === undefined ? null : (
        <p className="ad-done" role="status">
          {state.done}
        </p>
      )}
      {state.error === undefined ? null : (
        <p className="pk-field-error" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
