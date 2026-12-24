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
import { preparationPage as c } from '@/content/product-pages';

import '../race-page.css';

/**
 * Page produit « Préparation » — matériel, sacs et tâches (00 §14).
 * Décidée par Clément le 2026-12-23, sur le modèle de /plan-de-course et
 * /nutrition ; route ajoutée à 05 §3. Le matériel obligatoire reste gratuit
 * (grille §2) et toujours séparé des suggestions de PLUKA (00 §14.1, §14.3).
 */

export const metadata: Metadata = {
  title: { absolute: c.title },
  description: c.description,
  alternates: { canonical: '/preparation' },
  openGraph: { title: c.title, description: c.description, url: '/preparation', type: 'website' },
};

const PERSONAL_ICONS = ['Backpack', 'Note', 'ListChecks'] as const;

/** Le sac d'assistance de l'exemple de la homepage, sur la course fictive. */
function BagExample() {
  return (
    <figure className="lp-mock">
      <div className="lp-mock-bar">
        <span className="pk-label">{c.example.label}</span>
        <span className="lp-mock-bar-value">{c.example.place}</span>
      </div>
      <dl className="lp-mock-body pp-facts pp-facts-stack">
        <div className="lp-kv">
          <dt>Contenu</dt>
          <dd className="pp-facts-text">{c.example.contents}</dd>
        </div>
        <div className="lp-kv">
          <dt>Dépôt</dt>
          <dd className="pp-facts-text">{c.example.deadline}</dd>
        </div>
      </dl>
      <figcaption className="lp-mock-caption">{c.example.note}</figcaption>
    </figure>
  );
}

/** Les guides se lisent en base, en cache une heure au plus (0178). */
export const revalidate = 3600;

export default function PreparationPage() {
  return (
    <ProductShell>
      <PageHero
        crumbs={[
          { name: 'Accueil', path: '/' },
          { name: c.crumb, path: '/preparation' },
        ]}
        eyebrow={c.eyebrow}
        title={c.h1}
        lede={c.lede}
        visual={<BagExample />}
      >
        <div className="lp-actions">
          <a className="pk-btn pk-button-primary" href={betaSignupUrl('preparation_entete')}>
            {c.cta.label}
            <Icon name="ArrowRight" size={20} />
          </a>
        </div>
      </PageHero>

      <Band id="materiel">
        <div className="lp-split">
          <div className="pp-split-copy">
            <SectionHead
              id="materiel"
              eyebrow={c.mandatory.eyebrow}
              title={c.mandatory.title}
              lede={c.mandatory.text}
            />
            <p className="pp-note" role="note">
              <Icon name="SealCheck" size={20} />
              <span>{c.mandatory.free}</span>
            </p>
          </div>
          <div className="lp-card pp-mandatory">
            <p className="rp-status">
              <span className="lp-pill lp-pill-official">Officielle</span>
              <span className="rp-edition">{c.mandatory.source}</span>
            </p>
            <CheckList points={c.mandatory.items} />
            <p className="pp-mandatory-when">
              <span className="pk-label">Selon les conditions</span>
              {c.mandatory.conditional}
            </p>
          </div>
        </div>
      </Band>

      <Band id="ton-materiel" tone="surface">
        <SectionHead id="ton-materiel" eyebrow={c.personal.eyebrow} title={c.personal.title} />
        <FeatureCards
          columns={3}
          items={c.personal.points.map((text, index) => ({
            icon: PERSONAL_ICONS[index] ?? 'Check',
            text,
          }))}
        />
      </Band>

      <Band id="sacs" tone="ink">
        <SectionHead
          id="sacs"
          eyebrow={c.bags.eyebrow}
          title={c.bags.title}
          lede={c.bags.text}
          onDark
        />
        <ol className="lp-grid-4 pp-steps">
          {c.bags.cards.map((card) => (
            <li key={card.title} className="lp-card pp-step">
              <h3 className="lp-h3">{card.title}</h3>
              <p className="lp-p">{card.text}</p>
            </li>
          ))}
        </ol>
      </Band>

      <Band id="taches">
        <div className="lp-split">
          <SectionHead
            id="taches"
            eyebrow={c.tasks.eyebrow}
            title={c.tasks.title}
            lede={c.tasks.text}
          />
          <div className="lp-card">
            <p className="lp-card-kicker">Suggestions de PLUKA</p>
            <CheckList points={c.tasks.suggestions} />
          </div>
        </div>
      </Band>

      <Band id="acces" tone="surface">
        <div className="lp-split">
          <SectionHead id="acces" eyebrow="Accès" title="Gratuit, ou complet" />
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
                <Link href="/assistance" className="pp-link">
                  L’assistance
                  <Icon name="ArrowRight" size={18} />
                </Link>
              </li>
              <li>
                <Link href="/nutrition" className="pp-link">
                  La nutrition
                  <Icon name="ArrowRight" size={18} />
                </Link>
              </li>
            </ul>
          </div>
        </div>
      </Band>

      <FaqBand entries={c.faq} tone="plain" />

      <RelatedGuides path="/preparation" />

      <ProductCta text={c.cta.text} label={c.cta.label} placement="preparation_bande" />
    </ProductShell>
  );
}
