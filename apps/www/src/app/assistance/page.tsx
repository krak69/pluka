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
import { assistancePage as c } from '@/content/product-pages';

import '../race-page.css';

/**
 * Page produit « Assistance » — brief SEO du 2026-12-22, §2 (« Page
 * accompagnant »), avancée à avant l'ouverture par Clément le 2026-12-23.
 * 00 §15 : points autorisés, rendez-vous, lien privé (0100), contact
 * d'urgence (0101). Pas de suivi en direct (00 §15.4, AGENTS §86).
 */

export const metadata: Metadata = {
  title: { absolute: c.title },
  description: c.description,
  alternates: { canonical: '/assistance' },
  openGraph: { title: c.title, description: c.description, url: '/assistance', type: 'website' },
};

const MEETING_ICONS = ['ClockCountdown', 'Backpack', 'Note', 'UsersThree'] as const;

/** La page d'un accompagnant, sur la course fictive de la homepage. */
function LinkExample() {
  return (
    <figure className="lp-mock">
      <div className="lp-mock-bar">
        <span className="pk-label">{c.example.label}</span>
        <span className="lp-mock-bar-value">Prochain rendez-vous</span>
      </div>
      <dl className="lp-mock-body pp-facts pp-facts-stack">
        <div className="lp-kv">
          <dt>Lieu</dt>
          <dd className="pp-facts-text">{c.example.place}</dd>
        </div>
        <div className="lp-kv">
          <dt>Passage estimé</dt>
          <dd className="lp-mono-value">{c.example.eta}</dd>
        </div>
        <div className="lp-kv">
          <dt>À me donner</dt>
          <dd className="pp-facts-text">{c.example.bring}</dd>
        </div>
        <div className="lp-kv">
          <dt>Consignes</dt>
          <dd className="pp-facts-text">{c.example.instructions}</dd>
        </div>
      </dl>
      <figcaption className="lp-mock-caption">{c.example.note}</figcaption>
    </figure>
  );
}

/** Les guides se lisent en base, en cache une heure au plus (0178). */
export const revalidate = 3600;

export default function AssistancePage() {
  return (
    <ProductShell>
      <PageHero
        crumbs={[
          { name: 'Accueil', path: '/' },
          { name: c.crumb, path: '/assistance' },
        ]}
        eyebrow={c.eyebrow}
        title={c.h1}
        lede={c.lede}
        visual={<LinkExample />}
      >
        <div className="lp-actions">
          <a className="pk-btn pk-button-primary" href={betaSignupUrl('assistance_entete')}>
            {c.cta.label}
            <Icon name="ArrowRight" size={20} />
          </a>
        </div>
      </PageHero>

      <Band id="points">
        <div className="lp-split lp-split-center">
          <SectionHead
            id="points"
            eyebrow={c.points.eyebrow}
            title={c.points.title}
            lede={c.points.text}
          />
          <p className="pp-note" role="note">
            <Icon name="SealCheck" size={20} />
            <span>
              Les points autorisés sont publiés par l’organisation : tu les retrouves sur la page de
              ta course, gratuitement.
            </span>
          </p>
        </div>
      </Band>

      <Band id="rendez-vous" tone="surface">
        <SectionHead id="rendez-vous" eyebrow={c.meetings.eyebrow} title={c.meetings.title} />
        <FeatureCards
          columns={2}
          items={c.meetings.points.map((text, index) => ({
            icon: MEETING_ICONS[index] ?? 'Check',
            text,
          }))}
        />
      </Band>

      <Band id="lien" tone="ink">
        <div className="lp-split">
          <SectionHead
            id="lien"
            eyebrow={c.link.eyebrow}
            title={c.link.title}
            lede={c.link.text}
            onDark
          />
          <CheckList points={c.link.points} onDark />
        </div>
      </Band>

      <Band id="urgence">
        <div className="lp-split">
          <SectionHead
            id="urgence"
            eyebrow={c.emergency.eyebrow}
            title={c.emergency.title}
            lede={c.emergency.text}
          />
          <div className="lp-card pp-card-accent">
            <CheckList points={c.emergency.points} />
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
                <Link href="/preparation" className="pp-link">
                  Matériel et sacs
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
      </Band>

      <FaqBand entries={c.faq} tone="plain" />

      <RelatedGuides path="/assistance" />

      <ProductCta text={c.cta.text} label={c.cta.label} placement="assistance_bande" />
    </ProductShell>
  );
}
