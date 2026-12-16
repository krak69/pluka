import { NavTabs } from '@pluka/ui';

import type { StaffRole } from '@/components/admin-nav';

/**
 * Onglets d'Événements : les fiches PLUKA, les courses demandées par les
 * coureurs (0167), puis le catalogue des courses (0166) — des courses
 * connues sans fiche. Un onglet plutôt qu'une entrée de
 * menu (AGENTS §40). Le support ne lit ni la file ni le catalogue : les onglets
 * ne lui sont pas proposés.
 */
const TABS = [
  { href: '/evenements', label: 'Événements' },
  { href: '/evenements/demandes', label: 'Courses demandées' },
  { href: '/evenements/catalogue', label: 'Catalogue des courses' },
] as const;

export type EventsTab = (typeof TABS)[number]['href'];

export function EventsTabs({
  current,
  staffRole,
}: {
  readonly current: EventsTab;
  readonly staffRole: StaffRole | null;
}) {
  if (staffRole === 'support') return null;

  return (
    <NavTabs
      className="ad-subtabs"
      label="Sections des événements"
      tabs={TABS.map((tab) => ({
        href: tab.href,
        label: tab.label,
        current: tab.href === current,
      }))}
    />
  );
}
