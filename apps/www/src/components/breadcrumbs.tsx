import Link from 'next/link';

import { publicEnv } from '@/lib/env';

/**
 * Fil d'Ariane des pages secondaires : le lien visible et sa version
 * `BreadcrumbList` pour les moteurs (brief SEO du 2026-12-22, §5). Le dernier
 * élément est la page courante, sans lien.
 */

export type Crumb = { readonly name: string; readonly path: string };

export function breadcrumbJsonLd(items: readonly Crumb[]): string {
  const site = publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: `${site}${item.path}`,
    })),
  }).replace(/</g, '\\u003c');
}

export function Breadcrumbs({
  items,
  onDark = false,
}: {
  readonly items: readonly Crumb[];
  /** Sur une bande sombre (en-tête des pages secondaires). */
  readonly onDark?: boolean;
}) {
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd(items) }}
      />
      <nav aria-label="Fil d’Ariane" className={onDark ? 'rp-crumbs rp-crumbs-dark' : 'rp-crumbs'}>
        <ol>
          {items.map((item, index) =>
            index === items.length - 1 ? (
              <li key={item.path} aria-current="page">
                {item.name}
              </li>
            ) : (
              <li key={item.path}>
                <Link href={item.path}>{item.name}</Link>
              </li>
            ),
          )}
        </ol>
      </nav>
    </>
  );
}
