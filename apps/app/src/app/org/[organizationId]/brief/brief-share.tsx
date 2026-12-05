'use client';

import type { OrganizerBriefShare } from '@pluka/domain';
import { useActionState, useId, useState } from 'react';

import {
  revokeBriefAction,
  shareBriefAction,
  type BriefShareState,
} from '@/app/org/[organizationId]/brief/actions';

const NOTHING: BriefShareState = {};

function day(instant: string | number): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'Europe/Paris',
  }).format(new Date(instant));
}

/** Le lien expire à minuit : le dernier jour où il s'ouvre est la veille. */
function lastDay(expiresAt: string): string {
  return day(Date.parse(expiresAt) - 1);
}

/**
 * Partager le Brief sans compte — décisions du 2026-12-05. Un seul lien actif
 * par édition ; en créer un nouveau coupe l'ancien. Le lien n'est montré
 * qu'une fois : la base n'en garde que l'empreinte.
 */
export function BriefShare({
  organizationId,
  editionId,
  share,
  canShare,
}: {
  readonly organizationId: string;
  readonly editionId: string;
  readonly share: OrganizerBriefShare | null;
  readonly canShare: boolean;
}) {
  const [created, create, creating] = useActionState(shareBriefAction, NOTHING);
  const [revoked, revoke, revoking] = useActionState(revokeBriefAction, NOTHING);
  const [copied, setCopied] = useState(false);
  const id = useId();
  const active = share !== null && !share.expired;
  const fresh = created.link !== undefined && active ? created.link : null;
  const error = created.error ?? revoked.error;

  const hidden = (
    <>
      <input type="hidden" name="organizationId" value={organizationId} />
      <input type="hidden" name="editionId" value={editionId} />
    </>
  );

  return (
    <section className="ob-share" aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`} className="pk-label">
        Partager avec votre équipe
      </h2>
      <p className="ob-share-text">
        Un lien sans compte PLUKA, valable jusqu’au lendemain de la course. Il ne montre que ce
        Brief : des données agrégées, aucune information personnelle de coureur.
      </p>

      {fresh !== null ? (
        <div className="ob-share-fresh">
          <label className="pk-visually-hidden" htmlFor={`${id}-url`}>
            Lien du Brief
          </label>
          <input
            id={`${id}-url`}
            className="pk-input"
            value={fresh}
            readOnly
            onFocus={(event) => event.currentTarget.setSelectionRange(0, fresh.length)}
          />
          <button
            type="button"
            className="pk-btn pk-button-secondary"
            onClick={() => {
              void navigator.clipboard.writeText(fresh).then(() => setCopied(true));
            }}
          >
            {copied ? 'Lien copié' : 'Copier le lien'}
          </button>
          <p className="ob-share-hint" role="status">
            Copiez-le maintenant : pour votre sécurité, PLUKA ne pourra plus l’afficher.
          </p>
        </div>
      ) : share === null ? null : share.expired ? (
        <p className="ob-share-hint">
          Le dernier lien a expiré après le {lastDay(share.expiresAt)}.
        </p>
      ) : (
        <p className="ob-share-hint">
          Lien actif depuis le {day(share.createdAt)}, valable jusqu’au {lastDay(share.expiresAt)}{' '}
          inclus ·{' '}
          {share.openCount === 0
            ? 'pas encore ouvert'
            : `${String(share.openCount)} ${share.openCount === 1 ? 'ouverture' : 'ouvertures'}`}
          .
        </p>
      )}

      {canShare ? (
        <div className="ob-share-actions">
          <form action={create}>
            {hidden}
            <button type="submit" className="pk-btn pk-button-secondary" disabled={creating}>
              {active ? 'Nouveau lien' : 'Créer le lien'}
            </button>
          </form>
          {active ? (
            <form action={revoke}>
              {hidden}
              <button type="submit" className="pk-btn pk-button-ghost" disabled={revoking}>
                Révoquer le lien
              </button>
            </form>
          ) : null}
        </div>
      ) : (
        <p className="ob-share-hint">
          Seuls le propriétaire et les administrateurs de l’organisation créent ou révoquent ce
          lien.
        </p>
      )}
      {active && canShare ? <p className="ob-share-hint">Un nouveau lien coupe l’ancien.</p> : null}
      {error === undefined ? null : (
        <p className="pk-field-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** `onDark` : sur une bande sombre, le bouton discret de la bande. */
export function PrintButton({ onDark = false }: { readonly onDark?: boolean }) {
  return (
    <button
      type="button"
      className={`pk-btn ${onDark ? 'pk-button-ghost-dark' : 'pk-button-secondary'} ob-print`}
      onClick={() => window.print()}
    >
      Imprimer
    </button>
  );
}
