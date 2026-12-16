import { NavTabs } from '@pluka/ui';

import type { StaffRole } from '@/components/admin-nav';

/**
 * Onglets d'Utilisateurs : la recherche, et les testeurs bêta. Les testeurs
 * vivaient derrière un bouton de la recherche ; un onglet les rend
 * trouvables sans ajouter d'entrée au menu (AGENTS §40).
 *
 * Le support ne lit pas la liste des testeurs (`admin_list_beta_access`
 * n'est pas une lecture du support, 0073) : l'onglet ne lui est pas proposé.
 */
const TABS = [
  { href: '/utilisateurs', label: 'Recherche' },
  { href: '/utilisateurs/beta', label: 'Testeurs bêta' },
] as const;

export type UsersTab = (typeof TABS)[number]['href'];

export function UsersTabs({
  current,
  staffRole,
}: {
  readonly current: UsersTab;
  readonly staffRole: StaffRole | null;
}) {
  if (staffRole === 'support') return null;

  return (
    <NavTabs
      className="ad-subtabs"
      label="Sections des utilisateurs"
      tabs={TABS.map((tab) => ({
        href: tab.href,
        label: tab.label,
        current: tab.href === current,
      }))}
    />
  );
}
