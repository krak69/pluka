import type { Metadata } from 'next';
import Link from 'next/link';

import { Breadcrumbs } from '@/components/breadcrumbs';
import { OrganizerHeader } from '@/components/page-headers';
import { SiteFooter } from '@/components/site-footer';
import { exampleBrief as c } from '@/content/example-brief';
import * as org from '@/content/organisateurs';

import '../../race-page.css';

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

      <main className="lp-main rp-page">
        <Breadcrumbs
          items={[
            { name: 'Organisateurs', path: '/organisateurs' },
            { name: c.crumb, path: '/organisateurs/exemple-brief' },
          ]}
        />

        <header className="rp-header">
          <p className="pk-label lp-label-forest">{c.eyebrow}</p>
          <h1 className="rp-h1">{c.h1}</h1>
          <p className="rp-lede">{c.lede}</p>
        </header>

        <p className="rp-fictional" role="note">
          {c.note}
        </p>

        <article className="rp-brief" aria-labelledby="brief-title">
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

        <section className="rp-section" aria-labelledby="construction">
          <h2 id="construction" className="rp-h2">
            {c.how.title}
          </h2>
          <ul className="rp-list">
            {c.how.points.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
          <p className="rp-p">
            <Link href="/organisateurs">PLUKA pour les organisateurs</Link>
          </p>
        </section>

        <aside className="rp-cta" aria-label="Contacter PLUKA">
          <p className="rp-cta-text">{c.cta.text}</p>
          <Link className="pk-btn pk-button-primary" href={c.cta.href}>
            {c.cta.label}
          </Link>
        </aside>
      </main>

      <SiteFooter tagline={org.footerTagline} columns={org.footerColumns} domain="pluka.run" />
    </div>
  );
}
