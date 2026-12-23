import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { Icon } from '@/components/icon';
import { Band, PageHero, ProductShell, SectionHead } from '@/components/product-page';
import {
  RACE_PAGES,
  type RacePage,
  racePageCopy as copy,
  racePagesOfEvent,
} from '@/content/race-pages';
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
import { umamiEvent } from '@/lib/umami';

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

export default async function EventPageRoute({ params }: { readonly params: Promise<Params> }) {
  const formats = await formatsOf(params);
  const [first] = formats;
  if (formats.length === 1) redirect(racePath(first));

  const year = yearOf(formats);
  const days = [...new Set(formats.map((page) => page.date))].sort();
  const places = [...new Set(formats.flatMap((page) => page.startPlace ?? []))];

  return (
    <ProductShell>
      <PageHero
        crumbs={[
          { name: 'Accueil', path: '/' },
          { name: 'Courses', path: '/courses' },
          { name: first.event.name, path: eventPath(first.event.slug) },
        ]}
        eyebrow="Événement"
        title={`${first.event.name} ${String(year)}\u00a0: tous les parcours`}
        lede={`${String(formats.length)} formats${
          days.length === 0 ? '' : `, ${days.map(formatDay).join(' et ')}`
        }${places.length === 0 ? '' : `, au départ de ${places.join(' et ')}`}.`}
      >
        {formats.some((page) => page.fictional) ? (
          <p className="rp-fictional" role="note">
            {copy.fictional}
          </p>
        ) : null}
      </PageHero>

      <Band id="formats">
        <SectionHead id="formats" eyebrow="Formats" title="Les formats" />
        <ul className="lp-grid-3 pp-race-cards">
          {formats.map((page) => {
            const [wave] = page.waves;
            const details = [
              page.waves.length === 1 && wave !== undefined
                ? `Départ ${formatClock(wave.startAt, page.timeZone)}`
                : '',
              page.timeLimitMinutes === undefined
                ? ''
                : `Temps limite ${formatDuration(page.timeLimitMinutes)}`,
            ].filter((value) => value !== '');

            return (
              <li key={page.race.slug} className="lp-card pp-guide pp-race-card">
                <p className="lp-card-kicker">
                  <Icon name="Mountains" size={18} className="lp-ico-forest" />
                  {formatDay(page.date)}
                </p>
                <h3 className="pp-guide-title">
                  <Link href={racePath(page)}>{page.race.name}</Link>
                </h3>
                {figuresOf(page) === '' ? null : (
                  <p className="pp-race-figures">{figuresOf(page)}</p>
                )}
                {details.length === 0 ? null : <p className="lp-p">{details.join(' · ')}</p>}
                <p className="pp-guide-meta">
                  <span>Barrières, ravitos, matériel</span>
                  <Icon name="ArrowRight" size={18} />
                </p>
              </li>
            );
          })}
        </ul>
        <p className="lp-p lp-mt">{copy.disclaimer}</p>
      </Band>

      <nav
        className="lp-section lp-tone-forest lp-topo-glacier"
        aria-label="Autour de cet événement"
      >
        <div className="lp-wrap">
          <ul className="pp-links pp-links-flush">
            <li>
              <Link href="/courses" className="pp-link">
                Toutes les courses
                <Icon name="ArrowRight" size={18} />
              </Link>
            </li>
            <li>
              <Link
                href="/organisateurs#contact"
                className="pp-link"
                {...umamiEvent('contact-organisateur', {
                  position: 'page-evenement',
                  course: first.event.slug,
                })}
              >
                {copy.organizer}
                <Icon name="ArrowRight" size={18} />
              </Link>
            </li>
          </ul>
        </div>
      </nav>
    </ProductShell>
  );
}
