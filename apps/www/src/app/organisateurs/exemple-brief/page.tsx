import type { Metadata } from 'next';
import Link from 'next/link';

import { Icon } from '@/components/icon';
import { OrganizerHeader } from '@/components/page-headers';
import { Band, CheckList, PageHero, SectionHead } from '@/components/product-page';
import { SiteFooter } from '@/components/site-footer';
import { exampleBrief as c } from '@/content/example-brief';
import * as org from '@/content/organisateurs';

import '../../race-page.css';
import { umamiEvent } from '@/lib/umami';

/**
 * Exemple de brief avant-course — brief SEO du 2026-12-22, §7 bis et lot 4.
 * Course fictive, contenu statique : aucune lecture de la base, aucun jeton.
 * Indexable, contrairement aux vrais briefs partagés (03_PRIVACY_RLS §81).
 */

export const metadata: Metadata = {
  title: { absolute: c.title },
  description: c.description,
  alternates: { canonical: '/organisateurs/exemple-brief' },
  openGraph: {
    title: c.title,
    description: c.description,
    url: '/organisateurs/exemple-brief',
    type: 'website',
  },
};

export default function ExampleBriefPage() {
  const { document: brief } = c;

  return (
    <div className="lp-shell">
      <OrganizerHeader onLanding={false} />

      <main className="lp-main">
        <PageHero
          crumbs={[
            { name: 'Organisateurs', path: '/organisateurs' },
            { name: c.crumb, path: '/organisateurs/exemple-brief' },
          ]}
          eyebrow={c.eyebrow}
          title={c.h1}
          lede={c.lede}
          tone="forest"
        >
          <p className="pp-signature">{c.note}</p>
        </PageHero>

        <Band label="Le brief">
          <article className="rp-brief pp-brief" aria-labelledby="brief-title">
            <header className="rp-brief-head">
              <p className="pk-label lp-label-lichen">{brief.label}</p>
              <h2 id="brief-title" className="rp-h2">
                {brief.title}
              </h2>
              <p className="rp-brief-meta">{brief.updated}</p>
              <p className="rp-brief-meta">{brief.text}</p>
            </header>

            <section className="rp-brief-section" aria-labelledby="brief-takeaways">
              <h3 id="brief-takeaways" className="pk-label">
                À retenir
              </h3>
              <ol className="rp-brief-takeaways">
                {brief.takeaways.map((line, index) => (
                  <li key={line}>
                    <span className="rp-brief-index" aria-hidden="true">
                      {String(index + 1).padStart(2, '0')}
                    </span>
                    <span>{line}</span>
                  </li>
                ))}
              </ol>
            </section>

            {brief.sections.map((section, index) => (
              <section
                key={section.title}
                className="rp-brief-section"
                aria-labelledby={`brief-section-${String(index)}`}
              >
                <h3 id={`brief-section-${String(index)}`} className="pk-label">
                  {section.title}
                </h3>
                <ul className="rp-list">
                  {section.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </section>
            ))}
          </article>
        </Band>

        <Band id="construction" tone="surface">
          <div className="lp-split lp-split-center">
            <SectionHead id="construction" eyebrow="Comment il est fait" title={c.how.title} />
            <div className="pp-split-copy">
              <CheckList points={c.how.points} />
              <p>
                <Link href="/organisateurs" className="pp-link">
                  PLUKA pour les organisateurs
                  <Icon name="ArrowRight" size={18} />
                </Link>
              </p>
            </div>
          </div>
        </Band>

        <section
          className="lp-section lp-tone-forest lp-topo-glacier"
          aria-labelledby="contact-cta"
        >
          <div className="lp-wrap lp-final">
            <h2 id="contact-cta" className="lp-h2">
              {c.cta.text}
            </h2>
            <div className="lp-actions lp-actions-center">
              <Link
                className="pk-btn pk-button-primary"
                href={c.cta.href}
                {...umamiEvent('contact-organisateur', { position: 'exemple-brief' })}
              >
                {c.cta.label}
                <Icon name="ArrowRight" size={20} />
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter tagline={org.footerTagline} columns={org.footerColumns} domain="pluka.run" />
    </div>
  );
}
