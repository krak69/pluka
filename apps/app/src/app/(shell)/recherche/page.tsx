import type { RaceCatalogueSearchRecord } from '@pluka/db';
import { searchRaceCatalogue, searchRaces } from '@pluka/domain';
import { EmptyState } from '@pluka/ui';
import Link from 'next/link';

import { requestCatalogueRaceAction, requestUnlistedRaceAction } from './actions';
import { SpaceBand } from '@/components/course-band';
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
  ok: 'C’est noté. PLUKA prépare la fiche de cette course, et une personne de l’équipe la vérifie avant de la publier. Ta demande apparaît dans Ma saison ; ton Plan s’ouvrira dès la fiche publiée.',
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

      <form method="get" className="rp-search-form">
        <label className="pk-field-label" htmlFor="q">
          Nom de la course
        </label>
        <div className="rp-search-row">
          <input
            id="q"
            name="q"
            className="pk-input"
            defaultValue={term}
            placeholder="Wildstrubel by UTMB"
            autoComplete="off"
          />
          <button type="submit" className="pk-btn pk-button-primary">
            Chercher
          </button>
        </div>
      </form>

      {outcome === null ? null : (
        <p
          id="demande"
          className={outcome === 'ok' ? 'rp-request-outcome' : 'rp-request-outcome is-warning'}
          role="status"
        >
          {OUTCOME_MESSAGES[outcome]}
        </p>
      )}

      {term.length < 2 ? (
        <EmptyState
          label="Recherche"
          title="Cherche ta course par son nom."
          detail="La recherche porte sur le nom de l’événement, sans tenir compte des accents, des espaces ni des tirets. Une épreuve privée s’ouvre par le lien que l’organisation t’a envoyé."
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
            <section key={result.event.id} className="rp-result">
              <h2 className="pk-h2">{result.event.name}</h2>
              <p className="rp-result-edition">Édition {result.edition.year}</p>

              <ul className="rp-result-races">
                {result.races.map((race) => (
                  <li key={race.id}>
                    <Link
                      href={`/epreuves/${result.event.slug}/${result.edition.slug}/${race.slug}`}
                      className="rp-result-race"
                    >
                      <span className="rp-result-race-name">{race.name}</span>
                      <span className="rp-result-race-meta">
                        {race.distanceKm} km
                        {race.elevationGainM === null
                          ? ''
                          : ` · ${String(race.elevationGainM)} m D+`}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          {catalogue.length === 0 ? null : (
            <section className="rp-result" aria-labelledby="rp-catalogue-title">
              <h2 id="rp-catalogue-title" className="pk-h2">
                Pas encore préparées sur PLUKA
              </h2>
              <p className="rp-catalogue-lead">
                PLUKA connaît ces courses mais n’a pas encore leur fiche. Demande la tienne :
                l’équipe la prépare et la vérifie avant de la publier.
              </p>
              <ul className="rp-result-races">
                {catalogue.map((entry) => (
                  <li key={entry.id} className="rp-catalogue-entry">
                    <span className="rp-catalogue-text">
                      <span className="rp-result-race-name">{entry.name}</span>
                      <span className="rp-result-race-meta">{catalogueMeta(entry)}</span>
                    </span>
                    {entry.requested ? (
                      <span className="rp-catalogue-requested">
                        Demandée · fiche en préparation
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
        <details className="rp-unlisted" open={results.length === 0 && catalogue.length === 0}>
          <summary className="rp-unlisted-summary">Ma course n’est pas sur PLUKA</summary>
          <form action={requestUnlistedRaceAction} className="rp-form rp-unlisted-form">
            <input type="hidden" name="q" value={term} />
            <p className="rp-catalogue-lead">
              Dis-nous laquelle : l’équipe cherche sa fiche officielle et la prépare. Aucun délai
              n’est promis pendant la bêta.
            </p>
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
            <label className="pk-field-label" htmlFor="rp-unlisted-site">
              Site officiel (si tu le connais)
            </label>
            <input
              id="rp-unlisted-site"
              name="websiteUrl"
              type="url"
              className="pk-input"
              placeholder="https://"
              maxLength={500}
            />
            <label className="pk-field-label" htmlFor="rp-unlisted-month">
              Mois de la course (si tu le connais)
            </label>
            <input id="rp-unlisted-month" name="month" type="month" className="pk-input" />
            <div>
              <button type="submit" className="pk-btn pk-button-primary">
                Demander cette course
              </button>
            </div>
          </form>
        </details>
      )}
    </div>
  );
}
