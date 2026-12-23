import type { ReactNode } from 'react';

import { RunnerHeader } from '@/components/page-headers';
import { SiteFooter } from '@/components/site-footer';
import * as home from '@/content/homepage';

/**
 * Cadre des pages produit coureur (`/plan-de-course`, `/nutrition`,
 * `/tarifs`) : l'en-tête et le pied de page de la homepage, la colonne de
 * lecture des pages de course (`rp-page`, dans `race-page.css`).
 */
export function ProductShell({
  children,
  wide = false,
}: {
  readonly children: ReactNode;
  /** Colonne élargie, pour les trois cartes de `/tarifs`. */
  readonly wide?: boolean;
}) {
  return (
    <div className="lp-shell">
      <RunnerHeader />
      <main className={wide ? 'lp-main rp-page rp-page-wide' : 'lp-main rp-page'}>{children}</main>
      <SiteFooter
        tagline={home.footerTagline}
        columns={home.footerColumns}
        domain="pluka.run"
        disclaimer={home.footerDisclaimer}
      />
    </div>
  );
}

/** Bande d'appel à l'action en bas de page : l'inscription à la bêta. */
export function ProductCta({
  text,
  label,
  placement,
}: {
  readonly text: string;
  readonly label: string;
  /** `utm_content` du lien, pour savoir d'où vient l'inscription. */
  readonly placement: string;
}) {
  return (
    <aside className="rp-cta" aria-label="Rejoindre la bêta">
      <p className="rp-cta-text">{text}</p>
      <a className="pk-btn pk-button-primary" href={home.betaSignupUrl(placement)}>
        {label}
      </a>
    </aside>
  );
}
