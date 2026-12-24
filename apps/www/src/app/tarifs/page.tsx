import type { Metadata } from 'next';
import Link from 'next/link';

import { Icon } from '@/components/icon';
import { PricingCards } from '@/components/pricing-cards';
import {
  Band,
  CheckList,
  FaqBand,
  PageHero,
  ProductCta,
  ProductShell,
  SectionHead,
} from '@/components/product-page';
import { RelatedGuides } from '@/components/related-guides';
import { pricing } from '@/content/homepage';
import { CGV_PUBLISHED } from '@/content/legal';
import { OFFERS } from '@/content/offers';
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

/** Les guides se lisent en base, en cache une heure au plus (0178). */
export const revalidate = 3600;

export default function PricingPage() {
  return (
    <ProductShell>
      <PageHero
        crumbs={[
          { name: 'Accueil', path: '/' },
          { name: c.crumb, path: '/tarifs' },
        ]}
        eyebrow={c.eyebrow}
        title={c.h1}
        lede={c.lede}
      />

      <Band id="offres" tone="surface">
        {/* Titre pour les lecteurs d'écran : les cartes portent des h3. */}
        <h2 id="offres" className="pk-visually-hidden">
          Les offres
        </h2>
        <p className="lp-beta-banner">
          <span className="pk-label lp-label-lichen">Bêta</span>
          {pricing.beta}
        </p>
        <PricingCards placement="page_tarifs" />
      </Band>

      <Band id="gratuit">
        <div className="lp-split lp-split-center">
          <SectionHead
            id="gratuit"
            eyebrow="Toujours gratuit"
            title={c.alwaysFree.title}
            lede={c.alwaysFree.text}
          />
          <div className="lp-card pp-card-accent">
            <p className="lp-card-kicker">
              <Icon name="ShieldCheck" size={18} className="lp-ico-forest" />
              {OFFERS.free.name}, et pour tous
            </p>
            <CheckList points={c.alwaysFree.points} />
          </div>
        </div>
      </Band>

      <Band id="pass-edition" tone="forest">
        <div className="lp-split lp-split-center">
          <SectionHead id="pass-edition" eyebrow="Organisateurs" title={c.edition.title} onDark />
          <div className="pp-split-copy">
            <p className="lp-lede">{c.edition.text}</p>
            <p>
              <Link href={c.edition.link.href} className="pp-link">
                {c.edition.link.label}
                <Icon name="ArrowRight" size={18} />
              </Link>
            </p>
          </div>
        </div>
      </Band>

      <Band id="bon-a-savoir" tone="surface">
        <SectionHead id="bon-a-savoir" eyebrow="Conditions" title={c.terms.title} />
        <div className="lp-card pp-terms">
          <CheckList points={c.terms.points} />
        </div>
        {CGV_PUBLISHED ? (
          <ul className="pp-links">
            <li>
              <Link href={c.terms.cgv.href} className="pp-link">
                {c.terms.cgv.label}
                <Icon name="ArrowRight" size={18} />
              </Link>
            </li>
          </ul>
        ) : null}
      </Band>

      <FaqBand entries={c.faq} tone="plain" />

      <RelatedGuides path="/tarifs" />

      <ProductCta text={c.cta.text} label={c.cta.label} placement="page_tarifs_bande" />
    </ProductShell>
  );
}
