import type { Metadata } from 'next';
import Link from 'next/link';

import { ContactForm } from '@/app/organisateurs/contact-form';
import { FaqList } from '@/components/faq-list';
import { Icon } from '@/components/icon';
import { OrganizerHeader } from '@/components/page-headers';
import { SectionHead } from '@/components/section-head';
import { SiteFooter } from '@/components/site-footer';
import * as c from '@/content/organisateurs';
import { publicEnv } from '@/lib/env';
import { umamiEvent } from '@/lib/umami';
import { CheckList } from '@/components/product-page';

/**
 * Page Organisateurs.
 *
 * Server Component statique (01_ARCHITECTURE §4.1). Le visuel du hero est un
 * Brief, pas un cockpit (06 §80). Ordre : le constat, le fonctionnement, les
 * quatre conclusions, l'espace organisateur et ses changements officiels, le
 * Brief, les Conditions, les participants, le site de l'événement, la
 * confidentialité, le périmètre, la FAQ, le contact.
 *
 * La section Confidentialité est un engagement public (03_PRIVACY_RLS §5) :
 * l'organisation ne voit jamais la préparation personnelle d'un participant.
 */

export const metadata: Metadata = {
  // Brief SEO du 2026-12-22, §2 : le mot « trail » est dans la balise title.
  title: { absolute: 'Organisateur de trail : préparez vos coureurs – PLUKA' },
  description:
    'Vous fournissez vos documents et votre liste d’inscrits. PLUKA vérifie la cohérence de la course, prépare chaque participant, prévient de chaque changement officiel et vous remonte un brief avant-course.',
  alternates: { canonical: '/organisateurs' },
  openGraph: {
    type: 'website',
    siteName: 'PLUKA',
    url: '/organisateurs',
    title: 'PLUKA pour les organisateurs de trail',
    description:
      'Vos informations officielles, vérifiées et transformées en préparation personnelle pour chaque participant.',
  },
};

function StructuredData({ site }: { readonly site: string }) {
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'Organization', '@id': `${site}/#org`, name: 'PLUKA', url: `${site}/` },
      {
        '@type': 'WebPage',
        url: `${site}/organisateurs`,
        name: 'PLUKA pour les organisateurs',
        inLanguage: 'fr-FR',
        isPartOf: { '@id': `${site}/#website` },
        about: { '@id': `${site}/#org` },
      },
    ],
  };

  return (
    <script
      type="application/ld+json"
      // eslint-disable-next-line react/no-danger -- JSON-LD statique, sans entrée utilisateur.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(graph) }}
    />
  );
}

const PILL_TONE = {
  official: 'lp-pill lp-pill-official',
  check: 'lp-pill lp-pill-check',
  community: 'lp-pill lp-pill-community',
} as const;

/** Le Brief du hero : la preuve produit côté organisation (06 §80). */
function HeroBrief() {
  const b = c.hero.brief;

  return (
    <figure className="lp-mock">
      <div className="lp-mock-head lp-mock-head-forest lp-topo-glacier">
        <p className="pk-label lp-label-lichen">{b.label}</p>
        <p className="lp-mock-place lp-on-dark">{b.event}</p>
        <p className="lp-mono-meta">{b.when}</p>
      </div>

      <div className="lp-mock-body">
        <p className="pk-label">{b.pointsLabel}</p>
        <ol className="lp-brief-points">
          {b.points.map((point, index) => (
            <li key={point}>
              <span className="lp-brief-num">{String(index + 1).padStart(2, '0')}</span>
              {point}
            </li>
          ))}
        </ol>

        <div className="lp-brief-alert">
          <Icon name="Warning" size={18} className="lp-ico-dawn" />
          <div>
            <p className="pk-label">{b.conditionsLabel}</p>
            <p className="lp-row-label">{b.conditionsTitle}</p>
            <p className="lp-row-meta">{b.conditionsText}</p>
          </div>
        </div>
      </div>

      <figcaption className="lp-mock-caption">{c.demoNote}</figcaption>
    </figure>
  );
}

/** Le petit visuel propre à chacun des quatre piliers. */
function PillarVisual({ kind }: { readonly kind: (typeof c.pillars.cards)[number]['kind'] }) {
  const p = c.pillars;

  if (kind === 'control') {
    return (
      <div className="lp-inset">
        <p className="pk-label">{p.control.label}</p>
        {p.control.rows.map((row) => (
          <p key={row.k} className="lp-kv">
            <span>{row.k}</span>
            <span className="lp-mono-value">{row.v}</span>
          </p>
        ))}
        <p className="lp-inset-flag">
          <Icon name="Warning" size={15} className="lp-ico-dawn" />
          {p.control.verdict}
        </p>
      </div>
    );
  }

  if (kind === 'analysis') {
    return (
      <div className="lp-inset">
        <p className="pk-label">{p.analysis.label}</p>
        {p.analysis.lines.map((line) => (
          <p key={line} className="lp-inset-line">
            {line}
          </p>
        ))}
      </div>
    );
  }

  if (kind === 'flow') {
    return (
      <div className="lp-inset">
        <p className="pk-label">{p.flow.label}</p>
        <div
          className="lp-bars"
          role="img"
          aria-label={`Passages attendus par tranche de 20 minutes, ${p.flow.peak}`}
        >
          {p.flow.bars.map((bar) => (
            <span key={bar.t} className="lp-bar-col">
              <span
                className={bar.peak ? 'lp-bar-fill lp-bar-peak' : 'lp-bar-fill'}
                style={{ height: `${String(bar.v)}%` }}
              />
              <span className="lp-bar-time">{bar.t}</span>
            </span>
          ))}
        </div>
        <p className="lp-inset-note">{p.flow.peak}</p>
      </div>
    );
  }

  return (
    <div className="lp-inset">
      <p className="pk-label">{p.listen.askedBy}</p>
      <p className="lp-inset-quote">{p.listen.question}</p>
      <p className="lp-inset-flag">
        <Icon name="Warning" size={15} className="lp-ico-dawn" />
        {p.listen.missing}
      </p>
    </div>
  );
}

export default function OrganisateursPage() {
  const env = publicEnv();
  const site = env.NEXT_PUBLIC_SITE_URL;

  return (
    <div className="lp-shell">
      <StructuredData site={site} />
      <OrganizerHeader />

      <main id="top">
        {/* ═══ Hero ═══ */}
        <section className="lp-hero" aria-labelledby="hero-title">
          <div className="lp-wrap lp-hero-grid">
            <div className="lp-hero-copy lp-enter">
              <p className="pk-label lp-label-forest">{c.hero.eyebrow}</p>
              <h1 id="hero-title" className="lp-display lp-display-org">
                {c.hero.title}
              </h1>
              <p className="lp-lede lp-lede-lg">{c.hero.lede}</p>
              <div className="lp-actions">
                <a
                  className="pk-btn pk-button-primary"
                  href="#contact"
                  {...umamiEvent('contact-organisateur', { position: 'hero' })}
                >
                  {c.hero.primary}
                  <Icon name="ArrowRight" size={20} />
                </a>
                <a className="pk-btn pk-button-secondary" href="#fonctionnement">
                  {c.hero.secondary}
                </a>
              </div>
              <p className="lp-beta">
                <span className="lp-beta-dot" aria-hidden="true" />
                {c.hero.note}
              </p>
            </div>

            <div className="lp-enter lp-enter-late">
              <HeroBrief />
            </div>
          </div>
        </section>

        {/* ═══ Constat ═══ */}
        <section className="lp-band" aria-labelledby="constat-title">
          <div className="lp-wrap lp-problem">
            <h2 id="constat-title" className="lp-h3 lp-problem-title">
              {c.observation.title}
            </h2>
            <ul className="lp-scatter">
              {c.observation.pains.map((pain) => (
                <li key={pain.label} className="lp-scatter-item">
                  <Icon name={pain.icon} size={18} className="lp-ico-muted" />
                  {pain.label}
                </li>
              ))}
            </ul>
            <p className="lp-p lp-problem-text">{c.observation.text}</p>
          </div>
        </section>

        {/* ═══ Fonctionnement ═══ */}
        <section id="fonctionnement" className="lp-section" aria-labelledby="fonctionnement-title">
          <div className="lp-wrap">
            <SectionHead
              id="fonctionnement-title"
              eyebrow={c.steps.eyebrow}
              title={c.steps.title}
            />
            <ol className="lp-grid-3 lp-steps">
              {c.steps.items.map((step) => (
                <li key={step.num} className="lp-card lp-step">
                  <span className="lp-step-num">{step.num}</span>
                  <h3 className="lp-h3">{step.title}</h3>
                  <p className="lp-p">{step.text}</p>
                </li>
              ))}
            </ol>
            <p className="lp-footnote">{c.steps.note}</p>
          </div>
        </section>

        {/* ═══ Pourquoi PLUKA ═══ */}
        <section
          id="pourquoi"
          className="lp-section lp-tone-ink lp-topo-dark"
          aria-labelledby="pourquoi-title"
        >
          <div className="lp-wrap">
            <SectionHead
              id="pourquoi-title"
              eyebrow={c.pillars.eyebrow}
              title={c.pillars.title}
              onDark
            />
            <div className="lp-grid-2">
              {c.pillars.cards.map((card) => (
                <article key={card.kind} className="lp-card lp-pillar">
                  <div>
                    <p className="pk-label lp-label-forest">{card.label}</p>
                    <h3 className="lp-h3">{card.title}</h3>
                    <p className="lp-p">{card.text}</p>
                  </div>
                  <PillarVisual kind={card.kind} />
                </article>
              ))}
            </div>
            <p className="lp-footnote lp-footnote-dark">{c.pillars.betaNote}</p>
          </div>
        </section>

        {/* ═══ Espace organisateur ═══ */}
        <section id="espace" className="lp-section lp-tone-surface" aria-labelledby="espace-title">
          <div className="lp-wrap lp-split">
            <div>
              <SectionHead
                id="espace-title"
                eyebrow={c.backOffice.eyebrow}
                title={c.backOffice.title}
                lede={c.backOffice.text}
              />
              <ul className="lp-checks">
                {c.backOffice.points.map((point) => (
                  <li key={point}>
                    <Icon name="Check" size={17} className="lp-ico-forest" />
                    {point}
                  </li>
                ))}
              </ul>
            </div>

            <figure className="lp-mock">
              <div className="lp-mock-tabs" aria-hidden="true">
                {c.backOffice.tabs.map((tab, index) => (
                  <span
                    key={tab}
                    className={index === 0 ? 'lp-mock-tab lp-mock-tab-on' : 'lp-mock-tab'}
                  >
                    {tab}
                  </span>
                ))}
              </div>
              <ul className="lp-mock-rows">
                {c.backOffice.rows.map((row) => (
                  <li key={row.label} className="lp-mock-row lp-mock-row-stack">
                    <span className="lp-row-main">
                      <span className="lp-row-label">{row.label}</span>
                      <span className="lp-row-meta">{row.src}</span>
                    </span>
                    <span className={PILL_TONE[row.tone]}>{row.status}</span>
                  </li>
                ))}
              </ul>
              <figcaption className="lp-mock-caption">{c.demoNote}</figcaption>
            </figure>
          </div>

          <div className="lp-wrap">
            <article className="lp-card lp-change-band">
              <div>
                <p className="pk-label lp-label-dawn">{c.changes.eyebrow}</p>
                <h3 className="lp-h3">{c.changes.title}</h3>
                <p className="lp-p">{c.changes.text}</p>
                <p className="lp-p lp-muted">{c.changes.note}</p>
              </div>
              <div className="lp-change">
                <p className="lp-row-label">{c.changes.item}</p>
                <p className="lp-change-values">
                  <s className="lp-change-before">{c.changes.before}</s>
                  <Icon name="ArrowRight" size={16} className="lp-ico-muted" />
                  <strong className="lp-change-after">{c.changes.after}</strong>
                </p>
                <p className="lp-inset-note">
                  <Icon name="BellRinging" size={14} className="lp-ico-forest" />
                  {c.changes.impact}
                </p>
              </div>
            </article>
          </div>
        </section>

        {/* ═══ Brief ═══ */}
        <section id="brief" className="lp-section" aria-labelledby="brief-title">
          <div className="lp-wrap lp-split">
            <div>
              <SectionHead
                id="brief-title"
                eyebrow={c.brief.eyebrow}
                title={c.brief.title}
                lede={c.brief.lede}
              />
              <p className="lp-official">
                <Icon name="LockSimple" size={18} className="lp-ico-forest" />
                {c.brief.note}
              </p>
              <p className="pp-links-flush">
                <Link href={c.brief.example.href} className="pp-link">
                  {c.brief.example.label}
                  <Icon name="ArrowRight" size={18} />
                </Link>
              </p>
            </div>

            <figure className="lp-mock">
              <div className="lp-mock-bar">
                <span className="pk-label">Brief</span>
                <span className="lp-mock-bar-value">{c.brief.cardTitle}</span>
                <span className="lp-mock-bar-meta">{c.brief.cardUpdated}</span>
              </div>
              <dl className="lp-brief-sections">
                {c.brief.sections.map((section) => (
                  <div key={section.title} className="lp-brief-section">
                    <dt className="pk-label">{section.title}</dt>
                    <dd>
                      {section.lines.map((line) => (
                        <p key={line}>{line}</p>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
              <figcaption className="lp-mock-caption">{c.demoNote}</figcaption>
            </figure>
          </div>
        </section>

        {/* ═══ Conditions ═══ */}
        <section className="lp-section lp-tone-forest lp-topo-glacier" aria-labelledby="cond-title">
          <div className="lp-wrap lp-split lp-split-center">
            <div>
              <SectionHead
                id="cond-title"
                eyebrow={c.conditions.eyebrow}
                title={c.conditions.title}
                lede={c.conditions.lede}
                onDark
              />
              <p className="lp-p lp-on-dark-soft">{c.conditions.decision}</p>
            </div>

            <div className="lp-panel-dark lp-cond">
              <p className="pk-label lp-label-lichen">
                {c.conditions.point} · {c.conditions.risk}
              </p>
              <p className="lp-cond-window">{c.conditions.window}</p>
              <p className="lp-cond-figure">
                <span className="lp-cond-number">{c.conditions.figure}</span>
                <span>{c.conditions.figureText}</span>
              </p>
              <p className="lp-mock-caption lp-mock-caption-dark">{c.demoNote}</p>
            </div>
          </div>
        </section>

        {/* ═══ Participants ═══ */}
        <section
          id="participants"
          className="lp-section lp-tone-surface"
          aria-labelledby="participants-title"
        >
          <div className="lp-wrap lp-split">
            <div>
              <SectionHead
                id="participants-title"
                eyebrow={c.participant.eyebrow}
                title={c.participant.title}
                lede={c.participant.lede}
              />
              <ol className="lp-flow">
                {c.participant.flow.map((step, index) => (
                  <li key={step.title} className="lp-flow-step">
                    <span className="lp-flow-num">{index + 1}</span>
                    <span>
                      <span className="lp-row-label">{step.title}</span>
                      <span className="lp-row-meta">{step.text}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </div>

            <figure className="lp-mock">
              <div className="lp-mock-bar">
                <span className="pk-label">Côté participant</span>
                <span className="lp-mock-bar-value">{c.participant.cardTitle}</span>
                <span className="lp-mock-bar-meta">{c.participant.cardMeta}</span>
              </div>
              <ul className="lp-mock-rows">
                {c.participant.rows.map((row) => (
                  <li key={row.label} className="lp-mock-row">
                    <Icon name={row.icon} size={17} className="lp-ico-forest" />
                    <span className="lp-row-main">
                      <span className="lp-row-label">{row.label}</span>
                    </span>
                    <span className="lp-mono-value">{row.v}</span>
                  </li>
                ))}
              </ul>
              <div className="lp-mock-official">
                <span className="lp-pill lp-pill-official">
                  <Icon name="SealCheck" size={14} />
                  Officielle
                </span>
                <p className="lp-p">{c.participant.officialText}</p>
                <p className="lp-inset-note">{c.participant.officialSource}</p>
              </div>
              <figcaption className="lp-mock-caption">{c.demoNote}</figcaption>
            </figure>
          </div>
        </section>

        {/* ═══ Site de l'événement — conservé (S5) ═══ */}
        {!c.showEventSite ? null : (
          <section className="lp-section" aria-labelledby="site-title">
            <div className="lp-wrap lp-split lp-split-center">
              <SectionHead
                id="site-title"
                eyebrow={c.site.eyebrow}
                title={c.site.title}
                lede={c.site.text}
              />
              <figure className="lp-mock lp-site-mock" aria-hidden="true">
                <div className="lp-site-bar">
                  <span className="lp-site-dot" />
                  <span className="lp-site-dot" />
                  <span className="lp-site-dot" />
                  <span className="lp-site-url">grandtraildescretes.fr</span>
                </div>
                <div className="lp-site-hero lp-topo-dark">
                  <span className="lp-site-title">Grand Trail des Crêtes</span>
                  <span className="lp-mono-meta">Édition 2027 · 3 épreuves</span>
                </div>
                <ul className="lp-site-nav">
                  {c.site.pages.map((page, index) => (
                    <li
                      key={page}
                      className={index === 0 ? 'lp-site-page lp-site-page-on' : 'lp-site-page'}
                    >
                      {page}
                    </li>
                  ))}
                </ul>
              </figure>
            </div>
          </section>
        )}

        {/* ═══ Confidentialité ═══ */}
        <section className="lp-section lp-tone-ink lp-topo-dark" aria-labelledby="privacy-title">
          <div className="lp-wrap lp-split lp-split-center">
            <div>
              <SectionHead
                id="privacy-title"
                eyebrow={c.privacy.eyebrow}
                title={c.privacy.title}
                onDark
              />
              <p className="lp-p lp-on-dark-soft">{c.privacy.text}</p>
            </div>
            <div className="lp-panel-dark">
              <p className="pk-label lp-label-lichen">{c.privacy.neverLabel}</p>
              <ul className="lp-never">
                {c.privacy.never.map((item) => (
                  <li key={item}>
                    <Icon name="EyeSlash" size={17} className="lp-ico-lichen" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>

        {/* ═══ Périmètre ═══ */}
        <section className="lp-section" aria-labelledby="scope-title">
          <div className="lp-wrap">
            <h2 id="scope-title" className="lp-h2 lp-scope-title">
              {c.scope.title}
            </h2>
            <div className="lp-grid-2">
              <div className="lp-card">
                <p className="pk-label lp-label-forest">{c.scope.doLabel}</p>
                <ul className="lp-checks lp-checks-tight">
                  {c.scope.doList.map((item) => (
                    <li key={item.text}>
                      <Icon name="CheckCircle" size={17} className="lp-ico-forest" />
                      <span>
                        {item.text}
                        {item.edition ? (
                          <span className="lp-row-meta"> · {c.scope.editionNote}</span>
                        ) : null}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="lp-card lp-card-quiet">
                <p className="pk-label">{c.scope.dontLabel}</p>
                <ul className="lp-checks lp-checks-tight">
                  {c.scope.dontList.map((item) => (
                    <li key={item}>
                      <Icon name="MinusCircle" size={17} className="lp-ico-muted" />
                      {item}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>

        {/* ═══ Pass Édition ═══ */}
        <section
          id="pass-edition"
          className="lp-section lp-tone-surface"
          aria-labelledby="edition-title"
        >
          <div className="lp-wrap lp-split">
            <div className="pp-split-copy">
              <SectionHead
                id="edition-title"
                eyebrow={c.edition.eyebrow}
                title={c.edition.title}
                lede={c.edition.text}
              />
              <p className="pp-note">
                <Icon name="Note" size={20} />
                <span>{c.edition.without}</span>
              </p>
            </div>
            <div className="lp-card pp-card-accent pp-offer">
              <p className="lp-card-kicker">{c.edition.eyebrow}</p>
              <p className="pp-offer-price">{c.edition.price}</p>
              <CheckList points={c.edition.included} />
              <div className="lp-actions">
                <a
                  className="pk-btn pk-button-primary"
                  href="#contact"
                  {...umamiEvent('contact-organisateur', { position: 'pass-edition' })}
                >
                  {c.edition.cta}
                  <Icon name="ArrowRight" size={20} />
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* ═══ FAQ ═══ */}
        <section id="questions" className="lp-section" aria-labelledby="questions-title">
          <div className="lp-wrap lp-narrow">
            <h2 id="questions-title" className="lp-h2 lp-faq-title">
              Questions fréquentes
            </h2>
            <FaqList entries={c.faq} />
          </div>
        </section>

        {/* ═══ Contact ═══ */}
        <section
          id="contact"
          className="lp-section lp-tone-forest lp-topo-glacier"
          aria-labelledby="contact-title"
        >
          <div className="lp-wrap lp-split">
            <div>
              <SectionHead
                id="contact-title"
                eyebrow={c.contact.eyebrow}
                title={c.contact.title}
                lede={c.contact.lede}
                onDark
              />
              <ul className="lp-checks lp-checks-dark">
                {c.contact.points.map((point) => (
                  <li key={point}>
                    <Icon name="Check" size={17} className="lp-ico-lichen" />
                    {point}
                  </li>
                ))}
              </ul>
              <p className="lp-final-cross">
                {c.finalCta.title}{' '}
                <a className="pk-link-on-dark" href="/">
                  {c.finalCta.secondary}
                </a>
              </p>
            </div>
            <ContactForm />
          </div>
        </section>
      </main>

      <SiteFooter tagline={c.footerTagline} columns={c.footerColumns} domain="pluka.run" />
    </div>
  );
}
