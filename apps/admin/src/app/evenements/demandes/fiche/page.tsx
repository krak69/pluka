import {
  checkRaceDraft,
  getMyStaffRole,
  getRaceRequestDiscovery,
  listAdminOrganizations,
  listAdminRaceCatalogue,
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

interface DraftGroup {
  readonly groupKey: string;
  readonly name: string;
  readonly city: string | null;
  readonly websiteUrl: string | null;
  readonly month: number | null;
  readonly countryCode: string | null;
  readonly requests: number;
  readonly eventId: string | null;
  readonly draftEventId: string | null;
}

const CATALOGUE_GROUP = /^catalogue:([0-9a-f-]{36})$/;

/** Une course du catalogue sans demande, préparée à l'avance (SOURCES_EXTRACTION §11.2). */
async function catalogueGroup(
  context: ReturnType<typeof adminRaceCatalogueContext>,
  groupKey: string,
): Promise<DraftGroup | null> {
  const entryId = CATALOGUE_GROUP.exec(groupKey)?.[1];
  if (entryId === undefined) return null;
  const [entry] = await listAdminRaceCatalogue(context, { entryId, limit: 1 }).catch(
    redirectOnReadError,
  );
  if (entry === undefined) return null;
  return {
    groupKey,
    name: entry.name,
    city: entry.city,
    websiteUrl: entry.websiteUrl,
    month: entry.usualMonth,
    countryCode: entry.countryCode,
    requests: entry.requests,
    eventId: entry.eventId,
    draftEventId: entry.draftEventId,
  };
}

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

  const pending = groups.find((candidate) => candidate.groupKey === groupe);
  // 0174 : une course du catalogue se prépare sans demande.
  const group = pending ?? (await catalogueGroup(catalogue, groupe));
  // Plus en attente — rattachée, refusée — : la file dit ce qu'elle est devenue.
  if (group === null) redirect('/evenements/demandes');
  if (group.eventId !== null) redirect(`/evenements/${group.eventId}`);
  if (group.draftEventId !== null) redirect(`/evenements/${group.draftEventId}`);

  const step = Number.parseInt(etape ?? '1', 10);
  const proposal = discovery?.status === 'done' ? discovery.proposal : null;
  // Le niveau de chaque valeur (§11.2, 2026-12-22) : calculé ici, jamais stocké.
  const check = checkRaceDraft({
    proposal,
    usualMonth: group.month,
    countryCode: group.countryCode,
  });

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
          proposal,
          check,
        }}
      />
    </main>
  );
}
