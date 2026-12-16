import {
  getMyStaffRole,
  getRaceRequestDiscovery,
  listAdminOrganizations,
  listAdminRaceRequests,
} from '@pluka/domain';
import { redirect } from 'next/navigation';

import {
  adminRaceCatalogueContext,
  redirectOnReadError,
  requireAdminConsoleContext,
  staffTeamContext,
} from '@/lib/admin';
import { requireSession } from '@/lib/session';

import { EventWizard } from '../../nouveau/event-wizard';

/**
 * Fiche à valider d'une course demandée — SOURCES_EXTRACTION §11.2, 0168.
 *
 * Les étapes de la création classique, préremplies avec ce que PLUKA sait de
 * la course : nom, ville, site, et le mois habituel en repère — jamais une
 * date. Quand l'IA a lu le site (0169), sa proposition remplit l'édition et
 * les épreuves, chaque valeur avec sa phrase ; sinon, ces champs restent vides.
 * La création part en brouillon et reste liée à la course ; une course qui a
 * déjà sa fiche renvoie vers elle.
 */
export const metadata = { title: 'Fiche à valider' };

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

export default async function RaceRequestDraftPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly groupe?: string; readonly etape?: string }>;
}) {
  const { groupe, etape } = await searchParams;
  if (groupe === undefined || groupe === '') redirect('/evenements/demandes');

  const returnTo = `/evenements/demandes/fiche?groupe=${encodeURIComponent(groupe)}`;
  const session = await requireSession(returnTo);
  if ((await getMyStaffRole(staffTeamContext(session))) === 'support') redirect('/refuse');

  const catalogue = adminRaceCatalogueContext(session);
  const [groups, organizations, discovery] = await Promise.all([
    listAdminRaceRequests(catalogue, { status: 'pending' }).catch(redirectOnReadError),
    requireAdminConsoleContext(returnTo).then((context) =>
      listAdminOrganizations(context, { limit: 500 }).catch(redirectOnReadError),
    ),
    // Une proposition illisible ou une panne ne bloquent pas la fiche.
    getRaceRequestDiscovery(catalogue, { groupKey: groupe }).catch(() => null),
  ]);

  const group = groups.find((candidate) => candidate.groupKey === groupe);
  // Plus en attente — rattachée, refusée — : la file dit ce qu'elle est devenue.
  if (group === undefined) redirect('/evenements/demandes');
  if (group.draftEventId !== null) redirect(`/evenements/${group.draftEventId}`);

  const step = Number.parseInt(etape ?? '1', 10);

  return (
    <main className="ad-wizard-page">
      <EventWizard
        step={Number.isNaN(step) ? 1 : step}
        organizations={organizations.map((organization) => ({
          id: organization.organizationId,
          name: organization.name,
        }))}
        prefill={{
          groupKey: group.groupKey,
          name: group.name,
          city: group.city,
          websiteUrl: group.websiteUrl,
          monthLabel: group.month === null ? null : `en ${MONTHS[group.month - 1] ?? ''}`,
          requests: group.requests,
          proposal: discovery?.status === 'done' ? discovery.proposal : null,
        }}
      />
    </main>
  );
}
