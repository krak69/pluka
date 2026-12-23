'use client';

import { Button } from '@pluka/ui';
import { useActionState, useId, useState } from 'react';

import type { ActionState } from '@/app/actions';
import {
  grantSupportEntitlementAction,
  revokeSupportEntitlementAction,
  setSupportEntitlementEndAction,
} from '@/app/support-entitlement-actions';

const INITIAL: ActionState = {};

function FieldError({ message }: { readonly message: string | undefined }) {
  return message === undefined ? null : (
    <p className="pk-field-error" role="alert">
      {message}
    </p>
  );
}

function FormOutcome({ state }: { readonly state: ActionState }) {
  return (
    <>
      {state.done === undefined ? null : (
        <p className="pk-body" role="status">
          {state.done}
        </p>
      )}
      {state.error === undefined || state.fieldErrors !== undefined ? null : (
        <p className="pk-field-error" role="alert">
          {state.error}
        </p>
      )}
    </>
  );
}

export interface GrantableRace {
  readonly participantRaceId: string;
  readonly label: string;
  /** Déjà couverte par un droit en cours : la base refuserait. */
  readonly covered: boolean;
}

/**
 * Accorder un droit — 04_ENTITLEMENTS §95-96, décision du 2026-12-16 : un
 * Race Pass sur une course du compte, ou le Pass Saison temporaire. Toujours une date
 * de fin et une raison interne.
 */
export function GrantSupportForm({
  userId,
  races,
  plusOpen,
  defaultEndsOn,
}: {
  readonly userId: string;
  readonly races: readonly GrantableRace[];
  /** Pass Saison déjà en cours : on le prolonge plutôt qu'en accorder un second. */
  readonly plusOpen: boolean;
  readonly defaultEndsOn: string;
}) {
  const [state, action, pending] = useActionState(grantSupportEntitlementAction, INITIAL);
  const openRaces = races.filter((race) => !race.covered);
  const [kind, setKind] = useState<'race_pass' | 'plus'>(
    openRaces.length > 0 ? 'race_pass' : 'plus',
  );
  const id = useId();
  const errors = state.fieldErrors ?? {};

  return (
    <form action={action} className="ad-form">
      <input type="hidden" name="userId" value={userId} />

      <fieldset className="ad-role-choices">
        <legend className="pk-field-label">Droit</legend>
        <label className="ad-role-choice">
          <input
            type="radio"
            name="kind"
            value="race_pass"
            checked={kind === 'race_pass'}
            disabled={openRaces.length === 0}
            onChange={() => setKind('race_pass')}
          />
          <span className="ad-role-choice-text">
            <span className="ad-role-choice-label">Race Pass</span>
            <span className="ad-role-choice-description">
              {openRaces.length === 0
                ? 'Aucune course de ce compte sans droit en cours.'
                : 'Toute la préparation, sur une course de ce compte.'}
            </span>
          </span>
        </label>
        <label className="ad-role-choice">
          <input
            type="radio"
            name="kind"
            value="plus"
            checked={kind === 'plus'}
            disabled={plusOpen}
            onChange={() => setKind('plus')}
          />
          <span className="ad-role-choice-text">
            <span className="ad-role-choice-label">Pass Saison temporaire</span>
            <span className="ad-role-choice-description">
              {plusOpen
                ? 'Ce compte a déjà un Pass Saison en cours.'
                : 'Tout PLUKA, sur toutes ses courses, jusqu’à la date de fin.'}
            </span>
          </span>
        </label>
        <FieldError message={errors['kind']} />
      </fieldset>

      {kind === 'race_pass' ? (
        <div className="pk-field">
          <label className="pk-field-label" htmlFor={`${id}-race`}>
            Course
          </label>
          <select id={`${id}-race`} name="participantRaceId" className="pk-input" required>
            {openRaces.map((race) => (
              <option key={race.participantRaceId} value={race.participantRaceId}>
                {race.label}
              </option>
            ))}
          </select>
          <FieldError message={errors['participantRaceId']} />
        </div>
      ) : null}

      <div className="pk-field">
        <label className="pk-field-label" htmlFor={`${id}-ends`}>
          Dernier jour d’accès
        </label>
        <input
          id={`${id}-ends`}
          name="endsOn"
          type="date"
          className="pk-input"
          defaultValue={defaultEndsOn}
          required
        />
        <FieldError message={errors['endsOn']} />
      </div>

      <div className="pk-field">
        <label className="pk-field-label" htmlFor={`${id}-reason`}>
          Raison interne
        </label>
        <textarea
          id={`${id}-reason`}
          name="reason"
          className="pk-input"
          rows={2}
          maxLength={500}
          aria-describedby={`${id}-reason-hint`}
          placeholder="Paiement débité sans accès, ticket du 16 décembre"
          required
        />
        <p id={`${id}-reason-hint`} className="pk-field-hint">
          Lue par l’équipe PLUKA seulement. Le coureur ne la voit pas.
        </p>
        <FieldError message={errors['reason']} />
      </div>

      <div>
        <Button
          type="submit"
          variant="primary"
          disabled={pending || (openRaces.length === 0 && plusOpen)}
          aria-busy={pending}
        >
          {pending ? 'Enregistrement…' : 'Accorder le droit'}
        </Button>
      </div>

      <FormOutcome state={state} />
    </form>
  );
}

/** Prolonger, ou avancer, la fin d'un droit accordé par PLUKA. */
export function SupportEndForm({
  userId,
  entitlementId,
  endsOn,
}: {
  readonly userId: string;
  readonly entitlementId: string;
  readonly endsOn: string;
}) {
  const [state, action, pending] = useActionState(setSupportEntitlementEndAction, INITIAL);
  const id = useId();

  return (
    <form action={action} className="ad-form">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="entitlementId" value={entitlementId} />
      <div className="pk-field">
        <label className="pk-field-label" htmlFor={`${id}-ends`}>
          Nouveau dernier jour
        </label>
        <input
          id={`${id}-ends`}
          name="endsOn"
          type="date"
          className="pk-input"
          defaultValue={endsOn}
          required
        />
        <FieldError message={state.fieldErrors?.['endsOn']} />
      </div>
      <div>
        <Button type="submit" variant="secondary" disabled={pending} aria-busy={pending}>
          Changer la fin
        </Button>
      </div>
      <FormOutcome state={state} />
    </form>
  );
}

/** Révoquer un droit accordé par PLUKA, avec une raison, en deux temps. */
export function SupportRevokeForm({
  userId,
  entitlementId,
}: {
  readonly userId: string;
  readonly entitlementId: string;
}) {
  const [state, action, pending] = useActionState(revokeSupportEntitlementAction, INITIAL);
  const [confirming, setConfirming] = useState(false);
  const id = useId();

  return (
    <form action={action} className="ad-form">
      <input type="hidden" name="userId" value={userId} />
      <input type="hidden" name="entitlementId" value={entitlementId} />
      <div className="pk-field">
        <label className="pk-field-label" htmlFor={`${id}-reason`}>
          Raison de la révocation
        </label>
        <input
          id={`${id}-reason`}
          name="reason"
          className="pk-input"
          maxLength={500}
          placeholder="Accordé au mauvais compte"
          required
        />
        <FieldError message={state.fieldErrors?.['reason']} />
      </div>

      {!confirming ? (
        <div>
          <Button type="button" variant="destructive" onClick={() => setConfirming(true)}>
            Révoquer
          </Button>
        </div>
      ) : (
        <div className="ad-confirm-step" role="group" aria-label="Révoquer">
          <p className="pk-body">
            Le droit s’arrête dès maintenant. La préparation du coureur reste la sienne ; ce qui
            dépendait de ce droit repasse en lecture seule.
          </p>
          <div className="ad-confirm-actions">
            <Button type="submit" variant="destructive" disabled={pending} aria-busy={pending}>
              Confirmer
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => setConfirming(false)}
            >
              Annuler
            </Button>
          </div>
        </div>
      )}

      <FormOutcome state={state} />
    </form>
  );
}
