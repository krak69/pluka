import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { RunnerHeader } from '@/components/page-headers';
import { SiteFooter } from '@/components/site-footer';
import * as home from '@/content/homepage';
import {
  RACE_PAGES,
  type RacePage,
  racePageCopy as copy,
  racePagesOfEvent,
} from '@/content/race-pages';
import { publicEnv } from '@/lib/env';
import {
  eventPath,
  figuresOf,
  formatClock,
  formatDay,
  formatDuration,
  isEventIndexable,
  racePath,
} from '@/lib/race-page';

import '../../race-page.css';

/**
 * Un événement et ses formats — brief SEO du 2026-12-22, §2.
 *
 * Données statiques, comme la page de course (05_ROUTES_FLOWS §12.11). Un
 * événement qui n'a qu'un format redirige vers sa course, en redirection
 * temporaire : un format peut s'ajouter (brief §2). L'événement ne s'indexe
 * que si l'un de ses formats s'indexe (§3.6).
 */

type Params = { readonly event: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return [...new Set(RACE_PAGES.map((page) => page.event.slug))].map((event) => ({ event }));
}

async function formatsOf(params: Promise<Params>): Promise<readonly [RacePage, ...RacePage[]]> {
  const { event } = await params;
  const [first, ...others] = racePagesOfEvent(event);
  if (first === undefined) notFound();
  return [first, ...others];
}

/** L'année de l'événement : la plus proche de ses formats. */
function yearOf(formats: readonly RacePage[]): number {
  return Math.min(...formats.map((page) => page.year));
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<Params>;
}): Promise<Metadata> {
  const formats = await formatsOf(params);
  const [first] = formats;
  const title = `${first.event.name} ${String(yearOf(formats))} : tous les parcours – PLUKA`;
  const description = `${first.event.name} ${String(yearOf(formats))} : ${formats
    .map((page) => `${page.race.name}${figuresOf(page) === '' ? '' : ` (${figuresOf(page)})`}`)
    .join(', ')}. Barrières, ravitos et matériel de chaque format, avec leurs sources.`;

  return {
    title: { absolute: title },
    description,
    alternates: { canonical: eventPath(first.event.slug) },
    robots: isEventIndexable(formats) ? undefined : { index: false, follow: true },
    openGraph: { title, description, url: eventPath(first.event.slug), type: 'website' },
  };
}

function breadcrumbJsonLd(event: RacePage['event']): string {
  const site = publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  const items = [
    { name: 'Accueil', path: '/' },
    { name: 'Courses', path: '/courses' },
    { name: event.name, path: eventPath(event.slug) },
  ];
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

export default async function EventPageRoute({ params }: { readonly params: Promise<Params> }) {
  const formats = await formatsOf(params);
  const [first] = formats;
  if (formats.length === 1) redirect(racePath(first));

  const year = yearOf(formats);
  const days = [...new Set(formats.map((page) => page.date))].sort();
  const places = [...new Set(formats.flatMap((page) => page.startPlace ?? []))];

  return (
    <div className="lp-shell">
      <RunnerHeader />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd(first.event) }}
      />

      <main className="lp-main rp-page">
        <nav aria-label="Fil d’Ariane" className="rp-crumbs">
          <ol>
            <li>
              <Link href="/">Accueil</Link>
            </li>
            <li>
              <Link href="/courses">Courses</Link>
            </li>
            <li aria-current="page">{first.event.name}</li>
          </ol>
        </nav>

        {formats.some((page) => page.fictional) ? (
          <p className="rp-fictional" role="note">
            {copy.fictional}
          </p>
        ) : null}

        <header className="rp-header">
          <h1 className="rp-h1">
            {first.event.name} {String(year)}
            {'\u00a0'}: tous les parcours
          </h1>
          <p className="rp-lede">
            {String(formats.length)} formats
            {days.length === 0 ? '' : `, ${days.map(formatDay).join(' et ')}`}
            {places.length === 0 ? '' : `, au départ de ${places.join(' et ')}`}.
          </p>
        </header>

        <section className="rp-section" aria-labelledby="formats">
          <h2 id="formats" className="rp-h2">
            Les formats
          </h2>
          <ul className="rp-formats">
            {formats.map((page) => {
              const [wave] = page.waves;
              const details = [
                figuresOf(page),
                page.waves.length === 1 && wave !== undefined
                  ? `départ ${formatClock(wave.startAt, page.timeZone)}`
                  : '',
                page.timeLimitMinutes === undefined
                  ? ''
                  : `temps limite ${formatDuration(page.timeLimitMinutes)}`,
              ].filter((value) => value !== '');

              return (
                <li key={page.race.slug} className="rp-format">
                  <h3 className="rp-format-name">
                    <Link href={racePath(page)}>{page.race.name}</Link>
                  </h3>
                  {details.length === 0 ? null : (
                    <p className="rp-format-figures">{details.join(' · ')}</p>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="rp-disclaimer">{copy.disclaimer}</p>
        </section>

        <nav className="rp-links" aria-label="Autour de cet événement">
          <ul>
            <li>
              <Link href="/courses">Toutes les courses</Link>
            </li>
            <li>
              <Link href="/organisateurs">{copy.organizer}</Link>
            </li>
          </ul>
        </nav>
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
