import type { ReactNode } from 'react';

import { Breadcrumbs, type Crumb } from '@/components/breadcrumbs';
import { DetailsFaq } from '@/components/details-faq';
import type { FaqEntry } from '@/components/faq-list';
import { Icon, type IconName } from '@/components/icon';
import { RunnerHeader } from '@/components/page-headers';
import { SectionHead } from '@/components/section-head';
import { SiteFooter } from '@/components/site-footer';
import * as home from '@/content/homepage';

import '@/app/product-pages.css';

/**
 * Briques des pages secondaires (`/plan-de-course`, `/nutrition`, `/tarifs`,
 * `/guides`, l'exemple de brief) : la grammaire visuelle de la homepage —
 * bandes pleine largeur, relief topographique sur les bandes sombres,
 * cartes à filet — pour que ces pages en soient la suite, pas des annexes.
 */

/** Cadre coureur : l'en-tête et le pied de page de la homepage. */
export function ProductShell({ children }: { readonly children: ReactNode }) {
  return (
    <div className="lp-shell">
      <RunnerHeader />
      <main className="lp-main">{children}</main>
      <SiteFooter
        tagline={home.footerTagline}
        columns={home.footerColumns}
        domain="pluka.run"
        disclaimer={home.footerDisclaimer}
      />
    </div>
  );
}

/**
 * En-tête de page sur le relief sombre : fil d'Ariane, micro-label, h1,
 * chapeau, actions ; un visuel à droite quand la page en a un.
 */
export function PageHero({
  crumbs,
  eyebrow,
  title,
  lede,
  children,
  visual,
  tone = 'ink',
}: {
  readonly crumbs: readonly Crumb[];
  readonly eyebrow: string;
  readonly title: string;
  readonly lede?: string;
  /** Actions ou signature, sous le chapeau. */
  readonly children?: ReactNode;
  readonly visual?: ReactNode;
  /** Forêt pour les pages organisateurs, comme leur landing. */
  readonly tone?: 'ink' | 'forest';
}) {
  const band = tone === 'forest' ? 'lp-tone-forest lp-topo-glacier' : 'lp-tone-ink lp-topo-dark';
  return (
    <header className={`pp-hero ${band}`}>
      <div className="lp-wrap">
        <Breadcrumbs items={crumbs} onDark />
        <div className={visual === undefined ? 'pp-hero-grid pp-hero-solo' : 'pp-hero-grid'}>
          <div className="pp-hero-copy">
            <p className="pk-label lp-label-lichen">{eyebrow}</p>
            <h1 className="pp-h1">{title}</h1>
            {lede === undefined ? null : <p className="lp-lede">{lede}</p>}
            {children}
          </div>
          {visual === undefined ? null : <div className="pp-hero-visual">{visual}</div>}
        </div>
      </div>
    </header>
  );
}

const BAND_TONE = {
  plain: 'lp-section',
  surface: 'lp-section lp-tone-surface',
  ink: 'lp-section lp-tone-ink lp-topo-dark',
  forest: 'lp-section lp-tone-forest lp-topo-glacier',
} as const;

/** Une section pleine largeur ; les bandes alternent leurs fonds. */
export function Band({
  id,
  tone = 'plain',
  narrow = false,
  label,
  children,
}: {
  /** L'`id` du titre de la section, qui la nomme. */
  readonly id?: string;
  readonly tone?: keyof typeof BAND_TONE;
  readonly narrow?: boolean;
  /** Nom accessible quand la section n'a pas de titre visible. */
  readonly label?: string;
  readonly children: ReactNode;
}) {
  return (
    <section
      className={BAND_TONE[tone]}
      {...(id === undefined ? {} : { 'aria-labelledby': id })}
      {...(label === undefined ? {} : { 'aria-label': label })}
    >
      <div className={narrow ? 'lp-wrap lp-narrow' : 'lp-wrap'}>{children}</div>
    </section>
  );
}

export { SectionHead };

/** Cartes à icône : un point par carte, pour les listes qui comptent. */
export function FeatureCards({
  items,
  columns = 2,
}: {
  readonly items: readonly { readonly icon: IconName; readonly text: string }[];
  readonly columns?: 1 | 2 | 3 | 4;
}) {
  return (
    <ul
      className={
        columns === 1 ? 'pp-features pp-features-stack' : `lp-grid-${String(columns)} pp-features`
      }
    >
      {items.map((item) => (
        <li key={item.text} className="lp-card pp-feature">
          <span className="pp-feature-icon" aria-hidden="true">
            <Icon name={item.icon} size={22} />
          </span>
          <span className="pp-feature-text">{item.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Liste cochée, la même que la homepage. */
export function CheckList({
  points,
  onDark = false,
}: {
  readonly points: readonly string[];
  readonly onDark?: boolean;
}) {
  return (
    <ul className={onDark ? 'lp-checks lp-checks-dark' : 'lp-checks'}>
      {points.map((point) => (
        <li key={point}>
          <Icon name="Check" size={17} className={onDark ? 'lp-ico-lichen' : 'lp-ico-forest'} />
          {point}
        </li>
      ))}
    </ul>
  );
}

/** Bande des questions fréquentes : réponses dans le HTML, sans JavaScript. */
export function FaqBand({
  entries,
  tone = 'surface',
}: {
  readonly entries: readonly FaqEntry[];
  readonly tone?: 'plain' | 'surface';
}) {
  return (
    <Band id="questions" tone={tone} narrow>
      <h2 id="questions" className="lp-h2 lp-faq-title">
        Questions fréquentes
      </h2>
      <DetailsFaq entries={entries} />
    </Band>
  );
}

/** Bande finale sur le relief : l'inscription à la bêta. */
export function ProductCta({
  text,
  label,
  placement,
  lede = home.beta.lede,
}: {
  readonly text: string;
  readonly label: string;
  /** `utm_content` du lien, pour savoir d'où vient l'inscription. */
  readonly placement: string;
  readonly lede?: string;
}) {
  return (
    <section className="lp-section lp-tone-ink lp-topo-dark" aria-labelledby="rejoindre">
      <div className="lp-wrap lp-final">
        <p className="pk-label lp-label-lichen">{home.beta.eyebrow}</p>
        <h2 id="rejoindre" className="lp-h2">
          {text}
        </h2>
        <p className="lp-lede">{lede}</p>
        <div className="lp-actions lp-actions-center">
          <a className="pk-btn pk-button-primary" href={home.betaSignupUrl(placement)}>
            {label}
            <Icon name="ArrowRight" size={20} />
          </a>
        </div>
      </div>
    </section>
  );
}
