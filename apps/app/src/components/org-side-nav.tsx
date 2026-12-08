'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

import { Icon, type IconName } from '@/components/icon';

/**
 * Navigation de l'espace organisateur — prototype, `screen: 'org'`.
 *
 * Client Component pour deux raisons : savoir quelle entrée est active, et
 * garder l'événement et l'édition choisis d'un écran à l'autre (05_ROUTES
 * §12.1). Les entrées arrivent toutes faites du layout, qui connaît
 * l'organisation.
 */
export interface OrgNavItem {
  readonly href: string;
  readonly label: string;
  readonly icon: IconName;
  /** Préfixe qui rend l'entrée active, quand elle couvre plusieurs écrans. */
  readonly match?: string;
  /** Vrai : actif seulement sur l'adresse exacte (l'accueil). */
  readonly exact?: boolean;
  /**
   * Ce que l'entrée garde du choix en cours : l'événement seul (Accueil, Site :
   * toujours l'édition courante), ou l'événement et l'édition.
   */
  readonly carry?: 'event' | 'edition';
}

export function withSelection(
  item: OrgNavItem,
  event: string | null,
  edition: string | null,
): string {
  if (item.carry === undefined) return item.href;
  const query = new URLSearchParams();
  if (event !== null) query.set('evenement', event);
  if (item.carry === 'edition' && edition !== null) query.set('edition', edition);
  const search = query.toString();
  return search === '' ? item.href : `${item.href}?${search}`;
}

export function OrgSideNav({
  label,
  items,
}: {
  readonly label: string;
  readonly items: readonly OrgNavItem[];
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const event = searchParams.get('evenement');
  const edition = searchParams.get('edition');

  return (
    <nav aria-label={label} className="os-nav">
      <ul>
        {items.map((item) => {
          const prefix = item.match ?? item.href;
          const current =
            item.exact === true
              ? pathname === item.href
              : pathname === prefix || pathname.startsWith(`${prefix}/`);
          return (
            <li key={item.href}>
              <Link
                href={withSelection(item, event, edition)}
                className={current ? 'os-nav-link os-nav-link-current' : 'os-nav-link'}
                aria-current={current ? 'page' : undefined}
              >
                <Icon name={item.icon} size={18} />
                <span>{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
