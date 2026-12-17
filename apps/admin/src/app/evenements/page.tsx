import {
  getMyStaffRole,
  listAdminOrganizations,
  listEventEntriesForAdministration,
  type EventListEntry,
} from '@pluka/domain';
import Link from 'next/link';

import { AdminIcon } from '@/components/admin-icon';
import { ConsoleNotice } from '@/components/console-action';
import { AdminEmpty, AdminPageHeader, Chip } from '@/components/admin-page';
import { AdminStatus, managementStatusLabel } from '@/components/admin-status';
import {
  adminConsoleContext,
  courseContext,
  redirectOnDomainError,
  redirectOnReadError,
  staffTeamContext,
} from '@/lib/admin';
import { consoleNotice, type ConsoleNoticeParams } from '@/lib/console-notice';
import { requireSession } from '@/lib/session';

import { editionDates } from './[eventId]/event-overview';
import { EventsTabs } from './tabs';

/**
 * Événements — `adminTab: 'events'` du prototype, 00_PRODUCT_SPEC §3.5.
 *
 * Titre et « Créer un événement » sur une ligne, puis une carte par
 * événement : nom, organisation gestionnaire, type, statut. La création vit
 * sur sa propre page, `/evenements/nouveau`.
 *
 * Le **type** se lit sur `management_status` (voir `managementStatusLabel`),
 * la ligne d'organisation sur `organization_id` : les deux restent
 * indépendants à l'écran comme en base.
 *
 * La **date** du prototype n'est pas rendue : elle appartient à l'édition,
 * pas à l'événement, et la liste ne lit que les événements.
 */
export const metadata = { title: 'Événements' };

function todayInParis(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

/** La date et le contenu de l'édition à suivre, ou ce qui manque. */
function editionLine(entry: EventListEntry): string {
  const { edition } = entry;
  if (edition === null) return 'Aucune édition';
  const races =
    entry.racesCount === 0
      ? 'aucune épreuve'
      : `${String(entry.racesCount)} épreuve${entry.racesCount > 1 ? 's' : ''}`;
  const when = entry.editionIsPast
    ? `Dernière édition le ${editionDates(edition)}, aucune à venir`
    : `${String(edition.year)} · ${editionDates(edition)}`;
  return `${when} · ${races}`;
}

export default async function EventsPage({
  searchParams,
}: {
  readonly searchParams: Promise<ConsoleNoticeParams>;
}) {
  const session = await requireSession('/evenements');
  const notice = consoleNotice(await searchParams);

  const [events, organizations] = await Promise.all([
    listEventEntriesForAdministration(courseContext(session), {}, todayInParis()).catch(
      redirectOnDomainError,
    ),
    listAdminOrganizations(adminConsoleContext(session), { limit: 500 }).catch(redirectOnReadError),
  ]);

  const organizationName = new Map(
    organizations.map((organization) => [organization.organizationId, organization.name]),
  );
  // Support lit la liste sans le geste de création (0035).
  const staffRole = await getMyStaffRole(staffTeamContext(session));
  const readOnly = staffRole === 'support';

  return (
    <main className="ad-page">
      <AdminPageHeader
        title="Événements"
        {...(readOnly
          ? {}
          : {
              aside: (
                <Link href="/evenements/nouveau" className="pk-btn pk-button-primary">
                  <AdminIcon name="Plus" size={16} />
                  Créer un événement
                </Link>
              ),
            })}
      />
      <EventsTabs current="/evenements" staffRole={staffRole} />
      <ConsoleNotice notice={notice} />

      {events.length === 0 ? (
        <AdminEmpty icon="CalendarDots" title="Aucun événement.">
          <p>Le premier événement se crée avec « Créer un événement ».</p>
          <p>Un événement porte ses éditions, et chaque édition ses épreuves.</p>
        </AdminEmpty>
      ) : (
        <ul
          className="ad-cards"
          aria-label={`${events.length} événement${events.length > 1 ? 's' : ''}`}
        >
          {events.map(({ event, ...entry }) => (
            <li key={event.id}>
              <Link href={`/evenements/${event.id}`} className="ad-card">
                <span className="ad-card-main">
                  <span className="ad-card-title">{event.name}</span>
                  <span className="ad-card-edition">{editionLine({ event, ...entry })}</span>
                  <span className="ad-card-meta">
                    {/* §4.1 : sans organisation gestionnaire, seul pluka_admin administre l'événement.
                        Le libellé ne dit rien du type, que porte la pastille. */}
                    {event.organizationId === null
                      ? 'Sans organisation gestionnaire'
                      : `Géré par ${organizationName.get(event.organizationId) ?? 'une organisation introuvable'}`}
                    <span className="ad-mono"> · {event.slug}</span>
                  </span>
                </span>

                <Chip tone="neutral" plain>
                  {managementStatusLabel(event.managementStatus)}
                </Chip>
                <AdminStatus domain="event" status={event.status} />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
