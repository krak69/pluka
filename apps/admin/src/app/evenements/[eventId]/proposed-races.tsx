import {
  checkProposedRace,
  missingProposedRaces,
  timezoneOfCountry,
  type CheckedRace,
  type EventRaceDiscoveryView,
  type ProposedRaceView,
} from '@pluka/domain';

import { DiscoveryForm } from '@/app/evenements/demandes/discovery-form';
import { countsLine, type ShownLevel } from '@/lib/verification';

import { CreateRaceForm } from './forms';

const DAY = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

function statusLine(view: EventRaceDiscoveryView, hasSite: boolean): string {
  switch (view.discovery?.status) {
    case 'queued':
    case 'running':
      return 'Lecture du site en cours… La proposition arrive dans quelques minutes.';
    case 'deferred':
      return 'Lecture prévue : le plafond du jour est atteint. « Lire maintenant » la lance tout de suite.';
    case 'failed':
      return 'La dernière lecture du site a échoué. Relance-la, ou ajoute les épreuves à la main.';
    case 'done':
      return 'Le site officiel a été lu. Seules les épreuves absentes de la fiche sont proposées.';
    default:
      return hasSite
        ? 'Le site officiel n’a pas encore été lu. L’IA propose les épreuves, tu choisis celles à ajouter.'
        : 'Donne le site officiel pour que l’IA propose les épreuves.';
  }
}

/** « 156 km · D+ 4 000 m · 6 déc. 2027 à 23:30 » : ce que la lecture a prouvé, rien d'autre. */
function raceLine(race: ProposedRaceView): string {
  return [
    race.distanceKm === null ? null : `${race.distanceKm.value.toLocaleString('fr-FR')} km`,
    race.elevationGainM === null
      ? null
      : `D+ ${race.elevationGainM.value.toLocaleString('fr-FR')} m`,
    race.startDate === null
      ? null
      : `${DAY.format(new Date(`${race.startDate.value}T00:00:00Z`))}${
          race.startTime === null ? '' : ` à ${race.startTime.value}`
        }`,
  ]
    .filter((part) => part !== null)
    .join(' · ');
}

/** « 3 confirmées · 1 à vérifier » : le niveau d'une épreuve proposée, d'un coup d'œil. */
function checkLine(checked: CheckedRace): string {
  const counts: Partial<Record<ShownLevel, number>> = {};
  // Le fuseau n'est pas dans ce formulaire : il suit l'édition.
  const { timezone: _timezone, ...fields } = checked;
  for (const field of Object.values(fields)) {
    if (field.level === 'absent') continue;
    counts[field.level] = (counts[field.level] ?? 0) + 1;
  }
  return countsLine(counts);
}

/**
 * Les épreuves proposées par la lecture du site, sur l'édition d'un événement
 * né d'une course demandée — SOURCES_EXTRACTION §11.2, décision du 2026-12-17.
 *
 * N'apparaît que pour un tel événement. Ne propose que les épreuves absentes
 * de l'édition ; chacune s'ajoute par le formulaire habituel, prérempli. Rien
 * n'est créé sans ce geste, rien d'existant n'est modifié.
 */
export function ProposedRaces({
  view,
  eventId,
  editionId,
  editionYear,
  defaultDate,
  editionEnd,
  existingNames,
}: {
  readonly view: EventRaceDiscoveryView;
  readonly eventId: string;
  readonly editionId: string;
  readonly editionYear: number;
  readonly defaultDate: string;
  readonly editionEnd: string | null;
  readonly existingNames: readonly string[];
}) {
  const discovery = view.discovery;
  const hasSite = (discovery?.siteUrl ?? '') !== '' || view.knownSite !== null;
  const proposal = discovery?.status === 'done' ? discovery.proposal : null;
  const missing = proposal === null ? [] : missingProposedRaces(proposal, existingNames);
  const proposedYear = proposal?.edition.startDate?.value.slice(0, 4) ?? null;

  return (
    <section className="ad-proposed-races" aria-labelledby={`proposees-${editionId}`}>
      <div className="ad-proposed-races-head">
        <h4 id={`proposees-${editionId}`} className="ad-org-subtitle">
          Épreuves lues sur le site officiel
        </h4>
        <p className="ad-org-panel-lede">{statusLine(view, hasSite)}</p>
        <DiscoveryForm
          groupKey={view.groupKey}
          status={discovery?.status ?? null}
          hasSite={hasSite}
          eventId={eventId}
        />
      </div>

      {proposal === null ? null : missing.length === 0 ? (
        <p className="ad-org-panel-lede">
          Toutes les épreuves lues sur le site sont déjà sur la fiche.
        </p>
      ) : (
        <>
          <p className="pk-body ad-proposal-note">
            <strong>Proposition IA.</strong> {missing.length} épreuve
            {missing.length > 1 ? 's' : ''} du site {missing.length > 1 ? 'manquent' : 'manque'} à
            la fiche. Ouvre-en une : le formulaire est prérempli, la phrase source et le niveau de
            vérification sous chaque valeur.
            {proposedYear !== null && proposedYear !== String(editionYear)
              ? ` Attention : le site décrit l’édition ${proposedYear}, pas ${editionYear}.`
              : ''}
          </p>
          <ul className="ad-proposed-race-list">
            {missing.map((race) => {
              const line = raceLine(race);
              const checked = checkProposedRace(race, {
                races: proposal?.races ?? [],
                editionStart: defaultDate,
                editionEnd,
                timezone: timezoneOfCountry(null),
              });
              const levels = checkLine(checked);
              return (
                <li key={race.name.value}>
                  <details className="ad-advanced ad-proposed-race">
                    <summary>
                      <span className="ad-proposed-race-name">Ajouter « {race.name.value} »</span>
                      {line === '' ? null : <span className="ad-row-meta">{line}</span>}
                      {levels === '' ? null : <span className="ad-row-meta">{levels}</span>}
                    </summary>
                    <CreateRaceForm
                      editionId={editionId}
                      eventId={eventId}
                      defaultDate={defaultDate}
                      initial={checked}
                    />
                  </details>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
