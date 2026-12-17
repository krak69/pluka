'use client';

import type { DiscardedFactCandidateRecord } from '@pluka/db';
import { StatusBadge } from '@pluka/ui';
import { useActionState } from 'react';

import { reopenCandidateAction, type ActionState } from '@/app/actions';
import { equipmentLine, valueLine } from '@/app/courses/[raceId]/revue/review-list';
import { factCategoryLabel } from '@/components/admin-status';

const INITIAL: ActionState = {};

const DATE = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Paris',
});

function discardedValue(candidate: DiscardedFactCandidateRecord): string {
  return candidate.category === 'equipment'
    ? equipmentLine(candidate.valueText, candidate.valueJson)
    : valueLine(candidate.valueText, candidate.valueNumber, candidate.unit);
}

function DiscardedRow({
  raceId,
  candidate,
}: {
  readonly raceId: string;
  readonly candidate: DiscardedFactCandidateRecord;
}) {
  const [state, reopen, reopening] = useActionState(reopenCandidateAction, INITIAL);
  const when = candidate.discardedAt === null ? null : DATE.format(new Date(candidate.discardedAt));
  const reopened = state.done !== undefined;

  return (
    <li className="ad-discarded-row" data-reopened={reopened ? 'true' : undefined}>
      <div className="ad-discarded-body">
        <span className="ad-review-line">
          <StatusBadge tone="neutral">
            {candidate.status === 'duplicate' ? 'Doublon' : 'Supprimée'}
          </StatusBadge>
          <span className="ad-review-category">{factCategoryLabel(candidate.category)}</span>
          <strong className="ad-discarded-value">{discardedValue(candidate)}</strong>
        </span>
        {when === null && candidate.discardNote === null ? null : (
          <span className="ad-discarded-meta">
            {when === null ? null : `Écartée le ${when}`}
            {when !== null && candidate.discardNote !== null ? ' · ' : null}
            {candidate.discardNote === null ? null : `motif : « ${candidate.discardNote} »`}
          </span>
        )}
        {candidate.excerpt === null ? null : (
          <span className="ad-review-excerpt" title={candidate.excerpt}>
            « {candidate.excerpt} »
            {candidate.sourceTitle === null ? '' : ` — ${candidate.sourceTitle}`}
            {candidate.pageNumber === null ? '' : `, p. ${candidate.pageNumber}`}
          </span>
        )}
        {state.error === undefined ? null : (
          <p className="pk-field-error" role="alert">
            {state.error}
          </p>
        )}
      </div>

      {reopened ? (
        <p className="ad-discarded-done" role="status">
          {state.done}
        </p>
      ) : (
        <form action={reopen} className="ad-discarded-action">
          <input type="hidden" name="raceId" value={raceId} />
          <input type="hidden" name="candidateId" value={candidate.candidateId} />
          <button type="submit" className="pk-btn pk-button-secondary" disabled={reopening}>
            {reopening ? 'Remise en revue…' : 'Remettre en revue'}
          </button>
        </form>
      )}
    </li>
  );
}

/**
 * Les propositions écartées — 0170.
 *
 * « Supprimer la proposition » et « Doublon » n'effacent rien. Placée en tête
 * de la revue pour être trouvée sans la chercher, mais repliée : on y vient
 * pour rattraper une erreur, pas pour relire. Remettre en revue ne publie
 * rien ; la proposition revient dans la liste en dessous.
 */
export function DiscardedCandidates({
  raceId,
  candidates,
}: {
  readonly raceId: string;
  readonly candidates: readonly DiscardedFactCandidateRecord[];
}) {
  if (candidates.length === 0) return null;

  return (
    <details className="ad-discarded">
      <summary className="ad-discarded-summary">
        <span className="ad-discarded-heading">
          <span className="ad-discarded-title">Écartées</span>
          <span className="ad-discarded-count">{candidates.length}</span>
        </span>
        <span className="ad-discarded-hint">
          Supprimées ou marquées doublon. Une erreur ? Remets-les en revue.
        </span>
      </summary>
      <ul className="ad-discarded-list">
        {candidates.map((candidate) => (
          <DiscardedRow key={candidate.candidateId} raceId={raceId} candidate={candidate} />
        ))}
      </ul>
    </details>
  );
}
