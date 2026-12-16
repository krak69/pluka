import {
  getAdminUser,
  getAdminUserBetaUsage,
  getMyStaffRole,
  listAdminUserParticipations,
} from '@pluka/domain';
import { DataValue, Divider, EmptyState, SectionHeader, Table } from '@pluka/ui';
import Link from 'next/link';

import { Chip, type ChipTone } from '@/components/admin-page';
import { entitlementLabel, platformRoleLabel } from '@/components/admin-status';
import { stepLabel } from '@/lib/beta-usage';
import { civilDay, day, personName } from '@/lib/format';
import { adminConsoleContext, redirectOnReadError, staffTeamContext } from '@/lib/admin';
import { requireSession } from '@/lib/session';

import {
  GrantSupportForm,
  SupportEndForm,
  SupportRevokeForm,
  type GrantableRace,
} from './support-entitlement-forms';

/**
 * Fiche d'un utilisateur — lecture journalisée.
 *
 * Ce que l'écran montre : identité, réglages d'affichage, droits commerciaux
 * (d'où ils viennent, sur quoi ils portent, jusqu'à quand), courses.
 *
 * Ce qu'il ne montre pas, et ne montrera pas : Plan, Nutrition, Assistance,
 * sorties, profil trailer. §104 les réserve à leur propriétaire, sans exception
 * pour `pluka_admin` — « le support passe par des use cases audités, pas par
 * une lecture directe ».
 *
 * Droits support (0161, 04_ENTITLEMENTS §95-96) : un admin PLUKA accorde un
 * Race Pass sur une course du compte ou PLUKA+ temporaire, change sa date de
 * fin, le révoque. Support lit, n'écrit pas.
 *
 * Parcours bêta (0163) : pour un testeur, les étapes franchies et leurs dates,
 * pour l'aider quand il écrit. PLUKA admin et support ; lecture journalisée.
 * Ce sont des repères d'usage, pas sa préparation.
 */
export const metadata = { title: 'Utilisateur' };

const KIND: Readonly<Record<string, string>> = {
  race_pass: 'Race Pass',
  plus: 'PLUKA+',
  organizer_included: 'Inclus par l’organisation',
};

const SOURCE: Readonly<Record<string, string>> = {
  purchase: 'acheté',
  subscription: 'abonnement',
  partner_sale: 'vendu par l’organisation',
  organization: 'offert par l’organisation',
  beta: 'bêta',
  support: 'accordé par PLUKA',
  migration: 'repris',
  promotion: 'promotion',
};

const STATUS: Readonly<Record<string, { readonly label: string; readonly tone: ChipTone }>> = {
  active: { label: 'En cours', tone: 'success' },
  expired: { label: 'Échu', tone: 'neutral' },
  revoked: { label: 'Révoqué', tone: 'warning' },
  pending: { label: 'En attente', tone: 'neutral' },
};

const PARTICIPATION: Readonly<Record<string, string>> = {
  active: 'En préparation',
  finished: 'Terminée',
  dns: 'Non partant',
  dnf: 'Abandon',
  archived: 'Archivée',
};

/** Un instant en date civile de Paris, pour un champ `date`. */
function parisDay(date: Date): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(date);
}

/** Un mois plus tard : la durée d'un geste support courant, à ajuster. */
function inOneMonth(): string {
  const date = new Date();
  date.setMonth(date.getMonth() + 1);
  return parisDay(date);
}

function period(startsAt: string | null, endsAt: string | null): string {
  const from = startsAt === null ? '' : `du ${day(startsAt)}`;
  return endsAt === null ? `${from} · sans terme` : `${from} au ${day(endsAt)}`;
}

export default async function UserPage({
  params,
}: {
  readonly params: Promise<{ readonly userId: string }>;
}) {
  const { userId } = await params;
  const session = await requireSession(`/utilisateurs/${userId}`);
  const context = adminConsoleContext(session);

  const [user, participations, staffRole] = await Promise.all([
    getAdminUser(context, { userId }).catch(redirectOnReadError),
    // L'heure du serveur, passée au domaine : le tarif se juge à cet instant (AGENTS §35).
    listAdminUserParticipations(context, { userId }, new Date().toISOString()).catch(
      redirectOnReadError,
    ),
    getMyStaffRole(staffTeamContext(session)),
  ]);
  const canWrite = staffRole !== 'support';
  const betaUsage = await getAdminUserBetaUsage(context, { userId }).catch(redirectOnReadError);

  const open = user.entitlements.filter((entitlement) => entitlement.status === 'active');
  const closed = user.entitlements.filter((entitlement) => entitlement.status !== 'active');
  const plusOpen = open.some((entitlement) => entitlement.kind === 'plus');
  const races: readonly GrantableRace[] = participations.map((participation) => ({
    participantRaceId: participation.participantRaceId,
    label: `${participation.eventName} ${String(participation.editionYear)} · ${participation.raceName}`,
    covered:
      plusOpen ||
      open.some((entitlement) => entitlement.participantRaceId === participation.participantRaceId),
  }));

  return (
    <main className="ad-page">
      <Link href="/utilisateurs" className="pk-link">
        Utilisateurs
      </Link>

      <SectionHeader
        eyebrow="Utilisateur"
        title={personName(user.firstName, user.lastName, user.email)}
      />

      <p className="pk-body ad-notice">Cette consultation est inscrite au journal d’audit.</p>

      <div className="ad-facts">
        <DataValue label="Email" value={user.email} />
        <DataValue label="Rôle plateforme" value={platformRoleLabel(user.platformRole)} />
        <DataValue label="Droit résolu" value={entitlementLabel(user.entitlementLevel)} />
        <DataValue label="Courses préparées" value={user.racesCount} />
        <DataValue label="Langue" value={user.locale} />
        <DataValue label="Fuseau" value={user.timezone} />
        <DataValue label="Inscrit le" value={day(user.createdAt)} />
      </div>

      {betaUsage.length === 0 ? null : (
        <>
          <Divider spaced />

          <section className="ad-org-panel" aria-labelledby="parcours-title" id="parcours-beta">
            <h2 id="parcours-title" className="ad-org-panel-title">
              Parcours bêta
            </h2>
            <p className="pk-body ad-measure">
              Les étapes franchies et quand : de quoi situer un testeur qui écrit. Rien de sa
              préparation n’est lisible ici.
            </p>
            <ol className="ad-usage-path">
              {betaUsage.map((item) => (
                <li key={item.step} className="ad-usage-path-step">
                  <span className="ad-usage-label">{stepLabel(item.step)}</span>
                  {item.times === 0 || item.firstAt === null || item.lastAt === null ? (
                    <span className="ad-row-meta">Pas encore</span>
                  ) : (
                    <span className="ad-usage-value">
                      {item.times === 1
                        ? `le ${day(item.firstAt)}`
                        : `${String(item.times)} fois · du ${day(item.firstAt)} au ${day(item.lastAt)}`}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </section>
        </>
      )}

      <Divider spaced />

      <section className="ad-org-panel" aria-labelledby="droits-title" id="droits">
        <h2 id="droits-title" className="ad-org-panel-title">
          Droits
        </h2>
        <p className="pk-body ad-measure">
          Le droit le plus large gagne (04_ENTITLEMENTS §21). Un droit échu ne donne plus rien, même
          s’il reste affiché ici.
        </p>

        {user.entitlements.length === 0 ? (
          <EmptyState
            label="Droits"
            title="Aucun droit enregistré."
            detail="Ce compte est au niveau gratuit : rien n’a été acheté ni offert."
          >
            <p>
              Un achat, un accès inclus par l’organisation ou un geste du support créerait une ligne
              ici.
            </p>
          </EmptyState>
        ) : (
          <ul className="ad-rows">
            {[...open, ...closed].map((entitlement, index) => {
              const status = STATUS[entitlement.status];
              const editable =
                canWrite &&
                entitlement.id !== null &&
                entitlement.source === 'support' &&
                entitlement.status === 'active';
              const scope =
                entitlement.kind === 'plus'
                  ? 'toutes ses courses'
                  : (entitlement.raceLabel ?? 'course supprimée');

              return (
                <li
                  key={entitlement.id ?? `${entitlement.kind}-${String(index)}`}
                  className="ad-row"
                >
                  <div className="ad-row-main">
                    <span>
                      {KIND[entitlement.kind] ?? entitlement.kind} · {scope}
                    </span>
                    <span className="ad-row-meta">
                      {SOURCE[entitlement.source] ?? entitlement.source}
                      {entitlement.organizationName === null
                        ? ''
                        : ` (${entitlement.organizationName})`}
                      {' · '}
                      {period(entitlement.startsAt, entitlement.endsAt)}
                    </span>
                    {entitlement.grantReason === null ? null : (
                      <span className="ad-row-meta">Raison : {entitlement.grantReason}</span>
                    )}
                    {entitlement.revokedAt === null ? null : (
                      <span className="ad-row-meta">
                        Révoqué le {day(entitlement.revokedAt)}
                        {entitlement.revokeReason === null ? '' : ` : ${entitlement.revokeReason}`}
                      </span>
                    )}
                  </div>
                  <Chip tone={status?.tone ?? 'neutral'}>
                    {status?.label ?? entitlement.status}
                  </Chip>
                  {!editable || entitlement.id === null ? null : (
                    <details className="ad-disclosure ad-row-disclosure">
                      <summary>Modifier</summary>
                      <SupportEndForm
                        userId={user.userId}
                        entitlementId={entitlement.id}
                        endsOn={
                          entitlement.endsAt === null
                            ? inOneMonth()
                            : parisDay(new Date(entitlement.endsAt))
                        }
                      />
                      <SupportRevokeForm userId={user.userId} entitlementId={entitlement.id} />
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {canWrite ? (
          <details className="ad-disclosure">
            <summary>Accorder un droit</summary>
            <p className="pk-body ad-measure">
              Pour corriger un problème : un paiement débité sans accès, un geste commercial, un
              partenaire. Le droit porte la source « accordé par PLUKA » et une date de fin ; le
              geste est inscrit au journal.
            </p>
            <GrantSupportForm
              userId={user.userId}
              races={races}
              plusOpen={plusOpen}
              defaultEndsOn={inOneMonth()}
            />
          </details>
        ) : (
          <p className="pk-body ad-measure">
            Accorder, prolonger ou révoquer un droit est réservé aux admins PLUKA.
          </p>
        )}
      </section>

      <Divider spaced />

      <h2 className="pk-h2 ad-section-title">Courses</h2>

      <p className="pk-body ad-measure">
        La date d’inscription fonde le tarif early bird (00_PRODUCT_SPEC §6.5.3) : vérifiée quand
        l’organisation l’a transmise par son fichier, déclarée sinon (jour d’arrivée sur PLUKA).
      </p>

      {participations.length === 0 ? (
        <EmptyState
          label="Courses"
          title="Aucune course."
          detail="Ce compte n’est inscrit à aucune course."
        >
          <p>Une course ajoutée ou une invitation acceptée créerait une ligne ici.</p>
        </EmptyState>
      ) : (
        <Table
          caption={`${String(participations.length)} course${participations.length > 1 ? 's' : ''}`}
          columns={[
            { key: 'race', label: 'Course' },
            { key: 'start', label: 'Départ' },
            { key: 'registered', label: 'Inscrit le' },
            { key: 'earlyBird', label: 'Tarif inscrit' },
            { key: 'status', label: 'État' },
          ]}
          rows={participations.map((participation) => ({
            key: participation.participantRaceId,
            cells: {
              race: `${participation.eventName} ${String(participation.editionYear)} · ${participation.raceName}`,
              start: day(participation.raceStart),
              registered: `${civilDay(participation.registration.day)} · ${
                participation.registration.origin === 'verified' ? 'vérifiée' : 'déclarée'
              }`,
              earlyBird:
                participation.earlyBird.lastDay === null
                  ? 'non calculable'
                  : `${participation.earlyBird.openNow ? 'ouvert' : 'fermé'} · jusqu’au ${civilDay(participation.earlyBird.lastDay)}`,
              status: PARTICIPATION[participation.status] ?? participation.status,
            },
          }))}
        />
      )}

      <Divider spaced />

      <h2 className="pk-h2 ad-section-title">Ce qui n’est pas lisible ici</h2>

      <p className="pk-body ad-measure">
        Plan, Nutrition, Assistance, sorties et profil trailer appartiennent à leur propriétaire.
        Aucun rôle de plateforme n’y donne accès, et cet écran ne les demande pas.
      </p>
    </main>
  );
}
