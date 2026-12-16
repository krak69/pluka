import { BETA_USAGE_STEPS } from '@pluka/db';
import { getAdminBetaUsage, getMyStaffRole, listAdminBetaTesters } from '@pluka/domain';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { AdminEmpty, AdminPageHeader, AdminSectionLabel } from '@/components/admin-page';
import { redirectOnReadError, requireAdminConsoleContext, staffTeamContext } from '@/lib/admin';
import { share, stepLabel, stepsReached, weekLabel } from '@/lib/beta-usage';
import { day, personName } from '@/lib/format';
import { requireSession } from '@/lib/session';

import { UsersTabs } from '../tabs';

/**
 * Utilisateurs · Usage de la bêta — migration 0163.
 *
 * Où les testeurs décrochent : pour chaque étape du parcours, combien l'ont
 * franchie, puis combien sont actifs chaque semaine. Puis les testeurs un par
 * un, pour suivre et aider celui qui écrit (décision du 2026-12-16) : la liste
 * est nominative, donc journalisée (03_PRIVACY_RLS §104). Aucun contenu de
 * préparation n'est enregistré (AGENTS §63).
 *
 * Réservé à PLUKA admin : le support ne lit pas la mesure (la fonction SQL le
 * refuse ; l'onglet ne lui est pas proposé).
 */
export const metadata = { title: 'Usage de la bêta' };

const WEEKS = 8;

export default async function BetaUsagePage() {
  const session = await requireSession('/utilisateurs/usage');
  const staffRole = await getMyStaffRole(staffTeamContext(session));
  if (staffRole === 'support') redirect('/utilisateurs');

  const context = await requireAdminConsoleContext('/utilisateurs/usage');
  const [usage, testers] = await Promise.all([
    getAdminBetaUsage(context, { weeks: WEEKS }).catch(redirectOnReadError),
    listAdminBetaTesters(context).catch(redirectOnReadError),
  ]);
  const total = usage.totalTesters;
  const busiest = Math.max(1, ...usage.weeks.map((week) => week.activeTesters));

  return (
    <main className="ad-page">
      <AdminPageHeader
        title="Utilisateurs"
        lede="Où les testeurs bêta en sont : combien ont franchi chaque étape, combien sont actifs chaque semaine, puis chacun d’eux. Des étapes et des dates, jamais le contenu de leur préparation."
      />

      <UsersTabs current="/utilisateurs/usage" staffRole={staffRole} />

      {total === 0 ? (
        <AdminEmpty icon="UserList" title="Aucun testeur pour l’instant.">
          <p>
            Un testeur compte dès que son accès bêta est ouvert. Les étapes sont enregistrées depuis
            le 16 décembre 2026, et reprises pour ce qui existait avant.
          </p>
        </AdminEmpty>
      ) : (
        <>
          <AdminSectionLabel>
            Parcours · {total} testeur{total > 1 ? 's' : ''}
          </AdminSectionLabel>
          <ol className="ad-usage-steps">
            {usage.steps.map((item) => {
              const part = share(item.testers, total);
              return (
                <li key={item.step} className="ad-usage-step">
                  <span className="ad-usage-label">{stepLabel(item.step)}</span>
                  <span className="ad-usage-track" aria-hidden="true">
                    <span className="ad-usage-bar" style={{ width: `${String(part)}%` }} />
                  </span>
                  <span className="ad-usage-value">
                    {item.testers} sur {total} · {part} %
                  </span>
                </li>
              );
            })}
          </ol>

          <AdminSectionLabel>Testeurs actifs par semaine</AdminSectionLabel>
          <p className="ad-card-meta">
            Actif : au moins une étape franchie dans la semaine (du lundi au dimanche, heure de
            Paris).
          </p>
          <ol className="ad-usage-weeks">
            {usage.weeks.map((week, index) => (
              <li key={week.weekStart} className="ad-usage-week">
                <span className="ad-usage-label">
                  {weekLabel(week.weekStart, index === usage.weeks.length - 1)}
                </span>
                <span className="ad-usage-track" aria-hidden="true">
                  <span
                    className="ad-usage-bar"
                    style={{
                      width: `${String(Math.round((week.activeTesters / busiest) * 100))}%`,
                    }}
                  />
                </span>
                <span className="ad-usage-value">
                  {week.activeTesters} actif{week.activeTesters > 1 ? 's' : ''}
                </span>
              </li>
            ))}
          </ol>

          <AdminSectionLabel>Testeurs · le plus récemment actif d’abord</AdminSectionLabel>
          <p className="ad-card-meta">
            Cette liste nomme les testeurs : sa consultation est inscrite au journal d’audit. Leur
            parcours étape par étape est sur leur fiche.
          </p>
          <ul className="ad-usage-testers">
            {testers.map((tester) => (
              <li key={tester.userId} className="ad-usage-tester">
                <Link href={`/utilisateurs/${tester.userId}#parcours-beta`} className="pk-link">
                  {personName(tester.firstName, tester.lastName, tester.email)}
                </Link>
                <span className="ad-usage-value">
                  {stepsReached(tester.stepsReached, BETA_USAGE_STEPS.length)}
                </span>
                <span className="ad-row-meta">
                  {tester.lastStep === null || tester.lastActivityAt === null
                    ? 'Aucune étape enregistrée'
                    : `Dernière : ${stepLabel(tester.lastStep)}, le ${day(tester.lastActivityAt)}`}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
