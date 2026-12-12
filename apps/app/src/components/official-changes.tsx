'use client';

import { useActionState } from 'react';

import type { ActionState } from '@/app/actions';
import { acknowledgeOfficialChangesAction } from '@/app/official-change-actions';
import { OFFICIAL_CHANGES_ANCHOR, type OfficialChangeLine } from '@/lib/official-changes';

const INITIAL: ActionState = {};

/**
 * « Changements officiels » — 00_PRODUCT_SPEC §17.4 et §35, migration 0149.
 *
 * Ce que l'organisation a republié et qui concerne la course du coureur : la
 * valeur d'avant, celle d'après, le jour. Les changements pas encore consultés
 * portent un liseré Aube, la marque de ce qui attend le coureur ; il les
 * referme lui-même. Rien n'a été modifié à sa place, et l'écran le dit.
 */
export function OfficialChanges({
  participantRaceId,
  lines,
}: {
  readonly participantRaceId: string;
  readonly lines: readonly OfficialChangeLine[];
}) {
  const [state, acknowledge, pending] = useActionState(acknowledgeOfficialChangesAction, INITIAL);
  const unseen = lines.filter((line) => !line.seen).length;

  return (
    <section
      id={OFFICIAL_CHANGES_ANCHOR}
      className="rf-card oc-card"
      data-unseen={unseen > 0 ? 'true' : undefined}
      aria-labelledby="oc-title"
    >
      <h2 id="oc-title" className="rf-card-title">
        Changements officiels
      </h2>
      {unseen > 0 ? (
        <p className="pk-body">
          {unseen > 1
            ? `${String(unseen)} informations de ta course ont changé.`
            : 'Une information de ta course a changé.'}{' '}
          Rien n’a été modifié à ta place : relis ton Plan et ta préparation, et ajuste ce qui doit
          l’être.
        </p>
      ) : null}
      <ul className="oc-list">
        {lines.map((line) => (
          <li key={line.id} className="oc-row" data-seen={line.seen ? 'true' : 'false'}>
            <span className="oc-head">
              <span className="oc-label">{line.label}</span>
              <span className="oc-day">
                {line.seen ? '' : 'Nouveau · '}
                {line.day}
              </span>
            </span>
            <span className="oc-values">
              {line.after === null ? (
                <>
                  <span className="oc-before">{line.before ?? '—'}</span>{' '}
                  <strong>retirée par l’organisation</strong>
                </>
              ) : line.before === null ? (
                <>
                  Nouvelle information : <strong>{line.after}</strong>
                </>
              ) : (
                <>
                  <span className="oc-before">{line.before}</span>
                  <span aria-hidden="true"> → </span>
                  <span className="oc-sr"> devient </span>
                  <strong>{line.after}</strong>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
      {unseen > 0 ? (
        <form action={acknowledge} className="oc-actions">
          <input type="hidden" name="participantRaceId" value={participantRaceId} />
          <button type="submit" className="pk-btn pk-button-secondary" disabled={pending}>
            J’ai pris connaissance
          </button>
          {state.error === undefined ? null : (
            <p className="pk-field-error" role="alert">
              {state.error}
            </p>
          )}
        </form>
      ) : null}
    </section>
  );
}
