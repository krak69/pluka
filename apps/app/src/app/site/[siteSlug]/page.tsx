import { TRUST_LEVEL_LABELS } from '@pluka/ui';
import Link from 'next/link';

import { durationLabel, kmLabel, metersLabel, sparkPaths } from '@/app/site/course-view';
import { editionDateRange, raceDayLabel, raceTimeLabel, safeHttpUrl } from '@/app/site/format';
import { SITE_PROGRAM_VISIBLE, siteProgram } from '@/app/site/program';
import { SiteActionLink } from '@/app/site/site-action';
import { momentOf } from '@/app/site/site-moment';
import { Icon } from '@/components/icon';
import { SiteContactForm } from '@/components/site-contact-form';
import { loadEventSite, siteAssetUrl } from '@/lib/event-site';
import { loadSiteRaceCards, type SiteRaceCard } from '@/lib/event-site-course';
import { loadPracticalGuide } from '@/lib/event-site-practical';

/**
 * L'accueil d'un site d'événement — EVENT_SITE §3.1 à §3.11 ; gabarit « Site
 * de course » du 2026-12-14.
 *
 * Une page longue, en rubriques bord à bord : couverture, échéances, épreuves,
 * programme, avis, infos pratiques, images, bénévoles, partenaires, contact.
 * Tout ce qui s'y lit vient de la charge publique ou des épreuves publiques ;
 * une rubrique sans contenu disparaît plutôt que d'afficher un vide habillé.
 */

type Params = { readonly siteSlug: string };

const NOTICE_LABELS: Readonly<Record<string, string>> = {
  information: 'Information',
  safety: 'Sécurité',
  equipment: 'Matériel',
  weather: 'Météo',
  route_change: 'Modification de parcours',
  start_change: 'Changement de départ',
  transport: 'Transport',
  cancellation: 'Annulation',
};

function noticeDate(instant: string): string {
  return `Publié le ${new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Paris',
  }).format(new Date(instant))}`;
}

function RaceCard({ card }: { readonly card: SiteRaceCard }) {
  const { race, profile, cutoffDatetime } = card;
  const spark = profile.samples.length > 1 ? sparkPaths(profile.samples) : null;
  const limit =
    cutoffDatetime === null
      ? null
      : (Date.parse(cutoffDatetime) - Date.parse(race.startDatetime)) / 1000;
  const facts = [
    { k: 'Distance', v: kmLabel(race.distanceKm) },
    { k: 'D+', v: race.elevationGainM === null ? null : metersLabel(race.elevationGainM) },
    { k: 'Temps limite', v: limit === null || limit <= 0 ? null : durationLabel(limit) },
    ...(race.bibCount === null
      ? []
      : [{ k: 'Dossards', v: race.bibCount.toLocaleString('fr-FR') }]),
    ...(race.priceLabel === null ? [] : [{ k: 'Tarif', v: race.priceLabel }]),
  ];
  const ownRegistration = safeHttpUrl(race.registrationUrl);

  return (
    <article className="es-rc">
      <div className="es-rc-id">
        <h3 className="es-rc-nm">{race.name}</h3>
        <p className="es-rc-wh">
          {raceDayLabel(race.startDatetime, race.timezone)} · départ{' '}
          {raceTimeLabel(race.startDatetime, race.timezone)}
        </p>
      </div>
      <div className="es-rc-pf">
        {spark === null ? (
          <span className="es-rc-np">Profil : à venir</span>
        ) : (
          <svg viewBox={`0 0 200 52`} preserveAspectRatio="none" aria-hidden="true">
            <path d={spark.fill} className="es-pf-area" />
            <path
              d={spark.line}
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
      </div>
      <dl className="es-facts">
        {facts.map((fact) => (
          <div key={fact.k} className="es-fact">
            <dt>{fact.k}</dt>
            <dd className={fact.v === null ? 'es-tbd' : undefined}>{fact.v ?? 'À venir'}</dd>
          </div>
        ))}
      </dl>
      <div className="es-rc-act">
        <Link
          href={`/epreuves/${race.slug}`}
          className="es-btn es-btn-sec"
          aria-label={`Voir le parcours : ${race.name}`}
        >
          Voir le parcours
          <Icon name="ArrowRight" size={18} />
        </Link>
        {ownRegistration === null ? null : (
          <a href={ownRegistration} className="es-lnk" rel="noopener" target="_blank">
            S’inscrire à cette épreuve
            <span className="es-visually-hidden"> (plateforme d’inscription, nouvel onglet)</span>
            <Icon name="ArrowUpRight" size={17} />
          </a>
        )}
      </div>
    </article>
  );
}

export default async function SiteHome({ params }: { readonly params: Promise<Params> }) {
  const { siteSlug } = await params;
  const site = await loadEventSite(siteSlug);
  const guide = await loadPracticalGuide(siteSlug);
  const cards = await loadSiteRaceCards(site);
  const timing = momentOf(site, guide.length > 0);
  const moment = timing?.moment ?? null;
  const steps = timing?.steps ?? [];
  const cover = siteAssetUrl(site.appearance.coverPath);
  const place = site.venue ?? site.event.city;
  const raceCount = site.races.length;
  const program = SITE_PROGRAM_VISIBLE ? siteProgram(site.program, site.races) : [];
  const teaser = site.gallery.slice(0, 5);
  const volunteersLink = safeHttpUrl(site.links.volunteers);
  const volunteers = site.volunteers;
  const volunteersPhoto = siteAssetUrl(volunteers?.photoPath ?? null);
  const days = new Set(
    site.races.map((race) =>
      new Intl.DateTimeFormat('en-CA', { timeZone: race.timezone }).format(
        new Date(race.startDatetime),
      ),
    ),
  ).size;

  return (
    <>
      <section className={`es-cv${cover === null ? '' : ' has-photo'}`}>
        <div className="es-cv-text es-on-dark">
          {site.edition === null ? null : (
            <div className="es-cv-kick">
              <span className="es-cv-ed">Édition {String(site.edition.year)}</span>
            </div>
          )}
          <h1 className="es-cv-title">{site.event.name}</h1>
          {site.event.description === null ? null : (
            <p className="es-cv-lede">{site.event.description}</p>
          )}
          {site.edition === null ? null : (
            <ul className="es-cv-meta">
              <li>
                <Icon name="CalendarDots" size={18} />
                {editionDateRange(site.edition.startDate, site.edition.endDate)}
              </li>
              {place === null ? null : (
                <li>
                  <Icon name="MapPin" size={18} />
                  {place}
                </li>
              )}
            </ul>
          )}
          {moment?.state == null ? null : (
            <div className="es-cv-state">
              <Icon name={moment.state.icon} size={23} />
              <p>
                <strong className="es-cv-st-t">{moment.state.title}</strong>
                {moment.state.text === null ? null : (
                  <span className="es-cv-st-x">{moment.state.text}</span>
                )}
              </p>
            </div>
          )}
          {moment === null || (moment.cta === null && moment.secondary === null) ? null : (
            <div className="es-cv-act">
              {moment.cta === null ? null : (
                <SiteActionLink action={moment.cta} className="es-btn es-btn-pri es-m-cta" />
              )}
              {moment.secondary === null ? null : (
                <SiteActionLink action={moment.secondary} className="es-lnk" />
              )}
            </div>
          )}
        </div>
        {cover === null ? null : (
          <div className="es-cv-photo">
            {/* Une image déposée par l'organisation : pas d'optimisation Next. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={cover} alt="" />
          </div>
        )}
      </section>

      {steps.length === 0 ? null : (
        <section className="es-ec es-on-dark" aria-labelledby="echeances">
          <div className="es-wrap es-ec-in">
            <h2 id="echeances" className="es-lbl es-ec-h">
              Échéances
            </h2>
            <ol className="es-ec-line">
              {steps.map((step) => (
                <li key={step.key} className={`es-ec-st is-${step.status}`}>
                  <span className="es-ec-mk" aria-hidden="true" />
                  <span className="es-ec-tag">{step.tag}</span>
                  <span className="es-ec-nm">{step.name}</span>
                  <span className={`es-ec-dt${step.date === null ? ' es-tbd' : ''}`}>
                    {step.date ?? 'À venir'}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>
      )}

      {site.presentation === null && site.figures.length === 0 ? null : (
        <section id="presentation" className="es-sec">
          <div className="es-wrap es-pres">
            {site.presentation === null ? null : (
              <p className="es-pres-text">{site.presentation}</p>
            )}
            {site.figures.length === 0 ? null : (
              <dl className="es-figs">
                {site.figures.map((figure, index) => (
                  <div key={index}>
                    <dd>{figure.value}</dd>
                    <dt>{figure.label}</dt>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </section>
      )}

      <section id="epreuves" className="es-sec">
        <div className="es-wrap">
          <div className="es-sec-h">
            <h2 className="es-sec-t">{raceCount === 1 ? 'L’épreuve' : 'Les épreuves'}</h2>
            {raceCount < 2 ? null : (
              <span className="es-sec-m">
                {raceCount} épreuves · {days} {days > 1 ? 'jours' : 'jour'}
              </span>
            )}
          </div>
          {raceCount === 0 ? (
            <p className="es-empty">Les épreuves de cette édition ne sont pas encore publiées.</p>
          ) : (
            <div className="es-rc-list">
              {cards.map((card) => (
                <RaceCard key={card.race.id} card={card} />
              ))}
            </div>
          )}
        </div>
      </section>

      {program.length === 0 ? null : (
        <section id="programme" className="es-sec">
          <div className="es-wrap">
            <div className="es-sec-h">
              <h2 className="es-sec-t">Programme</h2>
            </div>
            <div className="es-pg">
              {program.map((day) => (
                <div key={day.key} className="es-pg-d">
                  <h3 className="es-pg-dt">{day.label}</h3>
                  <ol className="es-pg-l">
                    {day.entries.map((entry) => (
                      <li
                        key={entry.key}
                        className={`es-pg-it${entry.href === null ? '' : ' is-start'}`}
                      >
                        <span className="es-pg-tm">{entry.time}</span>
                        <span className="es-pg-dot" aria-hidden="true" />
                        <span>
                          <span className="es-pg-tt">
                            {entry.href === null ? (
                              entry.title
                            ) : (
                              <Link href={entry.href}>{entry.title}</Link>
                            )}
                          </span>
                          {entry.location === null ? null : (
                            <span className="es-pg-sb">{entry.location}</span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {site.notices.length === 0 ? null : (
        <section id="avis" className="es-sec es-sec-sand">
          <div className="es-wrap">
            <div className="es-sec-h">
              <h2 className="es-sec-t">Avis de l’organisation</h2>
            </div>
            <div>
              {site.notices.map((notice) => {
                const race = site.races.find((entry) => entry.id === notice.raceId);
                return (
                  <article key={notice.id} className="es-av">
                    <div className="es-av-mt">
                      <Icon name={notice.severity === 'info' ? 'Megaphone' : 'Warning'} size={20} />
                      <span className="es-av-ty">
                        {NOTICE_LABELS[notice.noticeType] ?? 'Communiqué'} ·{' '}
                        {TRUST_LEVEL_LABELS[notice.trustLevel]}
                      </span>
                      <span className="es-av-dt">{noticeDate(notice.publishedAt)}</span>
                    </div>
                    <div>
                      <h3 className="es-av-tt">{notice.title}</h3>
                      <p className="es-av-tx">{notice.body}</p>
                      {race === undefined || raceCount < 2 ? null : (
                        <Link href={`/epreuves/${race.slug}`} className="es-lnk">
                          {race.name}
                          <Icon name="ArrowRight" size={17} />
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {guide.length === 0 ? null : (
        <section id="infos" className="es-sec">
          <div className="es-wrap">
            <div className="es-sec-h">
              <h2 className="es-sec-t">Infos pratiques</h2>
              <Link href="/infos-pratiques" className="es-lnk">
                Toutes les infos pratiques
                <Icon name="ArrowRight" size={17} />
              </Link>
            </div>
            {guide.map((moment) => (
              <div key={moment.moment} className="es-toc-group">
                <span className="es-lbl">{moment.title}</span>
                <nav className="es-toc" aria-label={moment.title}>
                  {moment.rubrics.map((rubric) => (
                    <Link key={rubric.key} href={`/infos-pratiques#${rubric.key}`}>
                      {rubric.title}
                    </Link>
                  ))}
                </nav>
              </div>
            ))}
          </div>
        </section>
      )}

      {site.gallery.length === 0 && site.video === null ? null : (
        <section id="galerie" className="es-sec">
          <div className="es-wrap">
            <div className="es-sec-h">
              <h2 className="es-sec-t">En images</h2>
            </div>
            {teaser.length === 0 ? null : (
              <ul className="es-mosaic">
                {teaser.map((photo, index) => (
                  <li key={photo.path}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={siteAssetUrl(photo.path) ?? ''}
                      alt={photo.alt ?? `${site.event.name}, photo ${String(index + 1)}`}
                      loading="lazy"
                    />
                  </li>
                ))}
              </ul>
            )}
            <Link href="/galerie" className="es-lnk">
              {site.video === null ? 'Voir la galerie' : 'Voir la galerie et la vidéo'}
              <Icon name="ArrowRight" size={17} />
            </Link>
          </div>
        </section>
      )}

      {volunteers === null && volunteersLink === null ? null : (
        <section id="benevoles" className="es-sec">
          <div className="es-wrap es-bn">
            <div>
              <h2 className="es-sec-t">Bénévoles</h2>
              {volunteers === null ? null : <p className="es-bn-p">{volunteers.text}</p>}
              {volunteers === null ||
              (volunteers.contactName === null &&
                volunteers.email === null &&
                volunteers.phone === null) ? null : (
                <dl className="es-bn-ct">
                  {volunteers.contactName === null ? null : (
                    <div className="es-row">
                      <dt>Contact</dt>
                      <dd>{volunteers.contactName}</dd>
                    </div>
                  )}
                  {volunteers.email === null ? null : (
                    <div className="es-row">
                      <dt>E-mail</dt>
                      <dd>
                        <a href={`mailto:${volunteers.email}`}>{volunteers.email}</a>
                      </dd>
                    </div>
                  )}
                  {volunteers.phone === null ? null : (
                    <div className="es-row">
                      <dt>Téléphone</dt>
                      <dd className="es-data">
                        <a href={`tel:${volunteers.phone.replace(/[^\d+]/gu, '')}`}>
                          {volunteers.phone}
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>
              )}
              {volunteersLink === null ? (
                volunteers?.email == null ? null : (
                  <a href={`mailto:${volunteers.email}`} className="es-btn es-btn-sec">
                    <Icon name="EnvelopeSimple" size={18} />
                    Écrire à l’équipe bénévoles
                  </a>
                )
              ) : (
                <a
                  href={volunteersLink}
                  className="es-btn es-btn-sec"
                  rel="noopener"
                  target="_blank"
                >
                  Devenir bénévole
                  <span className="es-visually-hidden"> (nouvel onglet)</span>
                  <Icon name="ArrowUpRight" size={18} />
                </a>
              )}
            </div>
            {volunteersPhoto === null ? null : (
              <div className="es-bn-photo">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={volunteersPhoto} alt="" loading="lazy" />
              </div>
            )}
          </div>
        </section>
      )}

      {site.partners.length === 0 ? null : (
        <section id="partenaires" className="es-sec">
          <div className="es-wrap">
            <div className="es-sec-h">
              <h2 className="es-sec-t">Partenaires</h2>
            </div>
            <ul className="es-pt">
              {site.partners.map((partner, index) => {
                const logoUrl = safeHttpUrl(partner.logoUrl);
                const websiteUrl = safeHttpUrl(partner.websiteUrl);
                const body = (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {logoUrl === null ? null : <img src={logoUrl} alt="" loading="lazy" />}
                    <span className="es-pt-nm">{partner.name}</span>
                  </>
                );
                return (
                  <li key={index}>
                    {websiteUrl === null ? (
                      <div className="es-pt-i">{body}</div>
                    ) : (
                      <a
                        href={websiteUrl}
                        className="es-pt-i"
                        rel="noopener sponsored"
                        target="_blank"
                      >
                        {body}
                      </a>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      )}

      {site.hasContact ? (
        <section id="contact" className="es-sec es-contact-band es-on-dark">
          <div className="es-wrap es-contact">
            <div className="es-contact-intro">
              <h2 className="es-sec-t">Une question ?</h2>
              <p>
                Votre message part directement à l’équipe de {site.event.name}, qui vous répond à
                votre adresse.
              </p>
              <p className="es-contact-note">PLUKA transmet le message sans le conserver.</p>
            </div>
            <SiteContactForm
              eventName={site.event.name}
              races={site.races.map((race) => ({ slug: race.slug, name: race.name }))}
            />
          </div>
        </section>
      ) : null}
    </>
  );
}
