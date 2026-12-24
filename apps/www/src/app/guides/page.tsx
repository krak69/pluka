import type { Metadata } from 'next';
import { GuideCards } from '@/components/guide-cards';
import { Band, PageHero, ProductCta, ProductShell } from '@/components/product-page';
import { siteGuides } from '@/lib/site-guides';

import '../race-page.css';

/** Les guides se lisent en base, en cache une heure au plus (0178). */
export const revalidate = 3600;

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

export async function generateMetadata(): Promise<Metadata> {
  const empty = (await siteGuides()).length === 0;
  return {
    title: { absolute: TITLE },
    description: DESCRIPTION,
    alternates: { canonical: '/guides' },
    robots: empty ? { index: false, follow: true } : undefined,
    openGraph: { title: TITLE, description: DESCRIPTION, url: '/guides', type: 'website' },
  };
}

export default async function GuidesPage() {
  const guides = await siteGuides();

  return (
    <ProductShell>
      <PageHero
        crumbs={[
          { name: 'Accueil', path: '/' },
          { name: 'Guides', path: '/guides' },
        ]}
        eyebrow="Guides"
        title="Guides pour préparer sa course de trail"
        lede="Des méthodes concrètes, chacune avec un exemple chiffré complet, pour préparer la course que tu vas courir."
      />

      <Band label="Les guides">
        {guides.length === 0 ? (
          <p className="lp-lede">Les premiers guides arrivent bientôt.</p>
        ) : (
          <GuideCards guides={guides} headingLevel="h2" />
        )}
      </Band>

      <ProductCta
        text="Prépare ta prochaine course avec PLUKA."
        label="Devenir bêta-testeur"
        placement="guides_bande"
      />
    </ProductShell>
  );
}
