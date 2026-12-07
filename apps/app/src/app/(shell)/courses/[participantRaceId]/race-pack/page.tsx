import {
  DomainError,
  can,
  getAssistance,
  getBags,
  getEmergencyContact,
  getEquipmentChecklist,
  getNutritionStrategy,
  getPlanOverview,
  listRaceInformation,
  resolveEntitlements,
} from '@pluka/domain';
import { MicroLabel } from '@pluka/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { RacePackOffline } from '@/app/(shell)/courses/[participantRaceId]/race-pack/offline-control';
import { RacePackPrintButton } from '@/app/(shell)/courses/[participantRaceId]/race-pack/print-button';
import { assistanceContext } from '@/lib/assistance';
import { nutritionContext } from '@/lib/nutrition';
import { offlineEnabled } from '@/lib/offline';
import { timelineNutrition } from '@/lib/nutrition-format';
import { planContext } from '@/lib/plan';
import {
  formatClock,
  formatDistance,
  formatDuration,
  formatSigned,
  formatStartMoment,
} from '@/lib/plan-format';
import { bagsContext, preparationContext } from '@/lib/preparation';
import {
  racePackAssistance,
  racePackBags,
  racePackEquipment,
  racePackFacts,
  racePackGeneratedAt,
  racePackPlanRows,
} from '@/lib/race-pack';
import { sessionRaceContext } from '@/lib/race-information';
import { requireSession } from '@/lib/session';

export const metadata = { title: 'Race Pack' };

/**
 * Race Pack imprimable — 00_PRODUCT_SPEC §6.2, §40 ; 01_ARCHITECTURE §26.1 ;
 * 03_PRIVACY_RLS §89 ; 06_DESIGN_SYSTEM §156, §176 (décisions du 2026-12-07).
 *
 * L'essentiel de la préparation sur une page, à imprimer ou à enregistrer en
 * PDF pour l'avoir sans réseau : le Plan avec ses barrières et sa Nutrition, le
 * matériel, les sacs, l'Assistance, les informations officielles du jour J.
 *
 * Rien n'est stocké ni partagé : la page est rendue pour son propriétaire, à
 * chaque ouverture, et dit l'heure à laquelle elle l'a été. Les Conditions n'y
 * sont pas : imprimées, elles vieilliraient sans le dire (AC-OFF-03).
 *
 * Droit : `racepack.export` (Race Pass, Organizer Included, PLUKA+). Le Free
 * garde toutes ces informations dans l'app ; seule la compilation est premium.
 */
export default async function RacePackPage({
  params,
}: {
  readonly params: Promise<{ readonly participantRaceId: string }>;
}) {
  const { participantRaceId } = await params;
  const returnTo = `/courses/${participantRaceId}/race-pack`;

  const session = await requireSession(returnTo);
  const context = planContext(session);

  // La propriété d'abord : la participation d'un autre est introuvable, pas payante (E29).
  const entitlements = await resolveEntitlements(context, { participantRaceId }).catch(
    (error: unknown) => {
      if (error instanceof DomainError && error.code === 'not_found') notFound();
      throw error;
    },
  );

  if (!can(entitlements, 'racepack.export').allowed) {
    return (
      <div className="ap-page rk-page">
        <section className="rk-locked" aria-labelledby="rk-locked-title">
          <MicroLabel>Race Pack</MicroLabel>
          <h1 id="rk-locked-title" className="rk-title">
            Ta course sur papier, avec le Race Pass.
          </h1>
          <p className="rk-lead">
            Le Race Pack rassemble ton Plan, ta Nutrition, ton matériel, tes sacs et ton Assistance
            sur une page à imprimer ou à garder en PDF, pour les avoir sans réseau. Toutes ces
            informations restent consultables dans l’app.
          </p>
          <Link
            href={`/offre?course=${participantRaceId}`}
            className="pk-btn pk-button-primary rk-cta"
          >
            Voir le Race Pass
          </Link>
        </section>
      </div>
    );
  }

  const participation = await context.repositories.participantRaces.findById(participantRaceId);
  if (participation === null) notFound();

  // Chaque bloc se lit à part : un échec n'empêche pas d'imprimer le reste.
  const [information, overview, nutrition, checklist, bags, assistance, emergency] =
    await Promise.all([
      listRaceInformation(sessionRaceContext(session), { raceId: participation.raceId }),
      getPlanOverview(context, { participantRaceId }).catch(() => null),
      getNutritionStrategy(nutritionContext(session), { participantRaceId }).catch(() => null),
      getEquipmentChecklist(preparationContext(session), { participantRaceId }).catch(() => null),
      getBags(bagsContext(session), { participantRaceId }).catch(() => null),
      getAssistance(assistanceContext(session), { participantRaceId }).catch(() => null),
      getEmergencyContact(assistanceContext(session), { participantRaceId }).catch(() => null),
    ]);

  const race = information.race;
  const timeline =
    overview === null ||
    nutrition === null ||
    nutrition.state !== 'ready' ||
    nutrition.result === null
      ? null
      : timelineNutrition(
          nutrition.result,
          nutrition.startAt,
          nutrition.timezone,
          overview.points,
          nutrition.preparation?.points ?? [],
        );
  const rows = overview === null ? [] : racePackPlanRows(overview, timeline);
  const finish = overview?.points[overview.points.length - 1] ?? null;
  const facts = racePackFacts(information.facts);
  const equipment = checklist === null ? [] : racePackEquipment(checklist);
  const bagList = bags === null ? [] : racePackBags(bags);
  const people = assistance === null ? [] : racePackAssistance(assistance);
  const contact = emergency?.contact ?? null;
  const waypointNames = new Map(information.waypoints.map((point) => [point.id, point.name]));

  return (
    <div className="ap-page rk-page">
      <div className="rk-toolbar">
        <Link href={`/courses/${participantRaceId}/plan`} className="pk-link">
          Retour au Plan
        </Link>
        <RacePackPrintButton />
      </div>
      {/* 01 §26 : la copie hors ligne, à la demande, derrière `advanced_offline`. */}
      {offlineEnabled() ? (
        <RacePackOffline pathname={returnTo} title={race.name} timezone={race.timezone} />
      ) : null}

      {/* Le marqueur dit à la copie hors ligne que ce Race Pack est complet (src/lib/offline-cache.ts). */}
      <article className="rk-pack" aria-labelledby="rk-title" data-race-pack-ready="">
        <header className="rk-head">
          <MicroLabel>
            Race Pack · {information.event.name} {String(information.edition.year)}
          </MicroLabel>
          <h1 id="rk-title" className="rk-title">
            {race.name}
          </h1>
          <p className="rk-facts">
            {formatDistance(race.distanceKm)} km
            {race.elevationGainM === null
              ? ''
              : ` · ${new Intl.NumberFormat('fr-FR').format(race.elevationGainM)} m D+`}{' '}
            · départ {formatStartMoment(race.startDatetime, race.timezone)}
            {race.startLocationName === null ? '' : ` · ${race.startLocationName}`}
          </p>
          {overview === null || finish === null ? null : (
            <p className="rk-facts">
              Objectif <strong>{formatDuration(overview.targetDurationSeconds)}</strong> · arrivée
              estimée <strong>{formatClock(finish.plannedArrivalAt, overview.timezone)}</strong>
              {overview.tightestCutoff === null
                ? ''
                : ` · marge minimale ${formatSigned(overview.tightestCutoff.marginSeconds)} à ${overview.tightestCutoff.waypointName}`}
            </p>
          )}
          {/* 06 §156 : une copie dit quand elle a été faite, et de quelle version du Plan. */}
          <p className="rk-stamp">
            {racePackGeneratedAt(new Date(), race.timezone)}
            {overview === null ? '' : ` · Plan version ${String(overview.version)}`}. Ce document ne
            se met pas à jour : en cas de changement, l’app et l’organisation font foi.
          </p>
        </header>

        <section className="rk-section" aria-labelledby="rk-plan">
          <h2 id="rk-plan" className="rk-h2">
            Plan et Nutrition
          </h2>
          {overview === null ? (
            <>
              <p className="rk-empty">Pas encore de Plan pour cette course.</p>
              {information.cutoffs.length === 0 ? null : (
                <ul className="rk-list">
                  {information.cutoffs.map((cutoff) => (
                    <li key={cutoff.id}>
                      Barrière · {waypointNames.get(cutoff.raceWaypointId) ?? 'point'} ·{' '}
                      {formatClock(cutoff.cutoffDatetime, race.timezone)}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <table className="rk-table">
              <thead>
                <tr>
                  <th scope="col">Point</th>
                  <th scope="col">Km</th>
                  <th scope="col">D+</th>
                  <th scope="col">Passage</th>
                  <th scope="col">Arrêt</th>
                  <th scope="col">Barrière</th>
                  <th scope="col">À prendre</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">
                      {row.name}
                      {row.supplies.map((line) => (
                        <span key={line} className="rk-sub">
                          {line}
                        </span>
                      ))}
                    </th>
                    <td className="pk-data">{row.km}</td>
                    <td className="pk-data">{row.gain ?? '—'}</td>
                    <td className="pk-data">
                      {row.clock}
                      <span className="rk-sub">{row.elapsed}</span>
                    </td>
                    <td className="pk-data">{row.stop ?? '—'}</td>
                    <td className="pk-data">
                      {row.cutoff === null ? (
                        '—'
                      ) : (
                        <>
                          {row.cutoff.clock ?? 'heure non publiée'}
                          <span className={row.cutoff.tight ? 'rk-sub rk-tight' : 'rk-sub'}>
                            marge {row.cutoff.margin}
                            {row.cutoff.tight ? ' · serrée' : ''}
                          </span>
                        </>
                      )}
                    </td>
                    <td>
                      {row.nutrition.length === 0
                        ? '—'
                        : row.nutrition.map((line) => (
                            <span key={line} className="rk-line">
                              {line}
                            </span>
                          ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {overview !== null && timeline === null ? (
            <p className="rk-note">Pas de stratégie Nutrition prête : la colonne reste vide.</p>
          ) : null}
        </section>

        <section className="rk-section" aria-labelledby="rk-equipment">
          <h2 id="rk-equipment" className="rk-h2">
            Matériel
          </h2>
          {equipment.length === 0 ? (
            <p className="rk-empty">Aucun matériel publié ni ajouté.</p>
          ) : (
            <ul className="rk-checks">
              {equipment.map((item) => (
                <li key={item.key}>
                  <span className="rk-box" aria-hidden="true">
                    {item.ready ? '✓' : ''}
                  </span>
                  {item.label}
                  {item.requirement === null ? null : (
                    <span className="rk-sub">{item.requirement}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        {bagList.length === 0 ? null : (
          <section className="rk-section" aria-labelledby="rk-bags">
            <h2 id="rk-bags" className="rk-h2">
              Sacs
            </h2>
            <div className="rk-columns">
              {bagList.map((bag) => (
                <div key={bag.key} className="rk-block">
                  <h3 className="rk-h3">{bag.name}</h3>
                  {bag.where === null ? null : <p className="rk-sub">{bag.where}</p>}
                  {bag.items.length === 0 ? (
                    <p className="rk-empty">Vide pour l’instant.</p>
                  ) : (
                    <ul className="rk-checks">
                      {bag.items.map((item) => (
                        <li key={item.key}>
                          <span className="rk-box" aria-hidden="true">
                            {item.ready ? '✓' : ''}
                          </span>
                          {item.label}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {people.length === 0 && contact === null ? null : (
          <section className="rk-section" aria-labelledby="rk-assistance">
            <h2 id="rk-assistance" className="rk-h2">
              Assistance et contacts
            </h2>
            <div className="rk-columns">
              {people.map((person) => (
                <div key={person.key} className="rk-block">
                  <h3 className="rk-h3">
                    {person.name}
                    {person.phone === null ? null : (
                      <span className="pk-data rk-phone"> {person.phone}</span>
                    )}
                  </h3>
                  {person.meetings.length === 0 ? (
                    <p className="rk-empty">Pas de rendez-vous.</p>
                  ) : (
                    <ul className="rk-list">
                      {person.meetings.map((meeting) => (
                        <li key={meeting.key}>
                          <strong>{meeting.where}</strong>
                          {meeting.when === null ? null : (
                            <span className="rk-sub">{meeting.when}</span>
                          )}
                          {meeting.instructions === null ? null : (
                            <span className="rk-line">{meeting.instructions}</span>
                          )}
                          {meeting.items.length === 0 ? null : (
                            <span className="rk-line">
                              À me donner : {meeting.items.join(' · ')}
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
              {contact === null ? null : (
                <div className="rk-block">
                  <h3 className="rk-h3">Contact d’urgence</h3>
                  <p>
                    {contact.firstName}
                    {contact.lastName === null ? '' : ` ${contact.lastName}`}
                    {contact.relationshipLabel === null ? '' : ` (${contact.relationshipLabel})`}
                    <span className="pk-data rk-phone"> {contact.phone}</span>
                  </p>
                </div>
              )}
            </div>
          </section>
        )}

        {facts.length === 0 ? null : (
          <section className="rk-section" aria-labelledby="rk-official">
            <h2 id="rk-official" className="rk-h2">
              Informations officielles
            </h2>
            <div className="rk-columns">
              {facts.map((group) => (
                <div key={group.key} className="rk-block">
                  <h3 className="rk-h3">{group.title}</h3>
                  <ul className="rk-list">
                    {group.lines.map((line) => (
                      <li key={line}>{line}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <p className="rk-note">
              Extraits des informations publiées pour cette course ; leurs sources sont dans
              l’onglet Course de l’app.
            </p>
          </section>
        )}
      </article>
    </div>
  );
}
