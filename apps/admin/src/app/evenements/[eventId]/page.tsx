import {
  allowedEditionTransitions,
  allowedEventTransitions,
  eventReadiness,
  getAdminOrganization,
  getEditionAdministration,
  getEventAdministration,
  getEventInventory,
  getEventRaceDiscovery,
  getEventSiteAdministration,
  siteUrl as eventSiteAddress,
  type EventSiteAdministration,
  getMyStaffRole,
  getRaceGpxImport,
  getRaceWaypoints,
  isEditionParticipantsIncluded,
  getEditionReferralCode,
  isEditionPartnerSalesOpen,
  isRaceVisibleToRunners,
  listAdminOrganizations,
  listEditionDocuments,
  listRaceFactsForEditing,
  type ReadinessTodo,
  editionEquipmentRows,
  equipmentOf,
  equipmentProposals,
  listCandidatesForReview,
} from '@pluka/domain';
import { ActionList, ActivityFeed, Checklist, StatTiles, TerrainBand } from '@pluka/ui';
import Link from 'next/link';

import {
  changeEditionStatusAction,
  changeEventStatusAction,
  setEditionParticipantsIncludedAction,
  setEditionPartnerSalesAction,
  setEditionReferralCodeActiveAction,
  liftEventSiteSuspensionAction,
  suspendEventSiteAction,
} from '@/app/actions';
import {
  CreateEditionForm,
  CreateRaceForm,
  EditionStatusPanel,
  EventStatusPanel,
} from '@/app/evenements/[eventId]/forms';
import { StatusHistory } from '@/app/status-history';
import { AdminIcon } from '@/components/admin-icon';
import { Chip } from '@/components/admin-page';
import {
  AdminStatus,
  managementStatusLabel,
  raceVisibilityLabel,
  statusLabel,
} from '@/components/admin-status';
import { deleteDraftEventAction } from '@/app/console-actions';
import { ConsoleAction, ConsoleNotice } from '@/components/console-action';
import {
  adminConsoleContext,
  adminRaceCatalogueContext,
  eventDiscoveryContext,
  eventSiteAdministrationContext,
  factEditingContext,
  gpxImportContext,
  participantInvitationContext,
  referralCodeContext,
  redirectOnDomainError,
  requireAdminContext,
  staffTeamContext,
  factReviewContext,
} from '@/lib/admin';
import { consoleNotice, type ConsoleNoticeParams } from '@/lib/console-notice';
import { publicEnv } from '@/lib/env';
import { dateTime } from '@/lib/format';
import { requireSession } from '@/lib/session';

import { EventTabs } from './event-tabs';
import { EventOrganizationForm } from './event-organization-form';
import { ProposedRaces } from './proposed-races';
import {
  activityOf,
  editionDates,
  headlineOf,
  pointsLine,
  raceMeasures,
  raceStart,
} from './event-overview';

/**
 * Fiche d'un événement — dans la grammaire de l'Accueil organisateur du
 * prototype (`orgOverview`), avec ce que seule la console porte en plus :
 *
 * 1. **l'en-tête** : nom, édition courante, épreuves en pastilles ;
 * 2. **une bande de terrain** : l'état en une phrase, le nombre de points en
 *    Aube, une seule action Lichen — les documents de course ;
 * 3. **« À faire »**, dont les deux premiers maillons se font d'ici ;
 * 4. **des tuiles** — sources, informations, épreuves, publication ;
 * 5. **« Préparation de l'événement »** et **« Activité récente »** ;
 * 6. **les éditions** et leurs épreuves ; à côté, le statut de l'événement et
 *    son organisation — gestes propres à la console.
 *
 * Ce qui est à faire, fait ou visible vient d'`eventReadiness`
 * (`@pluka/domain`), la même lecture que l'espace organisateur. Les lectures
 * d'appoint (organisation, site, documents, GPX, informations) rendent `null`
 * en cas de panne : le point devient « inconnu », la fiche reste.
 */
export const metadata = { title: 'Événement' };

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

/** Le geste d'une ligne « À faire » : direct quand il tient en un clic, une ancre sinon. */
function TodoAction({ todo, eventId }: { readonly todo: ReadinessTodo; readonly eventId: string }) {
  switch (todo.kind) {
    case 'first-edition':
      return (
        <a href="#nouvelle-edition" className="pk-btn pk-button-secondary">
          Créer l’édition
        </a>
      );
    // Les deux premiers maillons se font d'ici, en un clic : la transition
    // est celle de §4.1, et le use case refuse si l'ordre n'est pas respecté.
    case 'publish-event':
      return (
        <ConsoleAction
          action={changeEventStatusAction}
          fields={{ eventId, status: 'published' }}
          label="Publier l’événement"
        />
      );
    case 'publish-edition':
      return (
        <ConsoleAction
          action={changeEditionStatusAction}
          fields={{ editionId: todo.editionId ?? '', status: 'published' }}
          label="Diffuser l’édition"
        />
      );
    case 'add-race':
      return (
        <a href={`#edition-${todo.editionId}-epreuve`} className="pk-btn pk-button-secondary">
          Ajouter une épreuve
        </a>
      );
    case 'publish-races':
    case 'open-races':
      return todo.raceId === undefined ? (
        <a href={`#edition-${todo.editionId}`} className="pk-btn pk-button-secondary">
          Voir les épreuves
        </a>
      ) : (
        <Link href={`/courses/${todo.raceId}#visibilite`} className="pk-btn pk-button-secondary">
          Ouvrir l’épreuve
        </Link>
      );
    case 'review':
      return (
        <Link href="/validation" className="pk-btn pk-button-secondary">
          Vérifier
        </Link>
      );
  }
}

/** Le dernier jour de l'édition est passé (date civile, comparée à celle du jour). */
function editionIsOver(
  edition: { readonly startDate: string; readonly endDate: string | null },
  today: string,
): boolean {
  return (edition.endDate ?? edition.startDate) < today;
}

export default async function EventPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly eventId: string }>;
  readonly searchParams: Promise<ConsoleNoticeParams>;
}) {
  const { eventId } = await params;
  const notice = consoleNotice(await searchParams);
  const returnTo = `/evenements/${eventId}`;
  const context = await requireAdminContext(returnTo);
  // Le jour civil à Paris, lu au rendu : il ne sert qu'à signaler une course passée.
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());

  const { event, editions, history } = await getEventAdministration(context, { eventId }).catch(
    redirectOnDomainError,
  );

  const editionsWithRaces = (
    await Promise.all(
      editions.map((edition) =>
        getEditionAdministration(context, { editionId: edition.id }).catch(redirectOnDomainError),
      ),
    )
  ).sort((left, right) => right.edition.year - left.edition.year);

  // La plus récente : c'est elle que l'état suit.
  const current = editionsWithRaces[0];
  const session = await requireSession(returnTo);
  const discoveryContext = eventDiscoveryContext(session);
  // Changer l'organisation est réservé au super-admin (0044) : le menu n'est
  // lu que pour lui. La base revérifie de toute façon.
  const staffRole = await getMyStaffRole(staffTeamContext(session));
  const isSuperAdmin = staffRole === 'super_admin';
  const inclusion = new Map(
    await Promise.all(
      editionsWithRaces.map(
        async ({ edition }) =>
          [
            edition.id,
            await isEditionParticipantsIncluded(participantInvitationContext(session), {
              editionId: edition.id,
            }).catch(() => false),
          ] as const,
      ),
    ),
  );

  const partnerSales = new Map(
    await Promise.all(
      editionsWithRaces.map(
        async ({ edition }) =>
          [
            edition.id,
            await isEditionPartnerSalesOpen(participantInvitationContext(session), {
              editionId: edition.id,
            }).catch(() => false),
          ] as const,
      ),
    ),
  );

  // Canal A (0087) : le code de chaque édition ; absent pour une édition sans organisation.
  const referralCodes = new Map(
    (
      await Promise.all(
        editionsWithRaces.map(async ({ edition }) => {
          const code = await getEditionReferralCode(referralCodeContext(session), {
            editionId: edition.id,
          }).catch(() => null);
          return code === null ? null : ([edition.id, code] as const);
        }),
      )
    ).filter((entry) => entry !== null),
  );

  // Lectures d'appoint : `null` plutôt qu'un écran d'erreur.
  const [organization, inventory, documents, organizations, site, raceDiscovery] =
    await Promise.all([
      event.organizationId === null
        ? Promise.resolve(null)
        : getAdminOrganization(adminConsoleContext(session), {
            organizationId: event.organizationId,
          }).catch(() => null),
      getEventInventory(discoveryContext, { eventId }).catch(() => null),
      current === undefined
        ? Promise.resolve(null)
        : listEditionDocuments(discoveryContext, { editionId: current.edition.id }).catch(
            () => null,
          ),
      isSuperAdmin
        ? listAdminOrganizations(adminConsoleContext(session), { limit: 500 }).catch(() => null)
        : Promise.resolve(null),
      // Support n'a pas accès au site (0049) : rien n'est lu pour lui.
      staffRole === 'support'
        ? Promise.resolve(null)
        : getEventSiteAdministration(eventSiteAdministrationContext(session), { eventId }).catch(
            (): EventSiteAdministration | null => null,
          ),
      // §11.2 (2026-12-17) : la lecture du site d'un événement né d'une course
      // demandée. `null` pour tout autre événement, et pour le support.
      staffRole === 'support'
        ? Promise.resolve(null)
        : getEventRaceDiscovery(adminRaceCatalogueContext(session), { eventId }).catch(() => null),
    ]);
  // Support lit la fiche sans les gestes d'écriture (0035).
  const canWrite = staffRole !== 'support';

  // Par épreuve de l'édition courante : GPX, référentiel de parcours et
  // informations publiées — les trois sources de « Préparation ».
  const gpx = gpxImportContext(session);
  const factContext = factEditingContext(session);
  const reviewContext = factReviewContext(session);
  const currentRaces = await Promise.all(
    (current?.races ?? []).map(async (race) => {
      const [gpxImport, waypoints, facts, candidates] = await Promise.all([
        getRaceGpxImport(gpx, { raceId: race.id }).catch(() => null),
        getRaceWaypoints(context, { raceId: race.id }).catch(() => null),
        listRaceFactsForEditing(factContext, { raceId: race.id }).catch(() => null),
        // La file de revue : le tableau du matériel en montre les propositions.
        listCandidatesForReview(reviewContext, { raceId: race.id, limit: 200 }).catch(() => null),
      ]);
      const live = facts?.filter((fact) => fact.archivedAt === null) ?? null;
      const courseReference =
        waypoints === null
          ? null
          : {
              cutoffs: waypoints.filter((waypoint) => waypoint.cutoffAt !== null).length,
              aidStations: waypoints.filter((waypoint) => waypoint.waypointType === 'aid_station')
                .length,
            };
      // Retirés compris : le tableau Matériel les écarte lui-même, et la base
      // restaure une case recochée.
      const equipment =
        facts === null
          ? null
          : facts.filter((fact) => fact.category === 'equipment').map(equipmentOf);
      return {
        race,
        gpxStage: gpxImport?.stage ?? null,
        courseReference,
        facts: live,
        equipment,
        candidates,
      };
    }),
  );

  const pendingReview =
    documents === null
      ? null
      : documents.pendingByCategory.reduce((sum, entry) => sum + entry.count, 0);

  const readiness = eventReadiness({
    event,
    editions: editionsWithRaces.map(({ edition, races }) => ({
      edition,
      races:
        edition.id === current?.edition.id
          ? currentRaces.map(({ race, gpxStage, courseReference, facts }) => ({
              race,
              gpxStage,
              courseReference,
              publishedCategories:
                facts === null ? null : new Set(facts.map((fact) => fact.category)),
            }))
          : races.map((race) => ({ race, gpxStage: null, publishedCategories: null })),
    })),
    pendingReview,
  });

  const factsRead = currentRaces.every(({ facts }) => facts !== null);
  const publishedFacts = currentRaces.reduce((sum, { facts }) => sum + (facts?.length ?? 0), 0);
  const failedDocuments =
    documents?.documents.filter((document) => document.state === 'failed').length ?? 0;
  const workingDocuments =
    documents?.documents.filter(
      (document) => document.state === 'queued' || document.state === 'reading',
    ).length ?? 0;

  const activity = activityOf({
    eventHistory: history,
    editions: editionsWithRaces.map(({ edition, history: editionHistory }) => ({
      year: edition.year,
      history: editionHistory,
    })),
    facts: currentRaces.flatMap(({ race, facts }) =>
      (facts ?? []).map((fact) => ({
        raceName: race.name,
        category: fact.category,
        publishedAt: fact.publishedAt,
      })),
    ),
  });

  const equipmentRows = currentRaces.every(({ equipment }) => equipment === null)
    ? null
    : editionEquipmentRows(
        currentRaces.map(({ race, equipment }) => ({
          raceId: race.id,
          raceName: race.name,
          items: equipment,
        })),
      );
  const proposals = equipmentProposals(
    currentRaces.map(({ race, candidates }) => ({ raceId: race.id, candidates })),
  );

  const siteUrl = inventory?.finalUrl ?? inventory?.siteUrl ?? null;
  const documentsHref = `/evenements/${event.id}/documents`;
  const equipmentHref = `/evenements/${event.id}/materiel`;
  const mandatory = equipmentRows?.filter((row) => row.strongest === 'mandatory').length ?? 0;

  return (
    <main className="ad-page ad-org ad-event">
      <Link href="/evenements" className="pk-link">
        Événements
      </Link>

      <header className="ad-event-head">
        <h1 className="ad-event-name">{event.name}</h1>
        <p className="ad-event-sub">
          {current === undefined
            ? 'Aucune édition'
            : `Édition ${current.edition.year} · ${editionDates(current.edition)}`}
          {' · '}
          {organization === null
            ? managementStatusLabel(event.managementStatus)
            : `${organization.name} · ${managementStatusLabel(event.managementStatus)}`}
        </p>
        {current === undefined || current.races.length === 0 ? null : (
          <ul className="ad-event-pills" aria-label="Épreuves de l’édition">
            {current.races.map((race) => (
              <li key={race.id}>
                <Link href={`/courses/${race.id}`} className="ad-event-pill">
                  {race.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </header>

      <EventTabs
        eventId={event.id}
        current="overview"
        equipmentPending={proposals.length}
        documentsDue={documents === null ? null : failedDocuments}
      />

      <TerrainBand
        tone="dark"
        topo
        level={2}
        className="ad-event-band"
        eyebrow={
          current === undefined
            ? `${event.name} · ${statusLabel('event', event.status)}`
            : `${event.name} ${current.edition.year} · ${statusLabel('event', event.status)}`
        }
        title={headlineOf(readiness)}
        body={
          <p className={readiness.todos.length > 0 ? 'ad-org-next ad-org-next-due' : 'ad-org-next'}>
            {pointsLine(readiness)}
          </p>
        }
        footer={
          <span className="ad-event-band-footer">
            <span className="ad-mono">{event.slug}</span>
            {siteUrl === null ? null : (
              <>
                <span aria-hidden="true">·</span>
                <a href={siteUrl} target="_blank" rel="noreferrer">
                  {hostOf(siteUrl)}
                </a>
              </>
            )}
          </span>
        }
        {...(current === undefined
          ? {}
          : {
              primaryAction: (
                <Link href={documentsHref} className="pk-btn pk-button-primary">
                  Documents de course
                </Link>
              ),
            })}
      />

      <ConsoleNotice notice={notice} />

      <ActionList
        items={readiness.todos.map((todo) => ({
          key: `${todo.kind}-${todo.editionId ?? ''}`,
          title: todo.title,
          detail: todo.detail,
          action: <TodoAction todo={todo} eventId={event.id} />,
        }))}
      />

      <StatTiles
        tiles={[
          {
            key: 'tile-sources',
            label: 'Sources',
            value:
              documents === null
                ? '—'
                : plural(documents.documents.length, 'document', 'documents'),
            meta:
              documents === null
                ? 'Non lu'
                : failedDocuments > 0
                  ? `${failedDocuments} en erreur`
                  : workingDocuments > 0
                    ? `${workingDocuments} en cours d’analyse`
                    : documents.documents.length === 0
                      ? 'Aucun document déposé'
                      : 'Tous analysés',
            due: failedDocuments > 0,
          },
          {
            key: 'tile-facts',
            label: 'Informations',
            value: factsRead ? plural(publishedFacts, 'publiée', 'publiées') : '—',
            meta:
              pendingReview === null
                ? 'Non lu'
                : pendingReview === 0
                  ? 'Rien à vérifier'
                  : `${pendingReview} à vérifier`,
            due: pendingReview !== null && pendingReview > 0,
          },
          {
            key: 'tile-equipment',
            label: 'Matériel',
            value:
              equipmentRows === null ? '—' : plural(equipmentRows.length, 'élément', 'éléments'),
            meta:
              proposals.length > 0 ? (
                <Link href={equipmentHref} className="pk-link">
                  {plural(proposals.length, 'proposition à relire', 'propositions à relire')}
                </Link>
              ) : equipmentRows === null ? (
                'Non lu'
              ) : equipmentRows.length === 0 ? (
                <Link href={equipmentHref} className="pk-link">
                  À renseigner
                </Link>
              ) : (
                <Link href={equipmentHref} className="pk-link">
                  {mandatory} obligatoire{mandatory > 1 ? 's' : ''}
                </Link>
              ),
            due: proposals.length > 0 || (equipmentRows !== null && equipmentRows.length === 0),
          },
          {
            key: 'tile-races',
            label: 'Épreuves',
            value:
              readiness.totalRaces === 0
                ? 'Aucune'
                : plural(readiness.totalRaces, 'épreuve', 'épreuves'),
            meta: `${readiness.visibleRaces} visible${readiness.visibleRaces > 1 ? 's' : ''} des coureurs`,
            due: readiness.totalRaces > 0 && readiness.visibleRaces < readiness.totalRaces,
          },
          {
            key: 'tile-publication',
            label: 'Publication',
            value: statusLabel('event', event.status),
            meta:
              current === undefined
                ? 'Aucune édition'
                : `Édition ${current.edition.year} · ${statusLabel('edition', current.edition.status)}`,
            due: event.status !== 'published' || current?.edition.status === 'draft',
          },
        ]}
      />

      <div className="ad-event-overview">
        <Checklist
          title="Préparation de l’événement"
          items={readiness.checklist.map((item) => ({
            key: item.key,
            label: item.label,
            state: item.state,
            ...(item.detail === null ? {} : { detail: item.detail }),
          }))}
        />
        <ActivityFeed
          title="Activité récente"
          empty="Aucun changement de statut ni information publiée pour l’instant."
          items={activity.map((entry) => ({
            key: entry.key,
            text: entry.text,
            meta: dateTime(entry.at),
          }))}
        />
      </div>

      <h2 className="ad-event-section">Éditions et épreuves</h2>

      <div className="ad-org-grid">
        <div className="ad-event-editions">
          {editionsWithRaces.length === 0 ? (
            <section className="ad-org-panel" aria-labelledby="no-edition-title">
              <h3 id="no-edition-title" className="ad-org-panel-title">
                Éditions
              </h3>
              <p className="ad-org-panel-lede">
                Aucune édition. Crée la première ci-dessous : ses épreuves et ses documents s’y
                rattacheront.
              </p>
            </section>
          ) : (
            editionsWithRaces.map(({ edition, races: editionRaces, history: editionHistory }) => (
              <section
                key={edition.id}
                id={`edition-${edition.id}`}
                className="ad-org-panel ad-event-edition"
                aria-labelledby={`edition-${edition.id}-title`}
              >
                <header className="ad-event-edition-head">
                  <div className="ad-event-edition-heading">
                    <h3 id={`edition-${edition.id}-title`} className="ad-event-edition-title">
                      Édition {edition.year}
                    </h3>
                    <AdminStatus domain="edition" status={edition.status} />
                  </div>
                  <span className="ad-row-meta">
                    <AdminIcon name="CalendarDots" size={14} /> {editionDates(edition)}
                  </span>
                </header>

                {editionRaces.length === 0 ? (
                  <p className="ad-org-panel-lede">Aucune épreuve pour cette édition.</p>
                ) : (
                  <ul className="ad-rows" aria-label={`Épreuves de l’édition ${edition.year}`}>
                    {editionRaces.map((race) => {
                      const shown = isRaceVisibleToRunners(event, edition, race);
                      return (
                        <li key={race.id} className="ad-row ad-event-race">
                          <div className="ad-row-main">
                            <Link href={`/courses/${race.id}`} className="ad-event-race-name">
                              {race.name}
                            </Link>
                            <span className="ad-row-meta">
                              {raceMeasures(race)} · départ {raceStart(race)}
                            </span>
                          </div>
                          <div className="ad-event-race-chips">
                            {race.publicVisibility === 'public' ? null : (
                              <Chip tone="neutral" plain>
                                {raceVisibilityLabel(race.publicVisibility)}
                              </Chip>
                            )}
                            <AdminStatus domain="race" status={race.status} />
                            <span
                              className={
                                shown
                                  ? 'ad-event-visibility'
                                  : 'ad-event-visibility ad-event-hidden'
                              }
                            >
                              <AdminIcon name={shown ? 'Eye' : 'EyeSlash'} size={14} />
                              {shown ? 'Visible' : 'Non visible'}
                            </span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="ad-event-edition-links">
                  <Link href={`${documentsHref}?edition=${edition.id}`} className="pk-link">
                    <AdminIcon name="Files" size={14} /> Documents de l’édition
                  </Link>
                </div>

                {raceDiscovery !== null && canWrite && edition.id === current?.edition.id ? (
                  <ProposedRaces
                    view={raceDiscovery}
                    eventId={event.id}
                    editionId={edition.id}
                    editionYear={edition.year}
                    defaultDate={edition.startDate}
                    editionEnd={edition.endDate}
                    existingNames={editionRaces.map((race) => race.name)}
                  />
                ) : null}

                <details
                  className="ad-advanced"
                  id={`edition-${edition.id}-epreuve`}
                  open={editionRaces.length === 0}
                >
                  <summary>Ajouter une épreuve</summary>
                  <CreateRaceForm
                    editionId={edition.id}
                    eventId={event.id}
                    defaultDate={edition.startDate}
                  />
                </details>

                <div className="ad-event-status" id={`edition-${edition.id}-statut`}>
                  <h4 className="ad-org-subtitle">
                    Statut de l’édition — {statusLabel('edition', edition.status)}
                  </h4>
                  {edition.status === 'draft' && event.status !== 'published' ? (
                    <p className="ad-org-panel-lede">
                      Publie d’abord l’événement : une édition ne se diffuse que sous un événement
                      publié.
                    </p>
                  ) : null}
                  {edition.status === 'published' && editionIsOver(edition, today) ? (
                    <p className="ad-org-panel-lede">
                      La course a eu lieu le {editionDates(edition)} : l’édition peut passer en «
                      Courue ».
                    </p>
                  ) : null}
                  <EditionStatusPanel
                    editionId={edition.id}
                    status={edition.status}
                    transitions={allowedEditionTransitions(edition.status)}
                  />
                  <details className="ad-advanced">
                    <summary>Historique de l’édition</summary>
                    <StatusHistory entries={editionHistory} domain="edition" />
                  </details>
                </div>

                {/*
                  Les trois réglages commerciaux de l'édition — accès inclus, option
                  vendue, lien — se règlent à la signature d'un contrat, rarement
                  ensuite : repliés, avec leur état dans le résumé.
                */}
                <details className="ad-advanced ad-edition-commerce">
                  <summary>
                    Accès et ventes
                    <span className="ad-edition-commerce-state">
                      {[
                        `accès inclus ${inclusion.get(edition.id) === true ? 'ouvert' : 'fermé'}`,
                        `option ${partnerSales.get(edition.id) === true ? 'ouverte' : 'fermée'}`,
                        ...(referralCodes.get(edition.id) === undefined
                          ? []
                          : [
                              `lien ${referralCodes.get(edition.id)?.active === true ? 'actif' : 'coupé'}`,
                            ]),
                      ].join(' · ')}
                    </span>
                  </summary>
                  <div className="ad-event-status" id={`edition-${edition.id}-inclus`}>
                    <h4 className="ad-org-subtitle">
                      Accès inclus des participants —{' '}
                      {inclusion.get(edition.id) === true ? 'ouvert' : 'fermé'}
                    </h4>
                    <p className="ad-org-panel-lede">
                      Ouvert, les participants déjà sur PLUKA et ceux qui activeront leur invitation
                      reçoivent l’accès premium à leur course, financé par l’organisation. À régler
                      selon le contrat.
                    </p>
                    <ConsoleAction
                      action={setEditionParticipantsIncludedAction}
                      fields={{
                        editionId: edition.id,
                        eventId: event.id,
                        included: String(inclusion.get(edition.id) !== true),
                      }}
                      label={
                        inclusion.get(edition.id) === true
                          ? 'Fermer l’accès inclus'
                          : 'Ouvrir l’accès inclus'
                      }
                      {...(inclusion.get(edition.id) === true
                        ? {}
                        : {
                            confirm:
                              'L’organisation finance l’accès premium de ses participants : ceux déjà sur PLUKA le reçoivent tout de suite, les suivants à l’activation.',
                          })}
                    />
                  </div>

                  <div className="ad-event-status" id={`edition-${edition.id}-option`}>
                    <h4 className="ad-org-subtitle">
                      Option PLUKA vendue à l’inscription —{' '}
                      {partnerSales.get(edition.id) === true ? 'ouverte' : 'fermée'}
                    </h4>
                    <p className="ad-org-panel-lede">
                      Canal B : l’organisation vend l’option dans son formulaire d’inscription et
                      transmet ses acheteurs dans son fichier (colonnes Option PLUKA et Référence).
                      Chaque acheteur reçoit un Race Pass, facturé à l’organisation au prix de
                      cession du contrat. À ouvrir à la signature ; incompatible avec l’accès
                      inclus.
                    </p>
                    <ConsoleAction
                      action={setEditionPartnerSalesAction}
                      fields={{
                        editionId: edition.id,
                        eventId: event.id,
                        enabled: String(partnerSales.get(edition.id) !== true),
                      }}
                      label={
                        partnerSales.get(edition.id) === true
                          ? 'Fermer la vente de l’option'
                          : 'Ouvrir la vente de l’option'
                      }
                      {...(partnerSales.get(edition.id) === true
                        ? {
                            confirm:
                              'Les ventes déjà importées restent et leurs Race Pass aussi ; les prochains fichiers n’en créeront plus.',
                          }
                        : {
                            confirm:
                              'Le contrat de l’organisation fixe-t-il le prix de cession ? Les acheteurs importés recevront un Race Pass.',
                          })}
                    />
                  </div>

                  {referralCodes.get(edition.id) === undefined ? null : (
                    <div className="ad-event-status" id={`edition-${edition.id}-lien`}>
                      <h4 className="ad-org-subtitle">
                        Lien de l’organisation — {referralCodes.get(edition.id)?.code} ·{' '}
                        {referralCodes.get(edition.id)?.active === true ? 'actif' : 'coupé'}
                      </h4>
                      <p className="ad-org-panel-lede">
                        Canal A : l’organisation colle ce lien dans sa confirmation d’inscription.
                        Le code se pose sur la participation du coureur qui valide sa course par ce
                        lien ; un achat lui sera attribué. Couper le lien ne retire rien de ce qui
                        est déjà attribué.
                      </p>
                      <ConsoleAction
                        action={setEditionReferralCodeActiveAction}
                        fields={{
                          editionId: edition.id,
                          eventId: event.id,
                          active: String(referralCodes.get(edition.id)?.active !== true),
                        }}
                        label={
                          referralCodes.get(edition.id)?.active === true
                            ? 'Couper le lien'
                            : 'Rouvrir le lien'
                        }
                      />
                    </div>
                  )}
                </details>
              </section>
            ))
          )}

          <section
            className="ad-org-panel ad-org-panel-quiet"
            id="nouvelle-edition"
            aria-labelledby="new-edition-title"
          >
            <h3 id="new-edition-title" className="ad-org-panel-title">
              Nouvelle édition
            </h3>
            <p className="ad-org-panel-lede">
              Une édition par année. Ses épreuves s’ajoutent ensuite depuis son panneau.
            </p>
            <details className="ad-advanced" open={editionsWithRaces.length === 0}>
              <summary>Créer une édition</summary>
              <CreateEditionForm
                eventId={event.id}
                defaultYear={
                  current === undefined ? new Date().getFullYear() : current.edition.year + 1
                }
              />
            </details>
          </section>
        </div>

        <div className="ad-event-editions">
          <section className="ad-org-panel" id="statut" aria-labelledby="event-status-title">
            <h3 id="event-status-title" className="ad-org-panel-title">
              Statut de l’événement
            </h3>
            <p className="ad-org-panel-lede">
              Une épreuve n’est visible des coureurs que publiée, sous une édition diffusée, sous un
              événement publié.
            </p>
            <EventStatusPanel
              eventId={event.id}
              status={event.status}
              transitions={allowedEventTransitions(event.status)}
            />
            <details className="ad-advanced">
              <summary>Historique de l’événement</summary>
              <StatusHistory entries={history} domain="event" />
            </details>
          </section>

          <section
            className="ad-org-panel"
            id="organisation"
            aria-labelledby="event-organization-title"
          >
            <h3 id="event-organization-title" className="ad-org-panel-title">
              Organisation
            </h3>
            <dl className="ad-org-facts">
              <dt>Gérée par</dt>
              <dd>
                {organization === null ? (
                  event.organizationId === null ? (
                    'Aucune organisation'
                  ) : (
                    'Organisation rattachée'
                  )
                ) : (
                  <Link href={`/organisations/${organization.organizationId}`} className="pk-link">
                    {organization.name}
                  </Link>
                )}
              </dd>
              <dt>Type</dt>
              <dd>{managementStatusLabel(event.managementStatus)}</dd>
            </dl>
            {isSuperAdmin ? (
              organizations === null ? (
                <p className="ad-org-panel-lede">
                  La liste des organisations n’a pas pu être lue : réessaie dans un instant.
                </p>
              ) : (
                <details className="ad-advanced">
                  <summary>Changer l’organisation</summary>
                  <EventOrganizationForm
                    eventId={event.id}
                    currentOrganizationId={event.organizationId}
                    organizations={organizations.map((candidate) => ({
                      id: candidate.organizationId,
                      name: candidate.name,
                    }))}
                  />
                </details>
              )
            ) : (
              <p className="ad-org-panel-lede">
                Seul un super-admin PLUKA peut changer l’organisation qui gère l’événement.
              </p>
            )}
          </section>

          <EventSitePanel
            eventId={event.id}
            site={site}
            address={eventSiteAddress(event.slug, publicEnv().NEXT_PUBLIC_APP_URL)}
            canWrite={canWrite}
          />

          {canWrite &&
          event.status === 'draft' &&
          event.organizationId === null &&
          !history.some((entry) => entry.toStatus === 'published') ? (
            <section
              className="ad-org-panel ad-org-panel-quiet"
              id="supprimer"
              aria-labelledby="delete-draft-title"
            >
              <h3 id="delete-draft-title" className="ad-org-panel-title">
                Supprimer ce brouillon
              </h3>
              <p className="ad-org-panel-lede">
                Jamais publié : il peut être effacé avec ses éditions, ses épreuves et ses sources.
                Une course demandée dont il est la fiche revient « à préparer ». Refusé s’il a des
                participants, un fil, un import ou une demande rattachée. Définitif ; le journal
                garde son nom.
              </p>
              <details className="ad-advanced">
                <summary>Supprimer…</summary>
                <ConsoleAction
                  action={deleteDraftEventAction}
                  fields={{ eventId: event.id }}
                  label="Supprimer le brouillon"
                  variant="destructive"
                  confirm={`« ${event.name} » sera effacé définitivement, avec tout son contenu.`}
                />
              </details>
            </section>
          ) : null}
        </div>
      </div>
    </main>
  );
}

const SITE_STATUS: Readonly<Record<EventSiteAdministration['status'], string>> = {
  none: 'Pas encore créé',
  draft: 'Brouillon',
  published: 'En ligne',
  suspended: 'Suspendu par PLUKA',
};

/**
 * Le site de l'événement (EVENT_SITE) : l'organisation le met en ligne et le
 * retire ; la suspension est à PLUKA seul. Lever la suspension ramène le site
 * en brouillon : l'organisation le remet en ligne elle-même (décision du
 * 2026-12-16).
 */
function EventSitePanel({
  eventId,
  site,
  address,
  canWrite,
}: {
  readonly eventId: string;
  readonly site: EventSiteAdministration | null;
  readonly address: string;
  readonly canWrite: boolean;
}) {
  return (
    <section className="ad-org-panel" id="site" aria-labelledby="event-site-title">
      <h3 id="event-site-title" className="ad-org-panel-title">
        Site de l’événement
      </h3>
      {!canWrite ? (
        <p className="ad-org-panel-lede">Le site de l’événement est réservé aux admins PLUKA.</p>
      ) : site === null ? (
        <p className="ad-org-panel-lede">
          L’état du site n’a pas pu être lu : réessaie dans un instant.
        </p>
      ) : (
        <>
          <dl className="ad-org-facts">
            <dt>Statut</dt>
            <dd>
              <Chip
                tone={
                  site.status === 'suspended'
                    ? 'warning'
                    : site.status === 'published'
                      ? 'success'
                      : 'neutral'
                }
              >
                {SITE_STATUS[site.status]}
              </Chip>
            </dd>
            {site.status === 'published' ? (
              <>
                <dt>Adresse</dt>
                <dd>
                  <a href={address} className="pk-link" target="_blank" rel="noopener">
                    {address.replace(/^https?:\/\//, '')}
                  </a>
                </dd>
              </>
            ) : null}
            {site.publishedAt === null ? null : (
              <>
                <dt>
                  {site.status === 'published' ? 'En ligne depuis' : 'Dernière mise en ligne'}
                </dt>
                <dd>{dateTime(site.publishedAt)}</dd>
              </>
            )}
          </dl>

          {site.status === 'none' ? (
            <p className="ad-org-panel-lede">
              L’organisation compose son site depuis son espace, dans Paramètres › Site.
            </p>
          ) : site.status === 'suspended' ? (
            <>
              <p className="ad-org-panel-lede">
                Hors ligne. L’organisation ne peut pas le remettre en ligne tant que la suspension
                tient.
              </p>
              <ConsoleAction
                action={liftEventSiteSuspensionAction}
                fields={{ eventId }}
                label="Lever la suspension"
                confirm="Le site revient en brouillon : il reste hors ligne jusqu’à ce que l’organisation le remette en ligne."
              />
            </>
          ) : (
            <details className="ad-advanced">
              <summary>Suspendre le site</summary>
              <p className="ad-org-panel-lede">
                Le site passe hors ligne tout de suite, et l’organisation ne peut plus le remettre
                en ligne. Les informations de course et les préparations des coureurs ne changent
                pas.
              </p>
              <ConsoleAction
                action={suspendEventSiteAction}
                fields={{ eventId }}
                label="Suspendre le site"
                variant="destructive"
                confirm="Le site de l’événement sera hors ligne jusqu’à la levée de la suspension."
              />
            </details>
          )}
        </>
      )}
    </section>
  );
}
