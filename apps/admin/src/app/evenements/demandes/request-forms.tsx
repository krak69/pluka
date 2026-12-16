'use client';

import { Button } from '@pluka/ui';
import { useActionState, useId, useState } from 'react';

import type { ActionState } from '@/app/actions';
import { declineRaceRequestsAction, resolveRaceRequestsAction } from '@/app/catalogue-actions';

const INITIAL: ActionState = {};

export interface PublishedEventOption {
  readonly id: string;
  readonly name: string;
}

function Outcome({ state }: { readonly state: ActionState }) {
  return (
    <>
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
    </>
  );
}

/**
 * Les deux gestes d'une course demandée : la rattacher à sa fiche publiée,
 * ce qui prévient chaque coureur par e-mail, ou la refuser — à part, en
 * rouge, après confirmation.
 */
export function RequestForms({
  groupKey,
  requests,
  events,
  suggestedEventId,
}: {
  readonly groupKey: string;
  readonly requests: number;
  readonly events: readonly PublishedEventOption[];
  readonly suggestedEventId: string | null;
}) {
  const id = useId();
  const [resolved, resolve, resolving] = useActionState(resolveRaceRequestsAction, INITIAL);
  const [declined, decline, declining] = useActionState(declineRaceRequestsAction, INITIAL);
  const [confirming, setConfirming] = useState(false);
  const runners = requests === 1 ? 'le coureur' : `les ${String(requests)} coureurs`;

  return (
    <div className="ad-request-forms">
      <form action={resolve} className="ad-request-resolve">
        <input type="hidden" name="groupKey" value={groupKey} />
        <div className="pk-field">
          <label className="pk-field-label" htmlFor={`${id}-event`}>
            Fiche publiée
          </label>
          <select
            id={`${id}-event`}
            name="eventId"
            className="pk-input"
            defaultValue={suggestedEventId ?? ''}
            required
          >
            <option value="" disabled>
              Choisir l’événement…
            </option>
            {events.map((event) => (
              <option key={event.id} value={event.id}>
                {event.name}
              </option>
            ))}
          </select>
        </div>
        <Button
          type="submit"
          variant="primary"
          disabled={resolving || events.length === 0}
          aria-busy={resolving}
        >
          {`Rattacher et prévenir ${runners}`}
        </Button>
        <Outcome state={resolved} />
      </form>

      <form action={decline} className="ad-request-decline">
        <input type="hidden" name="groupKey" value={groupKey} />
        {!confirming ? (
          <Button type="button" variant="secondary" onClick={() => setConfirming(true)}>
            Refuser
          </Button>
        ) : (
          <div className="ad-confirm-step" role="group" aria-label="Refuser la demande">
            <p className="pk-body">
              PLUKA ne préparera pas cette course. {runners.charAt(0).toUpperCase()}
              {runners.slice(1)} le {requests === 1 ? 'verra' : 'verront'} dans Ma saison, sans
              e-mail.
            </p>
            <div className="ad-confirm-actions">
              <Button
                type="submit"
                variant="destructive"
                disabled={declining}
                aria-busy={declining}
              >
                Confirmer le refus
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={declining}
                onClick={() => setConfirming(false)}
              >
                Annuler
              </Button>
            </div>
          </div>
        )}
        <Outcome state={declined} />
      </form>
    </div>
  );
}
