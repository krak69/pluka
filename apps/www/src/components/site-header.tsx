'use client';

import {
  ArrowRightIcon,
  FlagBannerIcon,
  ListIcon,
  SneakerMoveIcon,
  XIcon,
} from '@phosphor-icons/react/ssr';
import { Logo } from '@pluka/ui';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect, useId, useState } from 'react';
import type { UmamiAttributes } from '@/lib/umami';

/**
 * En-tête du site public — 06_DESIGN_SYSTEM §77 : léger, peu d'entrées, un
 * seul CTA.
 *
 * Deux étages : le bandeau « Je suis » (commutateur d'audience de la Charte)
 * puis la barre — logo, navigation, connexion, CTA. Sous 1000 px la
 * navigation passe dans un menu replié.
 *
 * Client Component pour le seul état du menu. Il se referme au clic sur une
 * entrée, sur Échap, et quand la fenêtre repasse au-dessus du seuil : sinon un
 * menu ouvert sur mobile resterait affiché sous une navigation déjà visible.
 */

export type NavLink = { readonly label: string; readonly href: string };

type Audience = 'coureur' | 'organisateur';

type SiteHeaderProps = {
  /** Audience de la page courante — onglet actif du bandeau. */
  readonly audience: Audience;
  /** Accroche du bandeau sombre, masquée sur petit écran. */
  readonly claim: string;
  /** Entrées de navigation, dans l'ordre de la page. */
  readonly links: readonly NavLink[];
  /** Action principale de l'en-tête. */
  readonly action: {
    readonly label: string;
    readonly href: string;
    /** Événement Umami du bouton, s'il en porte un. */
    readonly tracking?: UmamiAttributes;
  };
  /** Lien vers l'application. */
  /** Absent tant que l'app n'est pas ouverte au public (bêta de janvier 2027). */
  readonly login?: { readonly label: string; readonly href: string };
  /** Renvoi vers l'autre audience, repris dans le menu replié. */
  readonly cross: { readonly href: string; readonly title: string; readonly text: string };
};

/** Même seuil que `landing.css` (`.lp-nav`). */
const MENU_BREAKPOINT = '(width > 1000px)';

export function SiteHeader({ audience, claim, links, action, login, cross }: SiteHeaderProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  // Une entrée qui mène à une page (`/tarifs`) est marquée quand on y est.
  const pathname = usePathname();
  const current = (href: string) => (href === pathname ? 'page' : undefined);
  const menuId = useId();
  const closeMenu = () => setMenuOpen(false);

  useEffect(() => {
    if (!menuOpen) return undefined;

    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    const wide = window.matchMedia(MENU_BREAKPOINT);
    const onWide = () => {
      if (wide.matches) setMenuOpen(false);
    };

    window.addEventListener('keydown', onKey);
    wide.addEventListener('change', onWide);

    return () => {
      window.removeEventListener('keydown', onKey);
      wide.removeEventListener('change', onWide);
    };
  }, [menuOpen]);

  const CrossIcon = audience === 'coureur' ? FlagBannerIcon : SneakerMoveIcon;
  const homeHref = audience === 'coureur' ? '/' : '/organisateurs';

  return (
    <header className="lp-header">
      <div className="lp-strip">
        <div className="lp-wrap lp-strip-inner">
          <span className="lp-strip-claim">{claim}</span>

          <nav className="lp-audience" aria-label="Choisir votre espace">
            <span className="lp-audience-intro">Je suis</span>
            <AudienceLink current={audience === 'coureur'} href="/">
              <SneakerMoveIcon size={14} aria-hidden="true" />
              Coureur
            </AudienceLink>
            <AudienceLink current={audience === 'organisateur'} href="/organisateurs">
              <FlagBannerIcon size={14} aria-hidden="true" />
              Organisateur
            </AudienceLink>
          </nav>
        </div>
      </div>

      <div className="lp-wrap lp-topbar">
        <Link href={homeHref} className="lp-logo" aria-label="PLUKA, accueil">
          <Logo height={26} decorative />
        </Link>

        <nav aria-label="Navigation principale" className="lp-nav">
          {links.map((link) => (
            <a
              key={link.href}
              href={link.href}
              className="lp-navlink"
              aria-current={current(link.href)}
            >
              {link.label}
            </a>
          ))}
        </nav>

        <div className="lp-topbar-actions">
          {login === undefined ? null : (
            <a className="lp-navlink lp-login" href={login.href}>
              {login.label}
            </a>
          )}

          <a
            className="pk-btn pk-button-primary lp-btn-compact"
            href={action.href}
            {...action.tracking}
          >
            {action.label}
          </a>

          <button
            type="button"
            className="lp-burger"
            aria-expanded={menuOpen}
            aria-controls={menuId}
            aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <XIcon size={22} /> : <ListIcon size={22} />}
          </button>
        </div>
      </div>

      <div id={menuId} className="lp-menu" hidden={!menuOpen}>
        <div className="lp-wrap">
          <nav aria-label="Navigation de la page">
            {links.map((link) => (
              <a
                key={link.href}
                href={link.href}
                onClick={closeMenu}
                className="lp-menu-link"
                aria-current={current(link.href)}
              >
                {link.label}
              </a>
            ))}
            {login === undefined ? null : (
              <a href={login.href} className="lp-menu-link lp-menu-login">
                {login.label}
              </a>
            )}
          </nav>

          {/* Sous 480 px, le CTA de la barre passe ici, faute de place. */}
          <a
            className="pk-btn pk-button-primary lp-btn-block lp-menu-cta"
            href={action.href}
            onClick={closeMenu}
            {...action.tracking}
          >
            {action.label}
          </a>

          <Link href={cross.href} onClick={closeMenu} className="lp-menu-cross">
            <CrossIcon size={20} aria-hidden="true" />
            <span className="lp-grow">
              <span className="lp-menu-cross-title">{cross.title}</span>
              <span className="lp-menu-cross-text">{cross.text}</span>
            </span>
            <ArrowRightIcon size={17} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}

function AudienceLink({
  current,
  href,
  children,
}: {
  readonly current: boolean;
  readonly href: string;
  readonly children: ReactNode;
}) {
  return current ? (
    <span aria-current="page" className="lp-aud lp-aud-on">
      {children}
    </span>
  ) : (
    <Link href={href} className="lp-aud">
      {children}
    </Link>
  );
}
