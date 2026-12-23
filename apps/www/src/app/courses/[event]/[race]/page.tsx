import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Fragment, type ReactNode } from 'react';

import { DetailsFaq } from '@/components/details-faq';
import { Icon } from '@/components/icon';
import { CheckList, PageHero, ProductShell, SectionHead } from '@/components/product-page';
import { RaceProfile } from '@/components/race-profile';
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
import { umamiEvent } from '@/lib/umami';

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

type Tone = 'plain' | 'surface';

const TONE_CLASS: Readonly<Record<Tone, string>> = {
  plain: 'lp-section',
  surface: 'lp-section lp-tone-surface',
};

/**
 * Un bloc de la page et ses absences (brief §3.3), en bande pleine largeur.
 * Les bandes alternent leurs fonds dans l'ordre où elles s'affichent :
 * `tone` est calculé par la page, une fois les blocs masqués retirés.
 */
function Section<T>({
  id,
  eyebrow,
  title,
  page,
  block,
  none,
  tone,
  children,
}: {
  readonly id: string;
  readonly eyebrow: string;
  readonly title: string;
  readonly page: RacePage;
  readonly block: Block<T>;
  readonly none?: string;
  readonly tone: Tone;
  readonly children: (content: T) => ReactNode;
}) {
  return (
    <section id={id} className={TONE_CLASS[tone]} aria-labelledby={`${id}-titre`}>
      <div className="lp-wrap">
        <SectionHead id={`${id}-titre`} eyebrow={eyebrow} title={title} />
        {block.state === 'published' ? (
          <>
            <Status status={block.status} edition={block.edition} />
            {children(block.content)}
          </>
        ) : (
          <p className="pp-note rp-missing-note">
            <Icon name="MinusCircle" size={20} />
            <span>
              {block.state === 'unverified'
                ? copy.unverified
                : block.state === 'not_published'
                  ? copy.notPublished(page.year)
                  : (none ?? copy.notPublished(page.year))}
            </span>
          </p>
        )}
      </div>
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
      {...umamiEvent('cta-course', { position, course: `${page.event.slug}/${page.race.slug}` })}
    >
      {RACE_PAGE_CTA_MODE === 'app' ? copy.ctaApp : copy.ctaWaitlist}
      <Icon name="ArrowRight" size={20} />
    </a>
  );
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
      : [{ label: 'Heure de départ', value: formatClock(singleWave.startAt, page.timeZone) }]),
    ...(page.timeLimitMinutes === undefined
      ? []
      : [{ label: 'Temps limite', value: formatDuration(page.timeLimitMinutes) }]),
  ];

  /*
   * Les blocs du brief §3.2, dans l'ordre. Ceux qui se masquent quand rien
   * n'est publié (parcours, départ et dossard, FAQ) sont retirés avant de
   * donner les fonds, pour que deux bandes voisines ne se confondent jamais.
   */
  type Entry = { readonly key: string; readonly render: (tone: Tone) => ReactNode };
  const before: Entry[] = [];
  const after: Entry[] = [];

  if (page.course.state === 'published') {
    before.push({
      key: 'parcours',
      render: (tone) => (
        <Section
          id="parcours"
          eyebrow="Le terrain"
          title="Le parcours"
          page={page}
          block={page.course}
          tone={tone}
        >
          {(course) => (
            <div className="lp-split">
              <figure className="pp-panel rp-figure-panel">
                <RaceProfile
                  points={course.points}
                  label={`Profil altimétrique du ${page.race.name}, de ${formatMeters(
                    Math.min(...course.points.map((point) => point.altitudeM)),
                  )} à ${formatMeters(Math.max(...course.points.map((point) => point.altitudeM)))}`}
                />
              </figure>
              <p className="lp-lede">{course.summary}</p>
            </div>
          )}
        </Section>
      ),
    });
  }

  before.push({
    key: 'barrieres',
    render: (tone) => (
      <Section
        id="barrieres"
        eyebrow="Heures limites"
        title="Barrières horaires"
        page={page}
        block={page.cutoffs}
        none={copy.none.cutoffs}
        tone={tone}
      >
        {() => (
          <div className="pp-panel">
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
          </div>
        )}
      </Section>
    ),
  });

  before.push({
    key: 'ravitaillements',
    render: (tone) => (
      <Section
        id="ravitaillements"
        eyebrow="Sur le parcours"
        title="Ravitaillements"
        page={page}
        block={page.aidStations}
        none={copy.none.aidStations}
        tone={tone}
      >
        {() => (
          <div className="pp-panel">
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
          </div>
        )}
      </Section>
    ),
  });

  after.push({
    key: 'materiel',
    render: (tone) => (
      <Section
        id="materiel"
        eyebrow="Dans ton sac"
        title="Matériel obligatoire"
        page={page}
        block={page.equipment}
        none={copy.none.equipment}
        tone={tone}
      >
        {(equipment) => (
          <div className="lp-grid-3 pp-equipment">
            <div className="lp-card">
              <h3 className="lp-h3">Obligatoire</h3>
              <CheckList points={equipment.mandatory} />
            </div>
            {equipment.conditional.length === 0 ? null : (
              <div className="lp-card">
                <h3 className="lp-h3">Selon les conditions</h3>
                <CheckList
                  points={equipment.conditional.map((entry) => `${entry.item}, ${entry.when}`)}
                />
              </div>
            )}
            {equipment.recommended.length === 0 ? null : (
              <div className="lp-card lp-card-quiet">
                <h3 className="lp-h3">Recommandé</h3>
                <CheckList points={equipment.recommended} />
              </div>
            )}
          </div>
        )}
      </Section>
    ),
  });

  after.push({
    key: 'assistance',
    render: (tone) => (
      <Section
        id="assistance"
        eyebrow="Ton équipe"
        title="Assistance"
        page={page}
        block={page.assistance}
        none={copy.none.assistance}
        tone={tone}
      >
        {(assistance) => (
          <div className="lp-split">
            <div className="pp-split-copy">
              {assistancePoints.length === 0 ? null : (
                <ul className="lp-grid-2 pp-features">
                  {assistancePoints.map((point) => (
                    <li key={point.name} className="lp-card pp-feature">
                      <span className="pp-feature-icon" aria-hidden="true">
                        <Icon name="UsersThree" size={22} />
                      </span>
                      <span className="pp-feature-text">
                        <strong>{point.name}</strong>
                        <br />
                        <span className="rp-edition">{formatKm(point.km)}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              {assistance.access === undefined ? null : (
                <p className="lp-p">
                  <strong>Accès{'\u00a0'}:</strong> {assistance.access}
                </p>
              )}
            </div>
            <div className="lp-card">
              <h3 className="lp-h3">Les règles</h3>
              <CheckList points={assistance.rules} />
            </div>
          </div>
        )}
      </Section>
    ),
  });

  if (page.logistics.state === 'published') {
    after.push({
      key: 'depart',
      render: (tone) => (
        <Section
          id="depart"
          eyebrow="Le jour J"
          title="Départ et dossard"
          page={page}
          block={page.logistics}
          tone={tone}
        >
          {(logistics) => (
            <dl className="lp-grid-3 pp-kv-cards">
              {page.waves.map((entry) => (
                <div key={entry.label} className="lp-card">
                  <dt>{entry.label}</dt>
                  <dd className="pp-tile-value">{formatClock(entry.startAt, page.timeZone)}</dd>
                </div>
              ))}
              {logistics.bibPickup === undefined ? null : (
                <div className="lp-card">
                  <dt>Retrait des dossards</dt>
                  <dd>{logistics.bibPickup}</dd>
                </div>
              )}
              {logistics.transport === undefined ? null : (
                <div className="lp-card">
                  <dt>Transports</dt>
                  <dd>{logistics.transport}</dd>
                </div>
              )}
            </dl>
          )}
        </Section>
      ),
    });
  }

  if (page.faq.length > 0) {
    after.push({
      key: 'questions',
      render: (tone) => (
        <section id="questions" className={TONE_CLASS[tone]} aria-labelledby="questions-titre">
          <div className="lp-wrap lp-narrow">
            <h2 id="questions-titre" className="lp-h2 lp-faq-title">
              Questions fréquentes
            </h2>
            <DetailsFaq entries={page.faq} />
          </div>
        </section>
      ),
    });
  }

  after.push({
    key: 'sources',
    render: (tone) => (
      <section id="sources" className={TONE_CLASS[tone]} aria-labelledby="sources-titre">
        <div className="lp-wrap lp-split">
          <SectionHead id="sources-titre" eyebrow="Vérification" title="Sources" />
          <div className="pp-split-copy">
            <ul className="pp-sources">
              {page.sources.map((source) => (
                <li key={source.title} className="lp-card pp-feature">
                  <span className="pp-feature-icon" aria-hidden="true">
                    <Icon name="SealCheck" size={22} />
                  </span>
                  <span className="pp-feature-text">
                    {source.url === undefined ? (
                      source.title
                    ) : (
                      <a
                        href={source.url}
                        rel="noopener noreferrer"
                        target="_blank"
                        className="pp-link"
                      >
                        {source.title}
                        <Icon name="ArrowUpRight" size={16} />
                      </a>
                    )}
                    <br />
                    <span className="rp-edition">Relevé le {formatDay(source.checkedOn)}</span>
                  </span>
                </li>
              ))}
            </ul>
            <p className="lp-p">{copy.disclaimer}</p>
            <p>
              <Link href="/contact" className="pp-link">
                {copy.report}
                <Icon name="ArrowRight" size={18} />
              </Link>
            </p>
          </div>
        </div>
      </section>
    ),
  });

  // Les bandes avant l'appel à l'action ; l'alternance reprend après la bande sombre.
  const toneOf = (index: number): Tone => (index % 2 === 0 ? 'plain' : 'surface');

  return (
    <ProductShell>
      <PageHero
        crumbs={[
          { name: 'Accueil', path: '/' },
          { name: 'Courses', path: '/courses' },
          { name: page.event.name, path: `/courses/${page.event.slug}` },
          { name: `${page.race.name} ${String(page.year)}`, path: racePath(page) },
        ]}
        eyebrow={page.event.name}
        title={`${page.race.name} ${String(page.year)}\u00a0: barrières, ravitos et parcours`}
        visual={
          <dl className="rp-hero-facts">
            {facts.map((fact) => (
              <div key={fact.label} className="rp-hero-fact">
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        }
      >
        {page.fictional ? (
          <p className="rp-fictional" role="note">
            {copy.fictional}
          </p>
        ) : null}
        {usesPreviousEdition(page) ? (
          <p className="rp-warning">{copy.previousEdition(page.year)}</p>
        ) : null}
        {page.checkedOn === undefined ? null : (
          <p className="pp-signature">PLUKA · Vérifié le {formatDay(page.checkedOn)}</p>
        )}
        <div className="lp-actions">
          <CtaLink page={page} position="entete" className="pk-btn pk-button-primary" />
        </div>
      </PageHero>

      {/* 2. Avis officiel */}
      {page.notices.length === 0 ? null : (
        <section className="lp-section rp-notices-band" aria-label="Avis officiels">
          <div className="lp-wrap">
            {page.notices.map((notice) => (
              <div key={notice.title} className="lp-official rp-notice">
                <Icon name="BellRinging" size={20} />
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
          </div>
        </section>
      )}

      {/* 3 à 5. Parcours, barrières, ravitaillements */}
      {before.map((entry, index) => (
        <Fragment key={entry.key}>
          {entry.render(toneOf(index + (page.notices.length === 0 ? 0 : 1)))}
        </Fragment>
      ))}

      {/* 6. Appel à l'action */}
      <section className="lp-section lp-tone-ink lp-topo-dark" aria-labelledby="preparer-titre">
        <div className="lp-wrap lp-final">
          <p className="pk-label lp-label-lichen">PLUKA</p>
          <h2 id="preparer-titre" className="lp-h2">
            {copy.ctaBand}
          </h2>
          <div className="lp-actions lp-actions-center">
            <CtaLink page={page} position="bande" className="pk-btn pk-button-primary" />
          </div>
        </div>
      </section>

      {/* 7 à 11. Matériel, assistance, départ, FAQ, sources */}
      {after.map((entry, index) => (
        <Fragment key={entry.key}>{entry.render(toneOf(index))}</Fragment>
      ))}

      {/* 12. Liens */}
      <nav
        className="lp-section lp-tone-forest lp-topo-glacier"
        aria-label="Autour de cette course"
      >
        <div className="lp-wrap">
          <ul className="pp-links pp-links-flush">
            {siblings.map((sibling) => (
              <li key={sibling.race.slug}>
                <Link href={racePath(sibling)} className="pp-link">
                  {sibling.race.name}
                  <Icon name="ArrowRight" size={18} />
                </Link>
              </li>
            ))}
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
                  position: 'page-course',
                  course: `${page.event.slug}/${page.race.slug}`,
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
