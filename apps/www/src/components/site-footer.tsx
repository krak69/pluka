import { Logo } from '@pluka/ui';
import Link from 'next/link';

/**
 * Pied de page du site public.
 *
 * Server Component : aucun état. La marque à gauche, les colonnes de liens en
 * grille automatique, puis la ligne légale. La mention de périmètre (« PLUKA
 * n'est pas un plan d'entraînement ») n'apparaît que côté coureur.
 */

export type FooterColumn = {
  readonly title: string;
  readonly links: readonly { readonly label: string; readonly href: string }[];
};

type SiteFooterProps = {
  readonly tagline: string;
  readonly columns: readonly FooterColumn[];
  readonly domain: string;
  readonly disclaimer?: string;
};

export function SiteFooter({ tagline, columns, domain, disclaimer }: SiteFooterProps) {
  return (
    <footer className="lp-footer">
      <div className="lp-wrap">
        <div className="lp-footer-top">
          <div className="lp-footer-brand">
            {/* Répétition du logo de l'en-tête : décoratif (§101). */}
            <Logo height={26} decorative />
            <p className="lp-footer-tagline">{tagline}</p>
          </div>

          <div className="lp-footer-cols">
            {columns.map((column) => (
              <div key={column.title}>
                <p className="lp-footer-col-title">{column.title}</p>
                <ul className="lp-footer-list">
                  {column.links.map((link) => (
                    <li key={`${column.title}-${link.label}`}>
                      {link.href.startsWith('/') ? (
                        <Link href={link.href} className="lp-footer-link">
                          {link.label}
                        </Link>
                      ) : (
                        <a href={link.href} className="lp-footer-link">
                          {link.label}
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="lp-footer-legal">
          <span>© PLUKA · {domain}</span>
          {disclaimer === undefined ? null : <span>{disclaimer}</span>}
        </div>
      </div>
    </footer>
  );
}
