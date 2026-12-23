import type { Metadata } from 'next';
import Link from 'next/link';

import { Breadcrumbs } from '@/components/breadcrumbs';
import { DetailsFaq } from '@/components/details-faq';
import { ProductCta, ProductShell } from '@/components/product-page';
import { RelatedGuides } from '@/components/related-guides';
import { betaSignupUrl, faq } from '@/content/homepage';
import { planPage as c } from '@/content/product-pages';
import { pickFaq } from '@/lib/faq';

import '../race-page.css';

/**
 * Page produit « Plan de course » — brief SEO du 2026-12-22, §2 et lot 4.
 * Contenu statique, indexable ; la FAQ reprend celle de la homepage.
 */

export const metadata: Metadata = {
  title: { absolute: c.title },
  description: c.description,
  alternates: { canonical: '/plan-de-course' },
  openGraph: {
    title: c.title,
    description: c.description,
    url: '/plan-de-course',
    type: 'website',
  },
};

export default function PlanPage() {
  return (
    <ProductShell>
      <Breadcrumbs
        items={[
          { name: 'Accueil', path: '/' },
          { name: c.crumb, path: '/plan-de-course' },
        ]}
      />

      <header className="rp-header">
        <p className="pk-label lp-label-forest">{c.eyebrow}</p>
        <h1 className="rp-h1">{c.h1}</h1>
        <p className="rp-lede">{c.lede}</p>
        <div className="lp-actions">
          <a className="pk-btn pk-button-primary" href={betaSignupUrl('plan_de_course_entete')}>
            {c.cta.label}
          </a>
        </div>
      </header>

      <section className="rp-section" aria-labelledby="contenu">
        <h2 id="contenu" className="rp-h2">
          {c.contains.title}
        </h2>
        <ul className="rp-list">
          {c.contains.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </section>

      <section className="rp-section" aria-labelledby="exemple">
        <h2 id="exemple" className="rp-h2">
          {c.example.title}
        </h2>
        <p className="rp-fictional" role="note">
          {c.example.note}
        </p>
        <table className="rp-table">
          <caption className="rp-caption">{c.example.caption}</caption>
          <thead>
            <tr>
              <th scope="col">Point</th>
              <th scope="col">Km</th>
              <th scope="col">Passage prévu</th>
              <th scope="col">Barrière</th>
              <th scope="col">Marge</th>
            </tr>
          </thead>
          <tbody>
            {c.example.rows.map((row) => (
              <tr key={row.point}>
                <th scope="row">{row.point}</th>
                <td data-label="Km">{row.km}</td>
                <td data-label="Passage prévu">{row.eta}</td>
                <td data-label="Barrière">{row.cutoff ?? '—'}</td>
                <td data-label="Marge">{row.margin ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="rp-p">{c.example.summary}</p>
      </section>

      <section className="rp-section" aria-labelledby="calcul">
        <h2 id="calcul" className="rp-h2">
          {c.method.title}
        </h2>
        {c.method.paragraphs.map((paragraph) => (
          <p key={paragraph} className="rp-p">
            {paragraph}
          </p>
        ))}
      </section>

      <section className="rp-section" aria-labelledby="barrieres">
        <h2 id="barrieres" className="rp-h2">
          {c.cutoffs.title}
        </h2>
        <p className="rp-p">{c.cutoffs.text}</p>
      </section>

      <section className="rp-section" aria-labelledby="acces">
        <h2 id="acces" className="rp-h2">
          {c.access.title}
        </h2>
        <div className="rp-columns">
          {[c.access.free, c.access.paid].map((group) => (
            <div key={group.label}>
              <h3 className="rp-h3">{group.label}</h3>
              <ul className="rp-list">
                {group.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="rp-p">
          <Link href="/tarifs">Voir les tarifs</Link> ·{' '}
          <Link href="/nutrition">La nutrition calée sur ton plan</Link>
        </p>
      </section>

      <section className="rp-section" aria-labelledby="questions">
        <h2 id="questions" className="rp-h2">
          Questions fréquentes
        </h2>
        <DetailsFaq entries={pickFaq(faq, c.faqQuestions)} />
      </section>

      <RelatedGuides path="/plan-de-course" />

      <ProductCta text={c.cta.text} label={c.cta.label} placement="plan_de_course_bande" />
    </ProductShell>
  );
}
