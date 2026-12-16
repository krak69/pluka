import type { RaceCatalogueSearchRecord } from '@pluka/db';
import { searchRaceCatalogue, searchRaces } from '@pluka/domain';
import { EmptyState } from '@pluka/ui';
import Link from 'next/link';

import { requestCatalogueRaceAction, requestUnlistedRaceAction } from './actions';
import { SpaceBand } from '@/components/course-band';
import { Icon } from '@/components/icon';
import { raceCatalogueContext } from '@/lib/race-catalogue';
import { raceContext } from '@/lib/race-information';
import { getSession } from '@/lib/session';

/**
 * Trouver ma course — `05_ROUTES_FLOWS.md` §5.3.
 *
 * La recherche est dans l'URL, pas dans un état : une recherche se partage, se
 * recharge et revient par le bouton « précédent ». Le formulaire est donc un
 * `GET`, et la page n'a besoin d'aucun JavaScript.
 *
 * Aucun résultat inventé : sans requête, la page explique ce qu'elle attend.
 *
 * La recherche ignore casse, accents, espaces et tirets (0166). Sous les
 * fiches publiées viennent les courses du catalogue, que PLUKA connaît sans
 * en avoir encore la fiche : le coureur les demande, et peut signaler une
 * course absente — 00_PRODUCT_SPEC §4.2.
 */

const MONTH_NAMES = [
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

function catalogueMeta(entry: RaceCatalogueSearchRecord): string {
  return [
    entry.city,
    entry.countryCode,
    entry.usualMonth === null ? null : `en ${MONTH_NAMES[entry.usualMonth - 1] ?? ''}`,
  ]
    .filter((part): part is string => part !== null && part !== '')
    .join(' · ');
}

const OUTCOME_MESSAGES = {
  ok: 'PLUKA prépare la fiche de cette course et une personne de l’équipe la vérifie avant de la publier. Elle t’attend dans Ma saison ; ton Plan s’ouvrira dès la fiche publiée.',
  limite: 'Tu as déjà demandé dix courses ces dernières 24 heures. Réessaie demain.',
  invalide:
    'La demande n’est pas partie : vérifie le nom (deux caractères au moins), l’adresse du site (https://…) et le mois.',
} as const;

export const metadata = { title: 'Trouver ma course' };

export default async function SearchPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly q?: string; readonly demande?: string }>;
}) {
  const { q, demande } = await searchParams;
  const term = (q?.trim() ?? '').slice(0, 120);
  const session = await getSession();

  /* `searchRacesQuerySchema` demande deux caractères : inutile d'appeler avant. */
  const [results, catalogue] =
    term.length < 2
      ? [[], []]
      : await Promise.all([
          searchRaces(await raceContext(), { query: term }),
          session === null
            ? Promise.resolve([])
            : searchRaceCatalogue(raceCatalogueContext(session), { query: term }),
        ]);
  const outcome =
    demande === 'ok' || demande === 'limite' || demande === 'invalide' ? demande : null;

  return (
    <div className="ap-page rn-page">
      <SpaceBand
        eyebrow="Ma saison"
        title="Trouver ma course"
        lead="Cherche ta course par le nom de l’événement, puis ajoute-la à ta saison pour préparer ton Plan."
      />

      <section className="so-card rp-card rp-search-card" aria-label="Recherche">
        <form method="get" className="rp-search-form" role="search">
          <label className="pk-field-label" htmlFor="q">
            Nom de la course
          </label>
          <div className="rp-search-row">
            <span className="rp-search-input">
              <Icon name="MagnifyingGlass" size={18} />
              <input
                id="q"
                name="q"
                type="search"
                className="pk-input"
                defaultValue={term}
                placeholder="SaintéLyon, Grand Raid, Wildstrubel…"
                autoComplete="off"
              />
            </span>
            <button type="submit" className="pk-btn pk-button-primary">
              Chercher
            </button>
          </div>
          <p className="rp-search-hint">Accents, espaces et tirets ne comptent pas.</p>
        </form>
      </section>

      {outcome === null ? null : (
        <section
          id="demande"
          className={`so-card rp-card rp-outcome${outcome === 'ok' ? '' : ' is-warning'}`}
          role="status"
        >
          <Icon name={outcome === 'ok' ? 'CheckCircle' : 'Warning'} size={22} />
          <div className="rp-outcome-body">
            <p className="rp-outcome-title">
              {outcome === 'ok' ? 'Demande envoyée' : 'Demande non envoyée'}
            </p>
            <p className="rp-outcome-text">{OUTCOME_MESSAGES[outcome]}</p>
            {outcome === 'ok' ? (
              <Link href="/saison" className="pk-link rp-outcome-link">
                Voir Ma saison
                <Icon name="ArrowRight" size={14} />
              </Link>
            ) : null}
          </div>
        </section>
      )}

      {term.length < 2 ? (
        <EmptyState
          label="Recherche"
          title="Cherche ta course par son nom."
          detail="Une épreuve privée s’ouvre par le lien que l’organisation t’a envoyé."
        >
          <p>
            Saisis le nom de l’événement — PLUKA affiche ensuite ses épreuves, avec leur distance et
            leur dénivelé.
          </p>
        </EmptyState>
      ) : results.length === 0 && catalogue.length === 0 ? (
        <EmptyState
          label="Recherche"
          title={`Aucune course ne correspond à « ${term} ».`}
          detail="Une épreuve privée ne sort jamais d’une recherche : elle s’ouvre par le lien de l’organisation ou par une invitation."
        >
          <p>Essaie un mot plus court, ou signale ta course à PLUKA ci-dessous.</p>
        </EmptyState>
      ) : (
        <div className="rp-results">
          {results.map((result) => (
            <section
              key={result.event.id}
              className="so-card rp-card"
              aria-labelledby={`rp-event-${result.event.id}`}
            >
              <header className="rp-card-head">
                <h2 id={`rp-event-${result.event.id}`} className="so-card-title">
                  {result.event.name}
                </h2>
                <span className="pk-data rp-card-tag">Édition {result.edition.year}</span>
              </header>

              <ul className="rp-rows">
                {result.races.map((race) => (
                  <li key={race.id}>
                    <Link
                      href={`/epreuves/${result.event.slug}/${result.edition.slug}/${race.slug}`}
                      className="rp-row rp-row-link"
                    >
                      <span className="rp-row-text">
                        <span className="rp-row-name">{race.name}</span>
                        <span className="pk-data rp-row-meta">
                          {race.distanceKm} km
                          {race.elevationGainM === null
                            ? ''
                            : ` · ${String(race.elevationGainM)} m D+`}
                        </span>
                      </span>
                      <Icon name="CaretRight" size={18} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {catalogue.length === 0 ? null : (
            <section className="so-card rp-card" aria-labelledby="rp-catalogue-title">
              <header className="rp-card-head rp-card-head-stack">
                <h2 id="rp-catalogue-title" className="so-card-title">
                  Pas encore préparées sur PLUKA
                </h2>
                <p className="so-card-sub">
                  PLUKA connaît ces courses mais n’a pas encore leur fiche. Demande la tienne :
                  l’équipe rassemble les informations officielles et les vérifie avant de publier.
                </p>
              </header>
              <ul className="rp-rows">
                {catalogue.map((entry) => (
                  <li key={entry.id} className="rp-row">
                    <span className="rp-row-text">
                      <span className="rp-row-name">{entry.name}</span>
                      <span className="pk-data rp-row-meta">{catalogueMeta(entry)}</span>
                    </span>
                    {entry.requested ? (
                      <span className="pk-data rp-requested">
                        <Icon name="Check" size={14} />
                        Demandée
                      </span>
                    ) : (
                      <form action={requestCatalogueRaceAction}>
                        <input type="hidden" name="entryId" value={entry.id} />
                        <input type="hidden" name="q" value={term} />
                        <button type="submit" className="pk-btn pk-button-secondary">
                          Je cours cette course
                        </button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {term.length < 2 || session === null ? null : (
        <section className="so-card rp-card rp-unlisted-card">
          <details className="rp-unlisted" open={results.length === 0 && catalogue.length === 0}>
            <summary className="rp-unlisted-summary">
              <Icon name="Plus" size={18} />
              <span className="rp-unlisted-label">
                <span className="rp-row-name">Ma course n’est pas sur PLUKA</span>
                <span className="rp-row-meta">Dis-nous laquelle, l’équipe prépare sa fiche.</span>
              </span>
              <Icon name="CaretDown" size={18} />
            </summary>
            <form action={requestUnlistedRaceAction} className="rp-unlisted-form">
              <input type="hidden" name="q" value={term} />
              <div className="rp-field rp-field-wide">
                <label className="pk-field-label" htmlFor="rp-unlisted-name">
                  Nom de la course
                </label>
                <input
                  id="rp-unlisted-name"
                  name="name"
                  className="pk-input"
                  defaultValue={term}
                  required
                  minLength={2}
                  maxLength={160}
                />
              </div>
              <div className="rp-field">
                <label className="pk-field-label" htmlFor="rp-unlisted-site">
                  Site officiel <span className="rp-optional">facultatif</span>
                </label>
                <input
                  id="rp-unlisted-site"
                  name="websiteUrl"
                  type="url"
                  className="pk-input"
                  placeholder="https://"
                  maxLength={500}
                />
              </div>
              <div className="rp-field">
                <label className="pk-field-label" htmlFor="rp-unlisted-month">
                  Mois de la course <span className="rp-optional">facultatif</span>
                </label>
                <input id="rp-unlisted-month" name="month" type="month" className="pk-input" />
              </div>
              <p className="rp-unlisted-note">Aucun délai n’est promis pendant la bêta.</p>
              <div className="rp-field-wide">
                <button type="submit" className="pk-btn pk-button-primary">
                  Demander cette course
                </button>
              </div>
            </form>
          </details>
        </section>
      )}
    </div>
  );
}
