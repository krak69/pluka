import type { Metadata } from 'next';
import Link from 'next/link';

import { Breadcrumbs } from '@/components/breadcrumbs';
import { DetailsFaq } from '@/components/details-faq';
import { ProductCta, ProductShell } from '@/components/product-page';
import { RelatedGuides } from '@/components/related-guides';
import { betaSignupUrl } from '@/content/homepage';
import { nutritionPage as c } from '@/content/product-pages';

import '../race-page.css';

/**
 * Page produit « Nutrition » — brief SEO du 2026-12-22, §2 et lot 4.
 * NUTRITION_ENGINE §1 : le coureur fixe ses cibles, PLUKA les met en œuvre.
 * La page n'avance aucun chiffre comme une recommandation.
 */

export const metadata: Metadata = {
  title: { absolute: c.title },
  description: c.description,
  alternates: { canonical: '/nutrition' },
  openGraph: { title: c.title, description: c.description, url: '/nutrition', type: 'website' },
};

export default function NutritionPage() {
  return (
    <ProductShell>
      <Breadcrumbs
        items={[
          { name: 'Accueil', path: '/' },
          { name: c.crumb, path: '/nutrition' },
        ]}
      />

      <header className="rp-header">
        <p className="pk-label lp-label-forest">{c.eyebrow}</p>
        <h1 className="rp-h1">{c.h1}</h1>
        <p className="rp-lede">{c.lede}</p>
        <div className="lp-actions">
          <a className="pk-btn pk-button-primary" href={betaSignupUrl('nutrition_entete')}>
            {c.cta.label}
          </a>
        </div>
      </header>

      <section className="rp-section" aria-labelledby="cibles">
        <h2 id="cibles" className="rp-h2">
          {c.targets.title}
        </h2>
        <p className="rp-p">{c.targets.text}</p>
        <ul className="rp-list">
          {c.targets.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </section>

      <section className="rp-section" aria-labelledby="sections">
        <h2 id="sections" className="rp-h2">
          {c.sections.title}
        </h2>
        <ul className="rp-list">
          {c.sections.points.map((point) => (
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
        <dl className="rp-kv">
          <div>
            <dt>Section</dt>
            <dd>{c.example.section}</dd>
          </div>
          <div>
            <dt>Cibles du coureur</dt>
            <dd>{c.example.targets}</dd>
          </div>
          <div>
            <dt>Ce que PLUKA prévoit</dt>
            <dd>{c.example.plan}</dd>
          </div>
        </dl>
      </section>

      <section className="rp-section" aria-labelledby="conditions">
        <h2 id="conditions" className="rp-h2">
          {c.conditions.title}
        </h2>
        <p className="rp-p">{c.conditions.text}</p>
      </section>

      <section className="rp-section" aria-labelledby="preparer">
        <h2 id="preparer" className="rp-h2">
          {c.prepare.title}
        </h2>
        <ul className="rp-list">
          {c.prepare.points.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </section>

      <section className="rp-section" aria-labelledby="recalcul">
        <h2 id="recalcul" className="rp-h2">
          {c.recalc.title}
        </h2>
        <p className="rp-p">{c.recalc.text}</p>
        <p className="rp-disclaimer">{c.health}</p>
        <p className="rp-p">
          {c.access} <Link href="/tarifs">Voir les tarifs</Link> ·{' '}
          <Link href="/plan-de-course">Le plan de course</Link>
        </p>
      </section>

      <section className="rp-section" aria-labelledby="questions">
        <h2 id="questions" className="rp-h2">
          Questions fréquentes
        </h2>
        <DetailsFaq entries={c.faq} />
      </section>

      <RelatedGuides path="/nutrition" />

      <ProductCta text={c.cta.text} label={c.cta.label} placement="nutrition_bande" />
    </ProductShell>
  );
}
