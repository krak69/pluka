import {
  getMyStaffRole,
  listAdminRaceRequests,
  listEventEntriesForAdministration,
} from '@pluka/domain';
import { NavTabs } from '@pluka/ui';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { AdminEmpty, AdminPageHeader, Chip } from '@/components/admin-page';
import {
  adminRaceCatalogueContext,
  courseContext,
  redirectOnDomainError,
  redirectOnReadError,
  staffTeamContext,
} from '@/lib/admin';
import { requireSession } from '@/lib/session';

import { EventsTabs } from '../tabs';
import { DiscoveryForm } from './discovery-form';
import { RequestForms } from './request-forms';

/**
 * Courses demandées — 00_PRODUCT_SPEC §4.2, migration 0167.
 *
 * Les demandes des coureurs, regroupées par course : un nombre, jamais un
 * nom. Chaque course a sa fiche à valider (0168, SOURCES_EXTRACTION §11.2) :
 * préremplie, elle crée l'événement en brouillon et reste liée à la course.
 * La fiche suit ensuite la chaîne habituelle (Sources, puis Validation) ;
 * publiée, on la rattache ici et chaque coureur reçoit un e-mail. Un refus
 * ne prévient personne par e-mail ; Ma saison le dit.
 */
export const metadata = { title: 'Courses demandées' };

const STATUSES = [
  { value: 'pending', label: 'En attente' },
  { value: 'ready', label: 'Rattachées' },
  { value: 'declined', label: 'Refusées' },
] as const;

type Status = (typeof STATUSES)[number]['value'];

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

/** Ce que dit la carte de la lecture du site par l'IA (0169). */
function discoveryLabel(status: string | null, hasSite: boolean): string {
  switch (status) {
    case 'done':
      return 'Proposition IA prête — à vérifier dans la fiche.';
    case 'queued':
    case 'running':
      return 'Lecture du site par l’IA en cours…';
    case 'deferred':
      return 'Lecture prévue : le plafond de 20 lectures par jour est atteint.';
    case 'failed':
      return 'La lecture du site a échoué. La fiche reste préremplie avec le catalogue.';
    default:
      return hasSite
        ? 'Site pas encore lu par l’IA.'
        : 'Pas de site officiel : donne-le pour que l’IA propose l’édition.';
  }
}

const day = new Intl.DateTimeFormat('fr-FR', {
  day: 'numeric',
  month: 'short',
  timeZone: 'Europe/Paris',
});

function todayInParis(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

export default async function RaceRequestsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly etat?: string }>;
}) {
  const { etat } = await searchParams;
  const status: Status = STATUSES.some((entry) => entry.value === etat)
    ? (etat as Status)
    : 'pending';

  const session = await requireSession('/evenements/demandes');
  const staffRole = await getMyStaffRole(staffTeamContext(session));
  if (staffRole === 'support') redirect('/refuse');

  const [groups, events] = await Promise.all([
    listAdminRaceRequests(adminRaceCatalogueContext(session), { status }).catch(
      redirectOnReadError,
    ),
    status === 'pending'
      ? listEventEntriesForAdministration(courseContext(session), {}, todayInParis()).catch(
          redirectOnDomainError,
        )
      : Promise.resolve([]),
  ]);

  const published = events
    .filter(({ event }) => event.status === 'published')
    .map(({ event }) => ({ id: event.id, name: event.name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'));

  return (
    <main className="ad-page">
      <AdminPageHeader
        title="Événements"
        lede="Les courses que les coureurs ont demandées. Prépare la fiche à valider, complète-la par Sources puis Validation, publie-la, puis rattache la demande : chaque coureur reçoit un e-mail. Aucun nom de coureur n’apparaît ici."
      />
      <EventsTabs current="/evenements/demandes" staffRole={staffRole} />

      <NavTabs
        className="ad-subtabs"
        label="État des demandes"
        tabs={STATUSES.map((entry) => ({
          href: `/evenements/demandes?etat=${entry.value}`,
          label: entry.label,
          current: entry.value === status,
        }))}
      />

      {groups.length === 0 ? (
        <AdminEmpty
          icon="CalendarDots"
          title={
            status === 'pending'
              ? 'Aucune course en attente.'
              : status === 'ready'
                ? 'Aucune course rattachée.'
                : 'Aucune course refusée.'
          }
        >
          <p>
            {status === 'pending'
              ? 'Une course apparaît ici dès qu’un coureur la demande depuis la recherche.'
              : 'Les demandes traitées restent listées ici.'}
          </p>
        </AdminEmpty>
      ) : (
        <ul className="ad-cards ad-request-list">
          {groups.map((group) => (
            <li key={group.groupKey} className="ad-request">
              <div className="ad-request-head">
                <div className="ad-row-main">
                  <span className="ad-row-title">
                    {group.name}
                    <Chip tone={group.catalogueEntryId === null ? 'glacier' : 'neutral'} plain>
                      {group.catalogueEntryId === null ? 'Saisie par un coureur' : 'Catalogue'}
                    </Chip>
                  </span>
                  <span className="ad-row-meta">
                    {[
                      group.city,
                      group.countryCode,
                      group.month === null ? null : `en ${MONTHS[group.month - 1] ?? ''}`,
                    ]
                      .filter((part) => part !== null && part !== '')
                      .join(' · ')}
                    {group.websiteUrl === null ? null : (
                      <>
                        {group.city === null && group.countryCode === null && group.month === null
                          ? ''
                          : ' · '}
                        <a href={group.websiteUrl} target="_blank" rel="noreferrer noopener">
                          site officiel
                        </a>
                      </>
                    )}
                  </span>
                </div>
                <div className="ad-request-count">
                  <span className="ad-request-number">{group.requests}</span>
                  <span className="ad-row-meta">
                    {group.requests === 1 ? 'demande' : 'demandes'} · depuis le{' '}
                    {day.format(new Date(group.firstRequestedAt))}
                  </span>
                </div>
              </div>

              {status === 'pending' && group.draftEventId === null ? (
                <div className="ad-request-discovery">
                  <p className="ad-row-meta">
                    <Chip tone={group.discoveryStatus === 'done' ? 'glacier' : 'neutral'} plain>
                      Lecture du site
                    </Chip>{' '}
                    {discoveryLabel(group.discoveryStatus, group.websiteUrl !== null)}
                  </p>
                  <DiscoveryForm
                    groupKey={group.groupKey}
                    status={group.discoveryStatus}
                    hasSite={group.websiteUrl !== null}
                  />
                </div>
              ) : null}

              {status === 'pending' ? (
                <div className="ad-request-draft">
                  {group.draftEventId === null ? (
                    <>
                      <p className="ad-row-meta">
                        Aucune fiche encore. Elle s’ouvre préremplie avec ce que PLUKA sait de cette
                        course.
                      </p>
                      <Link
                        href={`/evenements/demandes/fiche?groupe=${encodeURIComponent(group.groupKey)}`}
                        className="pk-btn pk-button-primary"
                      >
                        Préparer la fiche à valider
                      </Link>
                    </>
                  ) : (
                    <p className="ad-row-meta">
                      Fiche :{' '}
                      <Link href={`/evenements/${group.draftEventId}`}>
                        {group.draftEventName ?? 'événement'}
                      </Link>{' '}
                      <Chip
                        tone={group.draftEventStatus === 'published' ? 'success' : 'neutral'}
                        plain
                      >
                        {group.draftEventStatus === 'published' ? 'Publiée' : 'Brouillon'}
                      </Chip>
                    </p>
                  )}
                </div>
              ) : null}

              {status === 'pending' ? (
                <RequestForms
                  groupKey={group.groupKey}
                  requests={group.requests}
                  events={published}
                  suggestedEventId={
                    group.draftEventStatus === 'published' ? group.draftEventId : group.eventId
                  }
                />
              ) : group.eventId === null ? null : (
                <p className="ad-row-meta">
                  Fiche :{' '}
                  <Link href={`/evenements/${group.eventId}`}>
                    {group.eventName ?? 'événement'}
                  </Link>
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
