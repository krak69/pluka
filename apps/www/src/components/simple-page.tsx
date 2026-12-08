import Link from 'next/link';
import type { ReactNode } from 'react';

import { SiteFooter } from '@/components/site-footer';
import * as home from '@/content/homepage';

/**
 * Cadre des pages secondaires de www (Contact, FAQ, À propos, pages à venir) :
 * le retour vers l'accueil, le texte, le pied de page de la homepage. Même
 * habillage que les pages légales (`lp-legal`).
 */
export function SimplePage({ children }: { readonly children: ReactNode }) {
  return (
    <div className="lp-shell">
      <main className="lp-main lp-legal">
        <p>
          <Link href="/">PLUKA</Link>
        </p>
        {children}
      </main>

      <SiteFooter
        layout="grid"
        tagline={home.footerTagline}
        columns={home.footerColumns}
        domain="pluka.run"
        disclaimer={home.footerDisclaimer}
      />
    </div>
  );
}

/**
 * Page annoncée par le pied de page mais encore sans contenu — 05_ROUTES_FLOWS
 * §12.9 (décision du 2026-12-08 : une page « bientôt » plutôt qu'une ancre sans
 * rapport). Non indexée : une page vide n'a rien à faire dans un moteur de
 * recherche. Elle n'annonce ni date ni contenu précis.
 */
export function ComingSoonPage({ title, lede }: { readonly title: string; readonly lede: string }) {
  return (
    <SimplePage>
      <h1>{title}</h1>
      <p>{lede}</p>
      <p>
        Cette page arrive bientôt. En attendant, découvrez <Link href="/">PLUKA</Link> ou posez vos
        questions sur la page <Link href="/contact">Contact</Link>.
      </p>
    </SimplePage>
  );
}

/** Une page non indexée, dont les liens restent suivis. */
export const NOINDEX = { index: false, follow: true } as const;
