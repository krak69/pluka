import type { Metadata } from 'next';
import Link from 'next/link';

import { Breadcrumbs } from '@/components/breadcrumbs';
import { ProductShell } from '@/components/product-page';
import { guidePath, publishedGuides } from '@/content/guides';
import { formatDay } from '@/lib/race-page';

import '../race-page.css';

/**
 * Liste des guides — brief SEO du 2026-12-22, §2 et §6 (lot 5).
 *
 * Seuls les guides relus y figurent. Tant qu'il n'y en a aucun, la page dit
 * que les premiers arrivent, reste `noindex` et hors du sitemap, et aucun lien
 * du site n'y mène (brief §7.3 : aucun lien vers une page vide).
 */

const TITLE = 'Guides pour préparer sa course de trail – PLUKA';
const DESCRIPTION =
  'Temps de passage, barrières horaires, nutrition, assistance, sacs : des guides pratiques, avec des exemples chiffrés, pour préparer ta course de trail ou d’ultra-trail.';

export function generateMetadata(): Metadata {
  const empty = publishedGuides().length === 0;
  return {
    title: { absolute: TITLE },
    description: DESCRIPTION,
    alternates: { canonical: '/guides' },
    robots: empty ? { index: false, follow: true } : undefined,
    openGraph: { title: TITLE, description: DESCRIPTION, url: '/guides', type: 'website' },
  };
}

export default function GuidesPage() {
  const guides = publishedGuides();

  return (
    <ProductShell>
      <Breadcrumbs
        items={[
          { name: 'Accueil', path: '/' },
          { name: 'Guides', path: '/guides' },
        ]}
      />

      <header className="rp-header">
        <p className="pk-label lp-label-forest">Guides</p>
        <h1 className="rp-h1">Guides pour préparer sa course de trail</h1>
        <p className="rp-lede">
          Des méthodes concrètes, chacune avec un exemple chiffré complet, pour préparer la course
          que tu vas courir.
        </p>
      </header>

      {guides.length === 0 ? (
        <p className="rp-p">Les premiers guides arrivent bientôt.</p>
      ) : (
        <section className="rp-section" aria-label="Les guides">
          <ul className="rp-events">
            {guides.map((guide) => (
              <li key={guide.slug} className="rp-event">
                <Link href={guidePath(guide)} className="rp-event-name">
                  {guide.h1}
                </Link>
                <p className="rp-p">{guide.description}</p>
                {guide.reviewedOn === null ? null : (
                  <p className="rp-checked">Mis à jour le {formatDay(guide.reviewedOn)}</p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </ProductShell>
  );
}
