import type { Metadata } from 'next';
import Link from 'next/link';

import { Icon } from '@/components/icon';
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

const SECTION_ICONS = ['Path', 'Flask', 'ListChecks', 'MapTrifold', 'Warning'] as const;
const PREPARE_ICONS = ['Backpack', 'ListChecks', 'UsersThree'] as const;

/** L'exemple de la course fictive, en tête de page : une section, ses cibles, ses prises. */
function NutritionExample() {
  return (
    <figure className="lp-mock">
      <div className="lp-mock-bar">
        <span className="pk-label">{c.example.label}</span>
        <span className="lp-mock-bar-value">{c.example.section}</span>
      </div>
      <dl className="lp-mock-body pp-facts pp-facts-stack">
        <div className="lp-kv">
          <dt>Cibles du coureur</dt>
          <dd className="lp-mono-value">{c.example.targets}</dd>
        </div>
        <div className="lp-kv">
          <dt>Ce que PLUKA prévoit</dt>
          <dd className="pp-facts-text">{c.example.plan}</dd>
        </div>
      </dl>
      <figcaption className="lp-mock-caption">{c.example.note}</figcaption>
    </figure>
  );
}

/** Les guides se lisent en base, en cache une heure au plus (0178). */
export const revalidate = 3600;

export default function NutritionPage() {
  return (
    <ProductShell>
      <PageHero
        crumbs={[
          { name: 'Accueil', path: '/' },
          { name: c.crumb, path: '/nutrition' },
        ]}
        eyebrow={c.eyebrow}
        title={c.h1}
        lede={c.lede}
        visual={<NutritionExample />}
      >
        <div className="lp-actions">
          <a className="pk-btn pk-button-primary" href={betaSignupUrl('nutrition_entete')}>
            {c.cta.label}
            <Icon name="ArrowRight" size={20} />
          </a>
        </div>
      </PageHero>

      <Band id="cibles">
        <div className="lp-split lp-split-center">
          <div className="pp-split-copy">
            <SectionHead id="cibles" eyebrow={c.targets.eyebrow} title={c.targets.title} />
            <p className="lp-lede">{c.targets.text}</p>
          </div>
          <ul className="lp-grid-2 pp-tiles">
            {c.targets.tiles.map((tile) => (
              <li key={tile.label} className="lp-card pp-tile">
                <span className="pp-tile-value">{tile.unit}</span>
                <span className="pp-tile-label">{tile.label}</span>
              </li>
            ))}
          </ul>
        </div>
      </Band>

      <Band id="sections" tone="surface">
        <div className="lp-split">
          <SectionHead id="sections" eyebrow={c.sections.eyebrow} title={c.sections.title} />
          <FeatureCards
            columns={1}
            items={c.sections.points.map((text, index) => ({
              icon: SECTION_ICONS[index] ?? 'Check',
              text,
            }))}
          />
        </div>
      </Band>

      <Band id="conditions" tone="ink">
        <SectionHead
          id="conditions"
          eyebrow={c.conditions.eyebrow}
          title={c.conditions.title}
          lede={c.conditions.text}
          onDark
        />
        <ul className="lp-grid-3 pp-steps">
          {c.conditions.cards.map((card) => (
            <li key={card.title} className="lp-card pp-step">
              <h3 className="lp-h3">{card.title}</h3>
              <p className="lp-p">{card.text}</p>
            </li>
          ))}
        </ul>
        <div className="lp-mt">
          <CheckList points={[c.conditions.confirm]} onDark />
        </div>
      </Band>

      <Band id="preparer">
        <SectionHead id="preparer" eyebrow={c.prepare.eyebrow} title={c.prepare.title} />
        <FeatureCards
          columns={3}
          items={c.prepare.points.map((text, index) => ({
            icon: PREPARE_ICONS[index] ?? 'Check',
            text,
          }))}
        />
      </Band>

      <Band id="recalcul" tone="surface">
        <div className="lp-split">
          <SectionHead
            id="recalcul"
            eyebrow={c.recalc.eyebrow}
            title={c.recalc.title}
            lede={c.recalc.text}
          />
          <div className="pp-split-copy">
            <p className="pp-note" role="note">
              <Icon name="ShieldCheck" size={20} />
              <span>{c.health}</span>
            </p>
            <div className="lp-card">
              <p className="lp-p">{c.access}</p>
              <ul className="pp-links pp-links-tight">
                <li>
                  <Link href="/tarifs" className="pp-link">
                    Voir les tarifs
                    <Icon name="ArrowRight" size={18} />
                  </Link>
                </li>
                <li>
                  <Link href="/plan-de-course" className="pp-link">
                    Le plan de course
                    <Icon name="ArrowRight" size={18} />
                  </Link>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </Band>

      <FaqBand entries={c.faq} tone="plain" />

      <RelatedGuides path="/nutrition" />

      <ProductCta text={c.cta.text} label={c.cta.label} placement="nutrition_bande" />
    </ProductShell>
  );
}
