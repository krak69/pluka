import type { Metadata } from 'next';
import Link from 'next/link';

import { Icon } from '@/components/icon';
import { PlanTimeline } from '@/components/plan-timeline';
import {
  Band,
  CheckList,
  FaqBand,
  FeatureCards,
  PageHero,
  ProductCta,
  ProductShell,
  SectionHead,
} from '@/components/product-page';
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

/** Les guides se lisent en base, en cache une heure au plus (0178). */
export const revalidate = 3600;

export default function PlanPage() {
  return (
    <ProductShell>
      <PageHero
        crumbs={[
          { name: 'Accueil', path: '/' },
          { name: c.crumb, path: '/plan-de-course' },
        ]}
        eyebrow={c.eyebrow}
        title={c.h1}
        lede={c.lede}
        visual={<PlanTimeline />}
      >
        <div className="lp-actions">
          <a className="pk-btn pk-button-primary" href={betaSignupUrl('plan_de_course_entete')}>
            {c.cta.label}
            <Icon name="ArrowRight" size={20} />
          </a>
          <a className="pk-btn pk-button-ghost-dark" href="#exemple">
            Voir l’exemple détaillé
          </a>
        </div>
      </PageHero>

      <Band id="contenu">
        <SectionHead id="contenu" eyebrow={c.contains.eyebrow} title={c.contains.title} />
        <FeatureCards items={c.contains.points} />
      </Band>

      <Band id="exemple" tone="surface">
        <SectionHead id="exemple" eyebrow={c.example.eyebrow} title={c.example.title} />
        <div className="pp-panel">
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
          <div className="pp-panel-foot">
            <p>{c.example.summary}</p>
            <p className="pp-fictional" role="note">
              {c.example.note}
            </p>
          </div>
        </div>
      </Band>

      <Band id="calcul" tone="ink">
        <SectionHead id="calcul" eyebrow={c.method.eyebrow} title={c.method.title} onDark />
        <ol className="lp-grid-3 pp-steps">
          {c.method.steps.map((step, index) => (
            <li key={step.title} className="lp-card pp-step">
              <span className="lp-step-num" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <h3 className="lp-h3">{step.title}</h3>
              <p className="lp-p">{step.text}</p>
            </li>
          ))}
        </ol>
      </Band>

      <Band id="barrieres">
        <div className="lp-split lp-split-center">
          <div className="pp-split-copy">
            <SectionHead id="barrieres" eyebrow={c.cutoffs.eyebrow} title={c.cutoffs.title} />
            <p className="lp-lede">{c.cutoffs.text}</p>
          </div>
          <figure className="lp-mock">
            <div className="lp-mock-bar">
              <Icon name="ClockCountdown" size={18} className="lp-ico-dawn" />
              <span className="lp-mock-bar-value">{c.cutoffs.example.place}</span>
            </div>
            <dl className="lp-mock-body pp-facts">
              {c.cutoffs.example.facts.map((fact) => (
                <div key={fact.label} className="lp-kv">
                  <dt>{fact.label}</dt>
                  <dd className="lp-mono-value">{fact.value}</dd>
                </div>
              ))}
            </dl>
            <figcaption className="lp-mock-caption">{c.example.note}</figcaption>
          </figure>
        </div>
      </Band>

      <Band id="acces" tone="surface">
        <SectionHead id="acces" eyebrow={c.access.eyebrow} title={c.access.title} />
        <div className="lp-grid-2 pp-access">
          <div className="lp-card">
            <h3 className="lp-h3">{c.access.free.label}</h3>
            <CheckList points={c.access.free.points} />
          </div>
          <div className="lp-card pp-card-accent">
            <h3 className="lp-h3">{c.access.paid.label}</h3>
            <CheckList points={c.access.paid.points} />
          </div>
        </div>
        <ul className="pp-links">
          <li>
            <Link href="/tarifs" className="pp-link">
              Voir les tarifs
              <Icon name="ArrowRight" size={18} />
            </Link>
          </li>
          <li>
            <Link href="/nutrition" className="pp-link">
              La nutrition calée sur ton plan
              <Icon name="ArrowRight" size={18} />
            </Link>
          </li>
        </ul>
      </Band>

      <FaqBand entries={pickFaq(faq, c.faqQuestions)} tone="plain" />

      <RelatedGuides path="/plan-de-course" />

      <ProductCta text={c.cta.text} label={c.cta.label} placement="plan_de_course_bande" />
    </ProductShell>
  );
}
