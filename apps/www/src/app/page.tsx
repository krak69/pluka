import type { Metadata } from 'next';
import Link from 'next/link';

import { FaqList } from '@/components/faq-list';
import { Icon } from '@/components/icon';
import { RunnerHeader } from '@/components/page-headers';
import { PricingCards } from '@/components/pricing-cards';
import { Profile } from '@/components/profile';
import { SectionHead } from '@/components/section-head';
import { SiteFooter } from '@/components/site-footer';
import { guidePath, publishedGuides } from '@/content/guides';
import * as c from '@/content/homepage';
import { publicEnv } from '@/lib/env';

/**
 * Homepage coureur.
 *
 * Server Component statique : `apps/www` ne lit pas la base
 * (01_ARCHITECTURE §4.1). Ordre de lecture : promesse et preuve produit
 * (06 §78-79), le problème, les trois étapes, le Plan, ce qui en découle, les
 * Conditions, la confiance dans l'information, la saison, les tarifs, le
 * renvoi organisateurs, la FAQ.
 *
 * Un seul CTA Lichen par zone (AGENTS §43) ; l'Aube ne marque que la marge la
 * plus courte, la barrière et le changement officiel.
 */

// Recherche visée : « préparer sa course de trail » (brief SEO du 2026-12-22, §2).
const TITLE = 'Préparer sa course de trail : plan, nutrition, météo – PLUKA';

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description:
    'Prépare ta course de trail ou d’ultra-trail avec PLUKA : plan de course et temps de passage, marges aux barrières horaires, nutrition, matériel, assistance et conditions météo, à partir des informations officielles de ta course.',
  alternates: { canonical: '/' },
  openGraph: {
    url: '/',
    title: TITLE,
    description:
      'À partir du parcours et des informations officielles de ta course, PLUKA construit ton plan personnel : temps de passage, barrières, nutrition, matériel et assistance.',
  },
  twitter: {
    card: 'summary_large_image',
    title: TITLE,
    description:
      'Plan de course, temps de passage, barrières horaires, nutrition, matériel et assistance : tout au même endroit.',
  },
};

/** Données structurées. Les URL viennent de la configuration publique. */
function StructuredData({ site, app }: { readonly site: string; readonly app: string }) {
  const graph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebSite',
        '@id': `${site}/#website`,
        url: `${site}/`,
        name: 'PLUKA',
        inLanguage: 'fr-FR',
        publisher: { '@id': `${site}/#org` },
      },
      {
        '@type': 'Organization',
        '@id': `${site}/#org`,
        name: 'PLUKA',
        url: `${site}/`,
        description:
          'PLUKA transforme les informations officielles d’une course de trail en préparation personnelle : plan de course, nutrition, matériel et assistance.',
      },
      {
        '@type': 'SoftwareApplication',
        name: 'PLUKA',
        applicationCategory: 'SportsApplication',
        operatingSystem: 'Web',
        url: `${app}/`,
        publisher: { '@id': `${site}/#org` },
        description:
          'Préparation de trail et d’ultra-trail : plan de course, temps de passage, barrières horaires, nutrition, matériel, sacs et assistance.',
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

const TIMELINE_TONE = {
  plain: 'lp-tl-row',
  glacier: 'lp-tl-row lp-tl-row-glacier',
  warning: 'lp-tl-row lp-tl-row-warning',
} as const;

const STATUS_TONE = {
  official: 'lp-pill lp-pill-official',
  validated: 'lp-pill lp-pill-validated',
  community: 'lp-pill lp-pill-community',
} as const;

const FACT_TONE = {
  plain: 'lp-fact-value',
  lichen: 'lp-fact-value lp-fact-lichen',
  dawn: 'lp-fact-value lp-fact-dawn',
} as const;

/** Le Plan du hero : la preuve produit visible dès l'arrivée (06 §79). */
function HeroPlan() {
  const p = c.heroPlan;

  return (
    <figure className="lp-mock lp-mock-dark">
      <div className="lp-mock-head lp-topo-dark">
        <p className="pk-label lp-label-lichen">
          {p.label} · {p.race}
        </p>
        <p className="lp-mock-target">
          <span className="lp-mock-big">{p.target}</span>
          <span className="lp-mono-meta">{p.meta}</span>
        </p>
        <dl className="lp-facts">
          {p.facts.map((fact) => (
            <div key={fact.label}>
              <dt className="pk-label lp-label-on-dark">{fact.label}</dt>
              <dd className={FACT_TONE[fact.tone]}>{fact.value}</dd>
            </div>
          ))}
        </dl>
        <Profile
          label="Profil du parcours avec les heures de passage prévues"
          markers={[
            { x: 200, text: '11:42' },
            { x: 300, text: '14:35' },
            { x: 420, text: '15:54', alert: true },
          ]}
          places={[
            { x: 14, text: 'Saint-Aubin', anchor: 'start' },
            { x: 200, text: 'Les Granges', anchor: 'middle' },
            { x: 606, text: 'La Combe', anchor: 'end' },
          ]}
        />
      </div>

      <ul className="lp-mock-rows">
        {p.rows.map((row) => (
          <li key={row.label} className="lp-mock-row">
            {row.mark === 'dot' ? <span className="lp-mark-dot" aria-hidden="true" /> : null}
            {row.mark === 'lock' ? (
              <Icon name="LockSimple" size={16} className="lp-ico-forest" />
            ) : null}
            {row.mark === 'cutoff' ? (
              <Icon name="ClockCountdown" size={16} className="lp-ico-dawn" />
            ) : null}
            <span className="lp-row-main">
              <span className="lp-row-label">{row.label}</span>
              <span className={row.alert ? 'lp-row-meta lp-text-dawn' : 'lp-row-meta'}>
                {row.meta}
              </span>
            </span>
            <span className="lp-mono-value">{row.eta}</span>
          </li>
        ))}
      </ul>

      <figcaption className="lp-mock-caption">{c.demoNote}</figcaption>
    </figure>
  );
}

export default function HomePage() {
  const env = publicEnv();
  const app = env.NEXT_PUBLIC_APP_URL;
  const site = env.NEXT_PUBLIC_SITE_URL;

  return (
    <div className="lp-shell">
      <StructuredData site={site} app={app} />
      <RunnerHeader onHome />

      <main id="top">
        {/* ═══ Hero ═══ */}
        <section className="lp-hero" aria-labelledby="hero-title">
          <div className="lp-wrap lp-hero-grid">
            <div className="lp-hero-copy lp-enter">
              <p className="pk-label lp-label-forest">{c.hero.eyebrow}</p>
              <h1 id="hero-title" className="lp-display">
                {c.hero.titleTop}
                <br />
                <span className="lp-display-soft">{c.hero.titleBottom}</span>
              </h1>
              <p className="lp-lede lp-lede-lg">{c.hero.lede}</p>
              <div className="lp-actions">
                <a className="pk-btn pk-button-primary" href={c.betaSignupUrl('hero')}>
                  {c.hero.primary}
                  <Icon name="ArrowRight" size={20} />
                </a>
                <a className="pk-btn pk-button-secondary" href="#comment">
                  {c.hero.secondary}
                </a>
              </div>
              <p className="lp-beta">
                <span className="lp-beta-dot" aria-hidden="true" />
                {c.hero.note}
              </p>
            </div>

            <div className="lp-enter lp-enter-late">
              <HeroPlan />
            </div>
          </div>
        </section>

        {/* ═══ Problème ═══ */}
        <section className="lp-band" aria-labelledby="probleme-title">
          <div className="lp-wrap lp-problem">
            <h2 id="probleme-title" className="lp-h3 lp-problem-title">
              {c.problem.title}
            </h2>
            <ul className="lp-scatter">
              {c.problem.scatter.map((item) => (
                <li key={item.label} className="lp-scatter-item">
                  <Icon name={item.icon} size={18} className="lp-ico-muted" />
                  {item.label}
                </li>
              ))}
            </ul>
            <p className="lp-problem-answer">
              <Icon name="ArrowRight" size={18} className="lp-ico-forest" />
              {c.problem.answer}
            </p>
          </div>
        </section>

        {/* ═══ Comment ça marche ═══ */}
        <section id="comment" className="lp-section" aria-labelledby="comment-title">
          <div className="lp-wrap">
            <SectionHead id="comment-title" eyebrow={c.steps.eyebrow} title={c.steps.title} />
            <ol className="lp-grid-3 lp-steps">
              {c.steps.items.map((step) => (
                <li key={step.num} className="lp-card lp-step">
                  <span className="lp-step-num">{step.num}</span>
                  <h3 className="lp-h3">{step.title}</h3>
                  <p className="lp-p">{step.text}</p>
                </li>
              ))}
            </ol>
            <div className="lp-actions">
              <a className="pk-btn pk-button-secondary" href={c.betaSignupUrl('etapes')}>
                {c.steps.cta}
                <Icon name="ArrowRight" size={19} />
              </a>
            </div>
          </div>
        </section>

        {/* ═══ Informations officielles ═══ */}
        <section
          id="sources"
          className="lp-section lp-tone-surface"
          aria-labelledby="sources-title"
        >
          <div className="lp-wrap">
            <SectionHead
              id="sources-title"
              eyebrow={c.trust.eyebrow}
              title={c.trust.title}
              lede={c.trust.lede}
            />

            <div className="lp-grid-3">
              {c.trust.statuses.map((status) => (
                <div key={status.label} className="lp-card lp-card-quiet">
                  <span className={STATUS_TONE[status.tone]}>
                    <Icon name={status.icon} size={14} />
                    {status.label}
                  </span>
                  <p className="lp-p">{status.text}</p>
                </div>
              ))}
            </div>

            <div className="lp-grid-2 lp-mt">
              <article className="lp-card">
                <p className="pk-label lp-label-dawn">{c.trust.change.eyebrow}</p>
                <h3 className="lp-h3">{c.trust.change.title}</h3>
                <p className="lp-p">{c.trust.change.text}</p>
                <div className="lp-change">
                  <p className="lp-row-label">{c.trust.change.item}</p>
                  <p className="lp-change-values">
                    <s className="lp-change-before">{c.trust.change.before}</s>
                    <Icon name="ArrowRight" size={16} className="lp-ico-muted" />
                    <strong className="lp-change-after">{c.trust.change.after}</strong>
                  </p>
                  <p className="lp-inset-note">{c.trust.change.source}</p>
                </div>
              </article>

              <article className="lp-card">
                <p className="pk-label lp-label-forest">{c.trust.ask.eyebrow}</p>
                <h3 className="lp-h3">{c.trust.ask.title}</h3>
                <p className="lp-p">{c.trust.ask.text}</p>
                <p className="lp-ask-q">{c.trust.ask.question}</p>
                <div className="lp-ask-a">
                  <p>{c.trust.ask.answer}</p>
                  <p className="lp-inset-note">
                    <Icon name="SealCheck" size={14} className="lp-ico-forest" />
                    {c.trust.ask.answerSource}
                  </p>
                </div>
              </article>
            </div>
          </div>
        </section>

        {/* ═══ Le Plan ═══ */}
        <section id="produit" className="lp-section" aria-labelledby="produit-title">
          <div className="lp-wrap lp-split">
            <div>
              <SectionHead
                id="produit-title"
                eyebrow={c.plan.eyebrow}
                title={c.plan.title}
                lede={c.plan.lede}
              />
              <ul className="lp-checks">
                {c.plan.points.map((point) => (
                  <li key={point}>
                    <Icon name="Check" size={17} className="lp-ico-forest" />
                    {point}
                  </li>
                ))}
              </ul>
              <div className="lp-actions">
                <a className="pk-btn pk-button-primary" href={c.betaSignupUrl('plan')}>
                  {c.plan.cta}
                  <Icon name="ArrowRight" size={20} />
                </a>
                <Link className="pk-btn pk-button-secondary" href="/plan-de-course">
                  {c.plan.more}
                </Link>
              </div>
            </div>

            <figure className="lp-mock">
              <div className="lp-mock-bar">
                <span className="pk-label">Mon plan</span>
                <span className="lp-mock-bar-value">{c.plan.timelineTitle}</span>
                <span className="lp-mock-bar-meta">{c.plan.timelineMeta}</span>
              </div>
              <ol className="lp-tl">
                {c.plan.timeline.map((step) => (
                  <li key={step.name} className={TIMELINE_TONE[step.tone]}>
                    <Icon
                      name={step.icon}
                      size={18}
                      className={step.tone === 'warning' ? 'lp-ico-dawn' : 'lp-ico-forest'}
                    />
                    <span className="lp-row-main">
                      <span className="lp-row-label">{step.name}</span>
                      <span className="lp-row-meta">{step.meta}</span>
                    </span>
                    <span className="lp-mono-value">{step.eta}</span>
                  </li>
                ))}
              </ol>
              <ul className="lp-chips lp-mock-chips">
                {c.plan.chips.map((chip) => (
                  <li key={chip} className="lp-chip">
                    {chip}
                  </li>
                ))}
              </ul>
              <figcaption className="lp-mock-caption">{c.demoNote}</figcaption>
            </figure>
          </div>
        </section>

        {/* ═══ Autour du plan ═══ */}
        <section
          id="autour"
          className="lp-section lp-tone-ink lp-topo-dark"
          aria-labelledby="autour-title"
        >
          <div className="lp-wrap">
            <SectionHead
              id="autour-title"
              eyebrow={c.around.eyebrow}
              title={c.around.title}
              lede={c.around.lede}
              onDark
            />
            <div className="lp-grid-3">
              {c.around.cards.map((card) => (
                <article key={card.label} className="lp-card">
                  <p className="lp-card-kicker">
                    <Icon name={card.icon} size={18} className="lp-ico-forest" />
                    {card.label}
                  </p>
                  <h3 className="lp-h3">{card.title}</h3>
                  <p className="lp-p">{card.text}</p>
                  <div className="lp-inset">
                    <p className="pk-label">{card.insetLabel}</p>
                    <p className="lp-inset-value">{card.insetValue}</p>
                    <p className="lp-inset-note">{card.insetNote}</p>
                  </div>
                  {'more' in card ? (
                    <p className="lp-card-more">
                      <Link href={card.more.href} className="lp-guide-link">
                        {card.more.label}
                      </Link>
                    </p>
                  ) : null}
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ═══ Conditions ═══ */}
        <section id="conditions" className="lp-section" aria-labelledby="conditions-title">
          <div className="lp-wrap lp-split">
            <div>
              <SectionHead
                id="conditions-title"
                eyebrow={c.conditions.eyebrow}
                title={c.conditions.title}
                lede={c.conditions.lede}
              />
              <p className="lp-p lp-muted">{c.conditions.note}</p>
              <p className="lp-official">
                <Icon name="SealCheck" size={18} className="lp-ico-forest" />
                {c.conditions.official}
              </p>
            </div>

            <figure className="lp-mock lp-mock-dark">
              <div className="lp-mock-head lp-topo-dark">
                <p className="pk-label lp-label-lichen">{c.conditions.eyebrow}</p>
                <p className="lp-mock-target">
                  <span className="lp-mock-place">{c.conditions.point}</span>
                  <span className="lp-mono-meta">{c.conditions.pointMeta}</span>
                </p>
                <p className="lp-mono-lichen">{c.conditions.pointEta}</p>
                <Profile
                  label="Profil du parcours avec les températures prévues aux heures de passage"
                  markers={[
                    { x: 110, text: '9°' },
                    { x: 300, text: '4°', alert: true },
                    { x: 420, text: '6°' },
                  ]}
                  places={[
                    { x: 14, text: 'Saint-Aubin', anchor: 'start' },
                    { x: 300, text: 'Col de Bise', anchor: 'middle', alert: true },
                    { x: 606, text: 'La Combe', anchor: 'end' },
                  ]}
                />
              </div>
              <ul className="lp-mock-rows">
                {c.conditions.rows.map((row) => (
                  <li key={row.label} className="lp-mock-row">
                    {row.alert ? (
                      <Icon name="Warning" size={16} className="lp-ico-dawn" />
                    ) : (
                      <span className="lp-mark-dot" aria-hidden="true" />
                    )}
                    <span className="lp-row-main">
                      <span className="lp-row-label">{row.label}</span>
                    </span>
                    <span className="lp-mono-value">{row.value}</span>
                  </li>
                ))}
                <li className="lp-mock-row lp-mock-row-note">
                  <Icon name="Backpack" size={16} className="lp-ico-muted" />
                  {c.conditions.prep}
                </li>
              </ul>
              <figcaption className="lp-mock-caption">{c.demoNote}</figcaption>
            </figure>
          </div>
        </section>

        {/* ═══ Saison ═══ */}
        <section id="saison" className="lp-section" aria-labelledby="saison-title">
          <div className="lp-wrap">
            <SectionHead
              id="saison-title"
              eyebrow={c.season.eyebrow}
              title={c.season.title}
              lede={c.season.lede}
            />
            <div className="lp-grid-4">
              {c.season.cards.map((card) => (
                <article key={card.title} className="lp-card">
                  <Icon name={card.icon} size={24} className="lp-ico-forest" />
                  <h3 className="lp-h3">{card.title}</h3>
                  <p className="lp-p">{card.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* ═══ Tarifs ═══ */}
        <section id="tarifs" className="lp-section lp-tone-surface" aria-labelledby="tarifs-title">
          <div className="lp-wrap">
            <SectionHead id="tarifs-title" eyebrow={c.pricing.eyebrow} title={c.pricing.title} />

            <p className="lp-beta-banner">
              <span className="pk-label lp-label-lichen">Bêta</span>
              {c.pricing.beta}
            </p>

            <PricingCards placement="tarifs" />

            <p className="lp-footnote">{c.pricing.footnote}</p>
            <p className="lp-guides-more">
              <Link href="/tarifs" className="lp-guide-link">
                {c.pricing.more}
              </Link>
            </p>
          </div>
        </section>

        {/* ═══ Organisateurs ═══ */}
        <section className="lp-section lp-tone-forest lp-topo-glacier" aria-labelledby="orga-title">
          <div className="lp-wrap lp-split lp-split-center">
            <SectionHead
              id="orga-title"
              eyebrow={c.organisers.eyebrow}
              title={c.organisers.title}
              lede={c.organisers.lede}
              onDark
            />
            <div className="lp-panel-dark">
              <ul className="lp-checks lp-checks-dark">
                {c.organisers.points.map((point) => (
                  <li key={point}>
                    <Icon name="Check" size={17} className="lp-ico-lichen" />
                    {point}
                  </li>
                ))}
              </ul>
              <a className="pk-btn pk-button-ghost-dark" href="/organisateurs">
                {c.organisers.primary}
                <Icon name="ArrowRight" size={20} />
              </a>
            </div>
          </div>
        </section>

        {/* ═══ Guides : dès qu'un guide est relu (brief SEO §6) ═══ */}
        {publishedGuides().length === 0 ? null : (
          <section id="ressources" className="lp-section" aria-labelledby="ressources-title">
            <div className="lp-wrap">
              <SectionHead
                id="ressources-title"
                eyebrow={c.guides.eyebrow}
                title={c.guides.title}
                lede={c.guides.lede}
              />
              <div className="lp-grid-3">
                {publishedGuides()
                  .slice(0, 3)
                  .map((guide) => (
                    <article key={guide.slug} className="lp-card">
                      <h3 className="lp-h3">
                        <Link href={guidePath(guide)} className="lp-guide-link">
                          {guide.h1}
                        </Link>
                      </h3>
                      <p className="lp-p">{guide.description}</p>
                    </article>
                  ))}
              </div>
              <p className="lp-guides-more">
                <Link href="/guides" className="lp-guide-link">
                  {c.guides.more}
                </Link>
              </p>
            </div>
          </section>
        )}

        {/* ═══ FAQ ═══ */}
        <section id="questions" className="lp-section" aria-labelledby="questions-title">
          <div className="lp-wrap lp-narrow">
            <h2 id="questions-title" className="lp-h2 lp-faq-title">
              Questions fréquentes
            </h2>
            <FaqList entries={c.faq} />
          </div>
        </section>

        {/* ═══ Bêta ═══ */}
        <section
          id="beta"
          className="lp-section lp-tone-ink lp-topo-dark"
          aria-labelledby="beta-title"
        >
          <div className="lp-wrap lp-final">
            <p className="pk-label lp-label-lichen">{c.beta.eyebrow}</p>
            <h2 id="beta-title" className="lp-h2">
              {c.beta.title}
            </h2>
            <p className="lp-lede">{c.beta.lede}</p>
            <ul className="lp-checks lp-checks-dark lp-beta-points">
              {c.beta.points.map((point) => (
                <li key={point}>
                  <Icon name="Check" size={17} className="lp-ico-lichen" />
                  {point}
                </li>
              ))}
            </ul>
            <div className="lp-actions lp-actions-center">
              <a className="pk-btn pk-button-primary" href={c.betaSignupUrl('section_beta')}>
                {c.beta.primary}
                <Icon name="ArrowRight" size={20} />
              </a>
              <a className="pk-btn pk-button-ghost-dark" href="/organisateurs">
                {c.beta.secondary}
              </a>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter
        tagline={c.footerTagline}
        columns={c.footerColumns}
        domain="pluka.run"
        disclaimer={c.footerDisclaimer}
      />
    </div>
  );
}
