import {
  DomainError,
  getMyOrganization,
  hasOrganizationRole,
  listMyOrganizations,
} from '@pluka/domain';
import { Logo } from '@pluka/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';

import { Icon } from '@/components/icon';
import { OrgSideNav } from '@/components/org-side-nav';
import { communityEnabled } from '@/lib/community';
import { requireSession } from '@/lib/session';
import { sessionTeamContext } from '@/lib/team';

/**
 * Cadre d'une organisation — `/org/[organizationId]` (05_ROUTES_FLOWS §6.1).
 *
 * Garde d'appartenance : un non-membre reçoit un 404, qui ne confirme pas que
 * l'organisation existe (03_PRIVACY_RLS §120). Un identifiant qui n'est pas un
 * UUID est traité de même.
 *
 * Habillage du prototype (`screen: 'org'`) : une colonne claire sur toute la
 * hauteur — l'organisation, la navigation canonique (Accueil, Ma course,
 * Analyse, Participants), les paramètres à part (06_DESIGN_SYSTEM §68) — et un
 * en-tête au-dessus d'un contenu en pleine largeur.
 */
export default async function OrganizationLayout({
  children,
  params,
}: {
  readonly children: ReactNode;
  readonly params: Promise<{ readonly organizationId: string }>;
}) {
  const { organizationId } = await params;
  const session = await requireSession(`/org/${organizationId}`);

  const organization = await getMyOrganization(sessionTeamContext(session), {
    organizationId,
  }).catch((error: unknown) => {
    if (
      error instanceof DomainError &&
      (error.code === 'not_found' || error.code === 'validation')
    ) {
      notFound();
    }
    throw error;
  });

  // « Mes organisations » ne sert qu'à qui en a plusieurs : avec une seule, /org ramène ici.
  const organizationCount = await listMyOrganizations(sessionTeamContext(session)).then(
    (list) => list.length,
    () => 2,
  );
  const base = `/org/${organizationId}`;

  return (
    <div className="os-shell">
      <aside className="os-side">
        <div className="os-org">
          {organizationCount > 1 ? (
            <Link href="/org" className="os-org-back">
              Mes organisations
            </Link>
          ) : null}
          <p className="os-org-name">{organization.organizationName}</p>
          <p className="os-org-sub">Espace organisateur</p>
          <p className="os-powered">
            powered by <Logo variant="mark" tone="foret" height={16} />
          </p>
        </div>

        <OrgSideNav
          label="Organisation"
          items={[
            { href: base, label: 'Accueil', icon: 'House', exact: true, carry: 'event' },
            {
              href: `${base}/course/informations`,
              label: 'Ma course',
              icon: 'BookOpenText',
              match: `${base}/course`,
              carry: 'edition',
            },
            { href: `${base}/analyse`, label: 'Analyse', icon: 'ChartLineUp', carry: 'edition' },
            {
              href: `${base}/participants`,
              label: 'Participants',
              icon: 'UsersThree',
              carry: 'edition',
            },
            // §53 : les échanges des participants ne s'ouvrent qu'à l'owner et à l'admin.
            ...(communityEnabled() && hasOrganizationRole(organization.role, 'admin')
              ? [
                  {
                    href: `${base}/communaute`,
                    label: 'Communauté',
                    icon: 'ChatsCircle' as const,
                    carry: 'edition' as const,
                  },
                ]
              : []),
          ]}
        />

        <div className="os-side-group">
          <p className="pk-label os-side-label">Paramètres</p>
          <OrgSideNav
            label="Paramètres"
            items={[
              {
                href: `${base}/parametres/site`,
                label: 'Site',
                icon: 'GlobeSimple',
                carry: 'event',
              },
              { href: `${base}/parametres/equipe`, label: 'Équipe', icon: 'UserList' },
            ]}
          />
        </div>

        <div className="os-side-foot">
          <Link href="/" className="os-side-back">
            <Icon name="ArrowLeft" size={16} />
            Espace coureur
          </Link>
        </div>
      </aside>

      <div className="os-frame">
        <header className="os-header">
          <span className="os-header-title">Espace organisateur</span>
          <span className="os-header-org">{organization.organizationName}</span>
        </header>
        {organization.suspended ? (
          // 0143 : la base ne laisse plus que la lecture ; l'écran le dit, une fois, en haut.
          <p className="os-suspended" role="status">
            <strong>Organisation suspendue.</strong> Vous pouvez consulter votre espace, mais rien
            n’y est modifiable pour l’instant. Les coureurs gardent leur accès et les informations
            publiées. Contactez l’équipe PLUKA pour réactiver l’organisation.
          </p>
        ) : null}
        <main className="or-main os-main">{children}</main>
      </div>
    </div>
  );
}
