import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';

import { RunnerHeader } from '@/components/page-headers';
import { RaceProfile } from '@/components/race-profile';
import { SiteFooter } from '@/components/site-footer';
import * as home from '@/content/homepage';
import {
  type Block,
  type FactStatus,
  RACE_PAGE_CTA_MODE,
  RACE_PAGES,
  type RacePage,
  findRacePage,
  racePagesOfEvent,
  racePageCopy as copy,
} from '@/content/race-pages';
import { publicEnv } from '@/lib/env';
import {
  aidStationsOf,
  availableForPage,
  ctaHref,
  cutoffPointsOf,
  formatClock,
  formatDay,
  formatDuration,
  formatKm,
  formatMeters,
  isIndexable,
  metaDescription,
  pointsOf,
  racePath,
  usesPreviousEdition,
} from '@/lib/race-page';

import '../../../race-page.css';

/**
 * Page de course du site public — gabarit provisoire (05_ROUTES_FLOWS §12.11).
 *
 * Données statiques (`content/race-pages.ts`), aucune lecture de la base
 * (01_ARCHITECTURE §4.1). Les blocs suivent le brief SEO du 2026-12-22, §3.2,
 * dans l'ordre ; tout le contenu est dans le HTML, sans JavaScript, y compris
 * les réponses de la FAQ (§5). Une page incomplète, ou fictive, est `noindex`
 * et absente du sitemap (§3.6).
 */

type Params = { readonly event: string; readonly race: string };

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return RACE_PAGES.map((page) => ({ event: page.event.slug, race: page.race.slug }));
}

async function pageOf(params: Promise<Params>): Promise<RacePage> {
  const { event, race } = await params;
  const page = findRacePage(event, race);
  if (page === undefined) notFound();
  return page;
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<Params>;
}): Promise<Metadata> {
  const page = await pageOf(params);
  const title = `${page.race.name} ${String(page.year)} : barrières horaires et ravitos – PLUKA`;
  const description = metaDescription(page);

  return {
    title: { absolute: title },
    description,
    alternates: { canonical: racePath(page) },
    robots: isIndexable(page) ? undefined : { index: false, follow: true },
    openGraph: { title, description, url: racePath(page), type: 'website' },
  };
}

const STATUS_LABEL: Readonly<Record<FactStatus, string>> = {
  official: 'Officielle',
  validated: 'Validée PLUKA',
};

function Status({ status, edition }: { readonly status: FactStatus; readonly edition: number }) {
  return (
    <p className="rp-status">
      <span
        className={status === 'official' ? 'lp-pill lp-pill-official' : 'lp-pill lp-pill-validated'}
      >
        {STATUS_LABEL[status]}
      </span>
      <span className="rp-edition">Édition {String(edition)}</span>
    </p>
  );
}

/**
 * Un bloc de la page et ses absences (brief §3.3). `hideWhenMissing` masque le
 * bloc entier quand il n'y a rien à dire (avis, départ et dossard).
 */
function Section<T>({
  id,
  title,
  page,
  block,
  none,
  hideWhenMissing = false,
  children,
}: {
  readonly id: string;
  readonly title: string;
  readonly page: RacePage;
  readonly block: Block<T>;
  readonly none?: string;
  readonly hideWhenMissing?: boolean;
  readonly children: (content: T) => ReactNode;
}) {
  if (hideWhenMissing && block.state !== 'published') return null;

  return (
    <section className="rp-section" aria-labelledby={id}>
      <h2 id={id} className="rp-h2">
        {title}
      </h2>
      {block.state === 'published' ? (
        <>
          <Status status={block.status} edition={block.edition} />
          {children(block.content)}
        </>
      ) : (
        <p className="rp-missing">
          {block.state === 'unverified'
            ? copy.unverified
            : block.state === 'not_published'
              ? copy.notPublished(page.year)
              : (none ?? copy.notPublished(page.year))}
        </p>
      )}
    </section>
  );
}

function CtaLink({
  page,
  position,
  className,
}: {
  readonly page: RacePage;
  readonly position: string;
  readonly className: string;
}) {
  return (
    <a
      href={ctaHref(page, publicEnv().NEXT_PUBLIC_APP_URL)}
      className={className}
      data-umami-event="cta-course"
      data-umami-event-course={`${page.event.slug}/${page.race.slug}`}
      data-umami-event-position={position}
    >
      {RACE_PAGE_CTA_MODE === 'app' ? copy.ctaApp : copy.ctaWaitlist}
    </a>
  );
}

function breadcrumbJsonLd(page: RacePage): string {
  const site = publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  const items = [
    { name: 'Accueil', path: '/' },
    { name: 'Courses', path: '/courses' },
    { name: page.event.name, path: `/courses/${page.event.slug}` },
    { name: `${page.race.name} ${String(page.year)}`, path: racePath(page) },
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

export default async function RacePageRoute({ params }: { readonly params: Promise<Params> }) {
  const page = await pageOf(params);
  const [wave] = page.waves;
  const singleWave = page.waves.length === 1 ? wave : undefined;
  const points = pointsOf(page);
  const siblings = racePagesOfEvent(page.event.slug).filter(
    (other) => other.race.slug !== page.race.slug,
  );
  const cutoffs = cutoffPointsOf(page);
  const aids = aidStationsOf(page);
  const assistancePoints = points.filter((point) => point.assistance === true);
  const places =
    page.startPlace !== undefined && page.startPlace === page.finishPlace
      ? [{ label: 'Départ et arrivée', value: page.startPlace }]
      : [
          ...(page.startPlace === undefined ? [] : [{ label: 'Départ', value: page.startPlace }]),
          ...(page.finishPlace === undefined
            ? []
            : [{ label: 'Arrivée', value: page.finishPlace }]),
        ];

  const facts = [
    { label: 'Date', value: formatDay(page.date) },
    ...places,
    ...(page.distanceKm === undefined
      ? []
      : [{ label: 'Distance', value: formatKm(page.distanceKm) }]),
    ...(page.gainM === undefined
      ? []
      : [{ label: 'Dénivelé positif', value: `${formatMeters(page.gainM)} D+` }]),
    ...(singleWave === undefined
      ? []
      : [{ label: 'Départ', value: formatClock(singleWave.startAt, page.timeZone) }]),
    ...(page.timeLimitMinutes === undefined
      ? []
      : [{ label: 'Temps limite', value: formatDuration(page.timeLimitMinutes) }]),
  ];

  return (
    <div className="lp-shell">
      <RunnerHeader />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: breadcrumbJsonLd(page) }}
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
            <li>
              <Link href={`/courses/${page.event.slug}`}>{page.event.name}</Link>
            </li>
            <li aria-current="page">{page.race.name}</li>
          </ol>
        </nav>

        {page.fictional ? (
          <p className="rp-fictional" role="note">
            {copy.fictional}
          </p>
        ) : null}
        {usesPreviousEdition(page) ? (
          <p className="rp-warning">{copy.previousEdition(page.year)}</p>
        ) : null}

        {/* 1. En-tête */}
        <header className="rp-header">
          <p className="pk-label lp-label-forest">{page.event.name}</p>
          <h1 className="rp-h1">
            {page.race.name} {String(page.year)}
            {'\u00a0'}: barrières, ravitos et parcours
          </h1>
          <dl className="rp-facts">
            {facts.map((fact) => (
              <div key={fact.label} className="rp-fact">
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
          {page.checkedOn === undefined ? null : (
            <p className="rp-checked">Vérifié le {formatDay(page.checkedOn)}</p>
          )}
          <div className="lp-actions">
            <CtaLink page={page} position="entete" className="pk-btn pk-button-primary" />
          </div>
        </header>

        {/* 2. Avis officiel */}
        {page.notices.length === 0 ? null : (
          <section className="rp-notices" aria-label="Avis officiels">
            {page.notices.map((notice) => (
              <div key={notice.title} className="lp-official rp-notice">
                <div>
                  <p className="rp-notice-head">
                    <span className="lp-pill lp-pill-official">Officielle</span>
                    <span className="rp-edition">Publié le {formatDay(notice.publishedOn)}</span>
                  </p>
                  <p className="rp-notice-title">{notice.title}</p>
                  <p>{notice.body}</p>
                </div>
              </div>
            ))}
          </section>
        )}

        {/* 3. Le parcours */}
        <Section id="parcours" title="Le parcours" page={page} block={page.course} hideWhenMissing>
          {(course) => (
            <>
              <figure className="rp-figure">
                <RaceProfile
                  points={course.points}
                  label={`Profil altimétrique du ${page.race.name}, de ${formatMeters(
                    Math.min(...course.points.map((point) => point.altitudeM)),
                  )} à ${formatMeters(Math.max(...course.points.map((point) => point.altitudeM)))}`}
                />
              </figure>
              <p className="rp-p">{course.summary}</p>
            </>
          )}
        </Section>

        {/* 4. Barrières horaires */}
        <Section
          id="barrieres"
          title="Barrières horaires"
          page={page}
          block={page.cutoffs}
          none={copy.none.cutoffs}
        >
          {() => (
            <table className="rp-table">
              <caption className="rp-caption">
                Heure limite de passage à chaque barrière
                {singleWave === undefined
                  ? ''
                  : `, et temps disponible depuis le départ de ${formatClock(singleWave.startAt, page.timeZone)}`}
                .
              </caption>
              <thead>
                <tr>
                  <th scope="col">Point</th>
                  <th scope="col">Km</th>
                  <th scope="col">D+ cumulé</th>
                  <th scope="col">Barrière</th>
                  {singleWave === undefined ? null : <th scope="col">Temps disponible</th>}
                </tr>
              </thead>
              <tbody>
                {cutoffs.map((point) => {
                  const available = availableForPage(page, point);
                  return (
                    <tr key={point.name}>
                      <th scope="row">{point.name}</th>
                      <td data-label="Km">{formatKm(point.km)}</td>
                      <td data-label="D+ cumulé">{formatMeters(point.gainM)}</td>
                      <td data-label="Barrière">
                        {point.cutoffAt === undefined
                          ? ''
                          : formatClock(point.cutoffAt, page.timeZone)}
                      </td>
                      {singleWave === undefined ? null : (
                        <td data-label="Temps disponible">
                          {available === null ? '—' : formatDuration(available)}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Section>

        {/* 5. Ravitaillements */}
        <Section
          id="ravitaillements"
          title="Ravitaillements"
          page={page}
          block={page.aidStations}
          none={copy.none.aidStations}
        >
          {() => (
            <table className="rp-table">
              <caption className="rp-caption">Ravitaillements, dans l’ordre du parcours.</caption>
              <thead>
                <tr>
                  <th scope="col">Point</th>
                  <th scope="col">Km</th>
                  <th scope="col">Depuis le précédent</th>
                  <th scope="col">Type</th>
                  <th scope="col">Contenu</th>
                </tr>
              </thead>
              <tbody>
                {aids.map(({ point, fromPreviousKm }) => (
                  <tr key={point.name}>
                    <th scope="row">{point.name}</th>
                    <td data-label="Km">{formatKm(point.km)}</td>
                    <td data-label="Depuis le précédent">{formatKm(fromPreviousKm)}</td>
                    <td data-label="Type">{point.aid?.kind === 'full' ? 'Complet' : 'Liquide'}</td>
                    <td data-label="Contenu">{point.aid?.content ?? 'Non précisé'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Section>

        {/* 6. Appel à l'action */}
        <aside className="rp-cta" aria-label="Préparer cette course avec PLUKA">
          <p className="rp-cta-text">{copy.ctaBand}</p>
          <CtaLink page={page} position="bande" className="pk-btn pk-button-primary" />
        </aside>

        {/* 7. Matériel obligatoire */}
        <Section
          id="materiel"
          title="Matériel obligatoire"
          page={page}
          block={page.equipment}
          none={copy.none.equipment}
        >
          {(equipment) => (
            <div className="rp-columns">
              <div>
                <h3 className="rp-h3">Obligatoire</h3>
                <ul className="rp-list">
                  {equipment.mandatory.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
              {equipment.conditional.length === 0 ? null : (
                <div>
                  <h3 className="rp-h3">Selon les conditions</h3>
                  <ul className="rp-list">
                    {equipment.conditional.map((entry) => (
                      <li key={entry.item}>
                        {entry.item}, {entry.when}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {equipment.recommended.length === 0 ? null : (
                <div>
                  <h3 className="rp-h3">Recommandé</h3>
                  <ul className="rp-list">
                    {equipment.recommended.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </Section>

        {/* 8. Assistance */}
        <Section
          id="assistance"
          title="Assistance"
          page={page}
          block={page.assistance}
          none={copy.none.assistance}
        >
          {(assistance) => (
            <>
              {assistancePoints.length === 0 ? null : (
                <p className="rp-p">
                  <strong>
                    Point{assistancePoints.length > 1 ? 's' : ''} autorisé
                    {assistancePoints.length > 1 ? 's' : ''}
                    {'\u00a0'}:
                  </strong>{' '}
                  {assistancePoints
                    .map((point) => `${point.name} (${formatKm(point.km)})`)
                    .join(', ')}
                </p>
              )}
              <ul className="rp-list">
                {assistance.rules.map((rule) => (
                  <li key={rule}>{rule}</li>
                ))}
              </ul>
              {assistance.access === undefined ? null : (
                <p className="rp-p">
                  <strong>Accès{'\u00a0'}:</strong> {assistance.access}
                </p>
              )}
            </>
          )}
        </Section>

        {/* 9. Départ et dossard */}
        <Section
          id="depart"
          title="Départ et dossard"
          page={page}
          block={page.logistics}
          hideWhenMissing
        >
          {(logistics) => (
            <dl className="rp-kv">
              {page.waves.map((entry) => (
                <div key={entry.label}>
                  <dt>{entry.label}</dt>
                  <dd>{formatClock(entry.startAt, page.timeZone)}</dd>
                </div>
              ))}
              {logistics.bibPickup === undefined ? null : (
                <div>
                  <dt>Retrait des dossards</dt>
                  <dd>{logistics.bibPickup}</dd>
                </div>
              )}
              {logistics.transport === undefined ? null : (
                <div>
                  <dt>Transports</dt>
                  <dd>{logistics.transport}</dd>
                </div>
              )}
            </dl>
          )}
        </Section>

        {/* 10. Questions fréquentes — réponses dans le HTML, repliées sans JavaScript */}
        {page.faq.length === 0 ? null : (
          <section className="rp-section" aria-labelledby="questions">
            <h2 id="questions" className="rp-h2">
              Questions fréquentes
            </h2>
            <div className="rp-faq">
              {page.faq.map((entry) => (
                <details key={entry.q} className="rp-faq-item">
                  <summary className="rp-faq-q">{entry.q}</summary>
                  <p className="rp-faq-a">{entry.a}</p>
                </details>
              ))}
            </div>
          </section>
        )}

        {/* 11. Sources */}
        <section className="rp-section" aria-labelledby="sources">
          <h2 id="sources" className="rp-h2">
            Sources
          </h2>
          <ul className="rp-sources">
            {page.sources.map((source) => (
              <li key={source.title}>
                {source.url === undefined ? (
                  source.title
                ) : (
                  <a href={source.url} rel="noopener noreferrer" target="_blank">
                    {source.title}
                  </a>
                )}
                <span className="rp-edition"> · relevé le {formatDay(source.checkedOn)}</span>
              </li>
            ))}
          </ul>
          <p className="rp-disclaimer">{copy.disclaimer}</p>
          <p className="rp-p">
            <Link href="/contact">{copy.report}</Link>
          </p>
        </section>

        {/* 12. Liens */}
        <nav className="rp-links" aria-label="Autour de cette course">
          <ul>
            {siblings.map((sibling) => (
              <li key={sibling.race.slug}>
                <Link href={racePath(sibling)}>{sibling.race.name}</Link>
              </li>
            ))}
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
