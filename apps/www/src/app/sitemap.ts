import type { MetadataRoute } from 'next';

import { publicEnv } from '@/lib/env';

/**
 * Pages indexables du site public — brief SEO du 2026-12-22, §5.
 *
 * Seulement celles qui ont un contenu propre : les pages « bientôt » et la FAQ
 * recopiée sont en `noindex` et n'y figurent pas. Pas de `lastModified` : ces
 * pages sont statiques et une date inventée mentirait aux moteurs ; les pages
 * de course, lues en base, porteront la vraie date de leur dernière publication.
 */
const PAGES = [
  '/',
  '/organisateurs',
  '/contact',
  '/mentions-legales',
  '/confidentialite',
  '/cgu',
] as const;

export default function sitemap(): MetadataRoute.Sitemap {
  const site = publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  return PAGES.map((path) => ({ url: `${site}${path === '/' ? '/' : path}` }));
}
