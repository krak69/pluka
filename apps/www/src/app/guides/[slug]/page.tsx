import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ComponentType } from 'react';

import { Icon } from '@/components/icon';
import { Band, PageHero, ProductCta, ProductShell } from '@/components/product-page';
import { type Guide, GUIDES, findGuide, guidePath, isPublished } from '@/content/guides';
import { publicEnv } from '@/lib/env';
import { formatDay } from '@/lib/race-page';

import '../../race-page.css';

/**
 * Un guide — brief SEO du 2026-12-22, §6 et lot 5.
 *
 * Texte en MDX, rendu au build. Un guide non relu est `noindex` et porte un
 * bandeau « brouillon » : son adresse sert à la relecture de Clément.
 * Signature PLUKA, date « Mis à jour le », données structurées `Article`.
 */

type Params = { readonly slug: string };

/** Chaque guide et son texte ; un import statique par fichier, vérifié au build. */
const BODIES: Record<string, () => Promise<{ default: ComponentType }>> = {
  'temps-de-passage-trail': () => import('@/content/guides/temps-de-passage-trail.mdx'),
  'sacs-ultra-trail': () => import('@/content/guides/sacs-ultra-trail.mdx'),
  'barrieres-horaires-trail': () => import('@/content/guides/barrieres-horaires-trail.mdx'),
  'assistance-ultra-trail': () => import('@/content/guides/assistance-ultra-trail.mdx'),
  'nutrition-ultra-trail': () => import('@/content/guides/nutrition-ultra-trail.mdx'),
};

export const dynamicParams = false;

export function generateStaticParams(): Params[] {
  return GUIDES.map((guide) => ({ slug: guide.slug }));
}

async function guideOf(params: Promise<Params>): Promise<Guide> {
  const { slug } = await params;
  const guide = findGuide(slug);
  if (guide === undefined) notFound();
  return guide;
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<Params>;
}): Promise<Metadata> {
  const guide = await guideOf(params);
  return {
    title: { absolute: guide.title },
    description: guide.description,
    alternates: { canonical: guidePath(guide) },
    robots: isPublished(guide) ? undefined : { index: false, follow: false },
    openGraph: {
      title: guide.title,
      description: guide.description,
      url: guidePath(guide),
      type: 'article',
    },
  };
}

function articleJsonLd(guide: Guide): string {
  const site = publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  const pluka = { '@type': 'Organization', name: 'PLUKA', url: `${site}/` };
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: guide.h1,
    description: guide.description,
    inLanguage: 'fr',
    mainEntityOfPage: `${site}${guidePath(guide)}`,
    ...(guide.reviewedOn === null ? {} : { dateModified: guide.reviewedOn }),
    author: pluka,
    publisher: pluka,
  }).replace(/</g, '\\u003c');
}

export default async function GuidePage({ params }: { readonly params: Promise<Params> }) {
  const guide = await guideOf(params);
  const load = BODIES[guide.slug];
  if (load === undefined) throw new Error(`Texte du guide introuvable : ${guide.slug}`);
  const { default: Body } = await load();

  return (
    <ProductShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: articleJsonLd(guide) }}
      />
      <article>
        <PageHero
          crumbs={[
            { name: 'Accueil', path: '/' },
            { name: 'Guides', path: '/guides' },
            { name: guide.h1, path: guidePath(guide) },
          ]}
          eyebrow="Guide"
          title={guide.h1.replace(' :', '\u00a0:')}
          lede={guide.description}
        >
          <p className="pp-signature">
            {guide.reviewedOn === null
              ? 'PLUKA · brouillon'
              : `PLUKA · Mis à jour le ${formatDay(guide.reviewedOn)}`}
          </p>
        </PageHero>

        {isPublished(guide) ? null : (
          <div className="lp-wrap lp-narrow">
            <p className="rp-warning" role="note">
              Brouillon en relecture : ce guide n’est pas encore publié ni indexé.
            </p>
          </div>
        )}

        <div className="lp-section">
          <div className="lp-wrap lp-narrow">
            <div className="rp-section pp-article">
              <Body />
            </div>
          </div>
        </div>
      </article>

      <Band label="Pour aller plus loin" tone="surface" narrow>
        <ul className="pp-links pp-links-flush">
          <li>
            <Link href={guide.related.href} className="pp-link">
              {guide.related.label}
              <Icon name="ArrowRight" size={18} />
            </Link>
          </li>
          <li>
            <Link href="/guides" className="pp-link">
              Tous les guides
              <Icon name="ArrowRight" size={18} />
            </Link>
          </li>
        </ul>
      </Band>

      <ProductCta
        text="Prépare ta prochaine course avec PLUKA."
        label="Devenir bêta-testeur"
        placement={`guide_${guide.slug.replace(/-/g, '_')}`}
      />
    </ProductShell>
  );
}
