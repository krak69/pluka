import type { MetadataRoute } from 'next';

import { RACE_PAGES, racePagesOfEvent } from '@/content/race-pages';
import { publicEnv } from '@/lib/env';
import { eventPath, isEventIndexable, isIndexable, racePath } from '@/lib/race-page';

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
  '/plan-de-course',
  '/nutrition',
  '/tarifs',
  '/organisateurs',
  '/organisateurs/exemple-brief',
  '/contact',
  '/mentions-legales',
  '/confidentialite',
  '/cgu',
] as const;

/**
 * Pages de course, d'événement et liste : seulement celles qui passent la règle
 * d'indexation du brief §3.6. Aujourd'hui aucune — la seule course est fictive.
 */
function coursePaths(): string[] {
  const races = RACE_PAGES.filter(isIndexable).map(racePath);
  const events = [...new Set(RACE_PAGES.map((page) => page.event.slug))].filter((slug) => {
    const formats = racePagesOfEvent(slug);
    return formats.length > 1 && isEventIndexable(formats);
  });
  return races.length === 0 ? [] : ['/courses', ...events.map(eventPath), ...races];
}

export default function sitemap(): MetadataRoute.Sitemap {
  const site = publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  return [...PAGES, ...coursePaths()].map((path) => ({
    url: `${site}${path === '/' ? '/' : path}`,
  }));
}
