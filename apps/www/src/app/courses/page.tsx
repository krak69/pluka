import type { Metadata } from 'next';

import { RunnerHeader } from '@/components/page-headers';
import { SiteFooter } from '@/components/site-footer';
import * as home from '@/content/homepage';
import { RACE_PAGES, type RacePage, racePagesOfEvent } from '@/content/race-pages';
import { CourseFinder, type FinderEvent } from '@/app/courses/course-finder';
import { eventPath, figuresOf, formatDay, isIndexable, racePath } from '@/lib/race-page';

import '../race-page.css';

/**
 * Toutes les courses, avec recherche — brief SEO du 2026-12-22, §2.
 *
 * Données statiques (05_ROUTES_FLOWS §12.11) : la seule course est fictive,
 * signalée comme telle. La liste ne s'indexe qu'avec au moins une page de
 * course indexable (§3.6) : une liste de pages vides n'a rien à faire dans un
 * moteur. Une course non publique n'y figure jamais : les pages statiques
 * n'en contiennent pas, et le futur DTO public les exclura.
 */

const TITLE = 'Courses de trail : barrières, ravitos, matériel – PLUKA';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description:
    'Les courses de trail que PLUKA a vérifiées : barrières horaires, ravitaillements, matériel obligatoire et assistance, avec la source de chaque info.',
  alternates: { canonical: '/courses' },
  robots: RACE_PAGES.some(isIndexable) ? undefined : { index: false, follow: true },
};

/** Un événement par entrée, ses formats du plus long au plus court, par date. */
function finderEvents(): FinderEvent[] {
  const slugs = [...new Set(RACE_PAGES.map((page) => page.event.slug))];

  return slugs
    .map((slug) => racePagesOfEvent(slug))
    .filter((formats): formats is readonly [RacePage, ...RacePage[]] => formats.length > 0)
    .map((formats) => {
      const [first] = formats;
      const days = [...new Set(formats.map((page) => page.date))].sort();
      const places = [...new Set(formats.flatMap((page) => page.startPlace ?? []))];

      return {
        slug: first.event.slug,
        name: first.event.name,
        // Un seul format : l'événement redirige vers sa course, on y va directement.
        href: formats.length === 1 ? racePath(first) : eventPath(first.event.slug),
        when: days.map(formatDay).join(' et '),
        place: places.length === 0 ? null : places.join(', '),
        fictional: formats.some((page) => page.fictional),
        haystack: [first.event.name, ...places, ...formats.map((page) => page.race.name)].join(' '),
        firstDay: days[0] ?? '',
        formats: formats.map((page) => ({
          slug: page.race.slug,
          name: page.race.name,
          href: racePath(page),
          figures: figuresOf(page),
        })),
      };
    })
    .sort((a, b) => a.firstDay.localeCompare(b.firstDay))
    .map(({ firstDay: _firstDay, ...event }) => event);
}

export default function CoursesPage() {
  return (
    <div className="lp-shell">
      <RunnerHeader />

      <main className="lp-main rp-page">
        <header className="rp-header">
          <h1 className="rp-h1">Courses de trail{'\u00a0'}: barrières, ravitos, matériel</h1>
          <p className="rp-lede">
            Pour chaque course, ce que l’organisation a publié, vérifié par PLUKA, avec sa source :
            barrières horaires, ravitaillements, matériel obligatoire et assistance.
          </p>
        </header>

        <section className="rp-section" aria-label="Liste des courses">
          <CourseFinder events={finderEvents()} />
        </section>
      </main>

      <SiteFooter
        tagline={home.footerTagline}
        columns={home.footerColumns}
        domain="pluka.run"
        disclaimer={home.footerDisclaimer}
      />
    </div>
  );
}
