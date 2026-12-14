'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { Icon } from '@/components/icon';

/**
 * La navigation d'un site d'événement — EVENT_SITE §2 : une page sans contenu
 * n'est pas proposée. Sur mobile, un `<details>` : le menu s'ouvre sans
 * attendre le script, et se referme au changement de page.
 */
export interface SiteNavLink {
  readonly href: string;
  readonly label: string;
}

function current(pathname: string, href: string): boolean {
  if (href.includes('#')) return false;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function SiteNav({ links }: { readonly links: readonly SiteNavLink[] }) {
  const pathname = usePathname();
  // La page épreuve appartient à la rubrique « Épreuves ».
  const inRaces = pathname.startsWith('/epreuves/');

  const aria = (href: string) =>
    current(pathname, href) || (inRaces && href === '/#epreuves') ? 'page' : undefined;

  return (
    <>
      <nav className="es-hd-nav" aria-label="Navigation principale">
        {links.map((link) => (
          <Link
            key={link.href}
            href={link.href}
            className="es-hd-link"
            aria-current={aria(link.href)}
          >
            {link.label}
          </Link>
        ))}
      </nav>
      <details className="es-menu" key={pathname}>
        <summary aria-label="Ouvrir le menu">
          <Icon name="List" size={22} />
        </summary>
        <nav className="es-menu-panel" aria-label="Navigation principale">
          {links.map((link) => (
            <Link key={link.href} href={link.href} aria-current={aria(link.href)}>
              {link.label}
            </Link>
          ))}
        </nav>
      </details>
    </>
  );
}
