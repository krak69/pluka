import type { RaceRequestRecord } from '@pluka/db';
import Link from 'next/link';

import { Icon } from '@/components/icon';

/**
 * Ma saison — les courses demandées (0166, 00_PRODUCT_SPEC §4.2).
 *
 * Une course demandée n'a pas encore de fiche : ni date, ni épreuve, ni Plan.
 * Elle s'affiche à part, dans le même encart que les années, avec ce qu'on
 * sait d'elle et où elle en est : demandée, fiche en préparation puis
 * vérifiée, Plan ouvert. Aucun délai n'est promis pendant la bêta.
 */

const MONTHS = [
  'janvier',
  'février',
  'mars',
  'avril',
  'mai',
  'juin',
  'juillet',
  'août',
  'septembre',
  'octobre',
  'novembre',
  'décembre',
] as const;

const SHORT_MONTHS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
] as const;

const regions = new Intl.DisplayNames('fr', { type: 'region' });
const requestedOn = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'long',
  timeZone: 'Europe/Paris',
});

function country(code: string | null): string | null {
  if (code === null) return null;
  try {
    return regions.of(code) ?? code;
  } catch {
    return code;
  }
}

function meta(request: RaceRequestRecord): string {
  return [
    request.city,
    country(request.countryCode),
    request.month === null ? null : `en ${MONTHS[request.month - 1] ?? ''}`,
    `demandée le ${requestedOn.format(new Date(request.createdAt))}`,
  ]
    .filter((part): part is string => part !== null && part !== '')
    .join(' · ');
}

const STATUS_LABEL = {
  pending: 'Fiche en préparation',
  ready: 'Fiche publiée',
  declined: 'Pas de fiche pour l’instant',
} as const;

const STEPS = ['Demandée', 'Fiche préparée et vérifiée', 'Plan ouvert'] as const;

export function RequestedRaces({ requests }: { readonly requests: readonly RaceRequestRecord[] }) {
  if (requests.length === 0) return null;

  return (
    <section className="ss-year ss-pending" aria-labelledby="ss-pending-title">
      <header className="ss-year-head">
        <h2 id="ss-pending-title" className="ss-pending-title">
          En préparation
        </h2>
        <p className="pk-data ss-year-stats">
          {requests.length === 1
            ? '1 course demandée'
            : `${String(requests.length)} courses demandées`}
        </p>
      </header>

      <ul className="ss-races">
        {requests.map((request) => (
          <li key={request.id}>
            <RequestedRace request={request} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function RequestedRace({ request }: { readonly request: RaceRequestRecord }) {
  const nameId = `ss-request-${request.id}`;
  // Étape en cours : 1 tant que la fiche se prépare, 2 une fois publiée.
  const current = request.status === 'ready' ? 2 : 1;

  return (
    <article className="ss-race ss-request" aria-labelledby={nameId}>
      <p className="ss-date ss-request-date" aria-hidden="true">
        <Icon name="ClockCountdown" size={22} />
        <span className="pk-label ss-month">
          {request.month === null ? '—' : SHORT_MONTHS[request.month - 1]}
        </span>
      </p>

      <div className="ss-body">
        <p className="ss-head">
          <span id={nameId} className="ss-name">
            {request.name}
          </span>
          <span className={`pk-data ss-state ss-state-request-${request.status}`}>
            {STATUS_LABEL[request.status]}
          </span>
        </p>
        <p className="pk-data ss-meta">{meta(request)}</p>

        {request.status === 'declined' ? (
          <p className="ss-request-note">
            L’équipe PLUKA n’a pas pu préparer la fiche de cette course pour l’instant.
          </p>
        ) : (
          <>
            <ol className="ss-steps" aria-label="Où en est la fiche">
              {STEPS.map((step, index) => {
                const state = index < current ? 'done' : index === current ? 'current' : 'next';
                return (
                  <li key={step} className={`ss-step ss-step-${state}`}>
                    <span className="ss-step-mark" aria-hidden="true">
                      {state === 'done' ? <Icon name="Check" size={12} /> : null}
                    </span>
                    <span>
                      {step}
                      {state === 'current' ? (
                        <span className="pk-visually-hidden"> (en cours)</span>
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ol>
            <p className="ss-request-note">
              {request.status === 'ready'
                ? `La fiche${request.eventName === null ? '' : ` « ${request.eventName} »`} est en ligne : ajoute la course à ta saison pour démarrer ton Plan.`
                : 'PLUKA rassemble les informations officielles, puis une personne de l’équipe les vérifie. Ton Plan s’ouvrira dès la fiche publiée ; en attendant, ton profil trailer reste à ta main.'}
            </p>
          </>
        )}

        <div className="ss-actions">
          {request.status === 'ready' ? (
            <Link
              href={`/recherche?q=${encodeURIComponent(request.eventName ?? request.name)}`}
              className="pk-btn pk-button-primary"
            >
              Ajouter à ma saison
            </Link>
          ) : request.status === 'pending' ? (
            <Link href="/profil" className="pk-btn pk-button-secondary">
              Compléter mon profil trailer
            </Link>
          ) : null}
          {request.websiteUrl === null ? null : (
            <a
              href={request.websiteUrl}
              className="pk-link ss-request-site"
              target="_blank"
              rel="noreferrer noopener"
            >
              Site officiel
              <Icon name="ArrowUpRight" size={14} />
            </a>
          )}
        </div>
      </div>
    </article>
  );
}
