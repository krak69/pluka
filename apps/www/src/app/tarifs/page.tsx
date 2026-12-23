import type { Metadata } from 'next';
import Link from 'next/link';

import { Breadcrumbs } from '@/components/breadcrumbs';
import { DetailsFaq } from '@/components/details-faq';
import { PricingCards } from '@/components/pricing-cards';
import { ProductCta, ProductShell } from '@/components/product-page';
import { RelatedGuides } from '@/components/related-guides';
import { pricing } from '@/content/homepage';
import { pricingPage as c } from '@/content/product-pages';

import '../race-page.css';

/**
 * Page « Tarifs » — brief SEO du 2026-12-22, §2 et lot 4 ; 00_PRODUCT_SPEC §6.
 * Les cartes sont celles de la homepage ; aucun montant n'est écrit ici, tous
 * viennent de `content/offers.ts`. Les conditions reprennent les CGV.
 */

export const metadata: Metadata = {
  title: { absolute: c.title },
  description: c.description,
  alternates: { canonical: '/tarifs' },
  openGraph: { title: c.title, description: c.description, url: '/tarifs', type: 'website' },
};

export default function PricingPage() {
  return (
    <ProductShell wide>
      <Breadcrumbs
        items={[
          { name: 'Accueil', path: '/' },
          { name: c.crumb, path: '/tarifs' },
        ]}
      />

      <header className="rp-header">
        <p className="pk-label lp-label-forest">{c.eyebrow}</p>
        <h1 className="rp-h1">{c.h1}</h1>
        <p className="rp-lede">{c.lede}</p>
      </header>

      <p className="lp-beta-banner">
        <span className="pk-label lp-label-lichen">Bêta</span>
        {pricing.beta}
      </p>

      <section className="rp-section" aria-label="Les offres">
        <PricingCards placement="page_tarifs" />
      </section>

      <section className="rp-section" aria-labelledby="gratuit">
        <h2 id="gratuit" className="rp-h2">
          {c.alwaysFree.title}
        </h2>
        <p className="rp-p">{c.alwaysFree.text}</p>
        <ul className="rp-list">
          {c.alwaysFree.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </section>

      <section className="rp-section" aria-labelledby="pass-edition">
        <h2 id="pass-edition" className="rp-h2">
          {c.edition.title}
        </h2>
        <p className="rp-p">{c.edition.text}</p>
        <p className="rp-p">
          <Link href={c.edition.link.href}>{c.edition.link.label}</Link>
        </p>
      </section>

      <section className="rp-section" aria-labelledby="bon-a-savoir">
        <h2 id="bon-a-savoir" className="rp-h2">
          {c.terms.title}
        </h2>
        <ul className="rp-list">
          {c.terms.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
        <p className="rp-p">
          <Link href={c.terms.cgv.href}>{c.terms.cgv.label}</Link>
        </p>
      </section>

      <section className="rp-section" aria-labelledby="questions">
        <h2 id="questions" className="rp-h2">
          Questions fréquentes
        </h2>
        <DetailsFaq entries={c.faq} />
      </section>

      <RelatedGuides path="/tarifs" />

      <ProductCta text={c.cta.text} label={c.cta.label} placement="page_tarifs_bande" />
    </ProductShell>
  );
}
