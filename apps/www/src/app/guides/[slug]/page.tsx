import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ComponentType, ReactNode } from 'react';

import { guideOutline, guideReadingMinutes, type PublishedEditorGuide } from '@pluka/domain';

import { GuideBody, GuideToc } from '@/components/guides/guide-body';
import { Icon } from '@/components/icon';
import { Band, PageHero, ProductCta, ProductShell } from '@/components/product-page';
import { type Guide, GUIDES, findGuide, guidePath, isPublished } from '@/content/guides';
import { publicEnv } from '@/lib/env';
import { formatDay } from '@/lib/race-page';
import { editorGuide, guideRows, isCodeGuideHidden, siteGuides } from '@/lib/site-guides';

import '../../race-page.css';

/**
 * Un guide — brief SEO du 2026-12-22, §6 et lot 5 ; guides de
 * l'administration depuis 0178 (décision du 2026-12-24).
 *
 * Deux sources :
 *
 * - le code : texte en MDX, rendu au build. Un guide non relu est `noindex`
 *   et porte un bandeau « brouillon » : son adresse sert à la relecture.
 *   Dépublié depuis l'administration, il n'existe plus (404) ;
 * - l'administration : texte structuré, lu en base et mis en cache. Seul un
 *   guide publié existe pour le site ; un brouillon reste dans l'admin.
 *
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

/** Un guide publié après le build se rend à la première visite, puis reste en cache. */
export const dynamicParams = true;
export const revalidate = 3600;

export async function generateStaticParams(): Promise<Params[]> {
  const fromEditor = (await siteGuides()).filter((guide) => guide.source === 'editor');
  return [...GUIDES, ...fromEditor].map((guide) => ({ slug: guide.slug }));
}

type Resolved =
  | { readonly kind: 'code'; readonly guide: Guide }
  | { readonly kind: 'editor'; readonly guide: PublishedEditorGuide };

async function guideOf(params: Promise<Params>): Promise<Resolved> {
  const { slug } = await params;
  const code = findGuide(slug);
  if (code !== undefined) {
    if (isCodeGuideHidden(slug, await guideRows())) notFound();
    return { kind: 'code', guide: code };
  }
  const fromEditor = await editorGuide(slug);
  if (fromEditor === null) notFound();
  return { kind: 'editor', guide: fromEditor };
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<Params>;
}): Promise<Metadata> {
  const resolved = await guideOf(params);
  const { guide } = resolved;
  const indexable = resolved.kind === 'editor' || isPublished(resolved.guide);
  return {
    title: { absolute: guide.title },
    description: guide.description,
    alternates: { canonical: guidePath(guide) },
    robots: indexable ? undefined : { index: false, follow: false },
    openGraph: {
      title: guide.title,
      description: guide.description,
      url: guidePath(guide),
      type: 'article',
      ...(resolved.kind === 'editor'
        ? { publishedTime: resolved.guide.firstPublishedAt, modifiedTime: resolved.guide.updatedAt }
        : {}),
    },
  };
}

function articleJsonLd(resolved: Resolved): string {
  const { guide } = resolved;
  const site = publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  const pluka = { '@type': 'Organization', name: 'PLUKA', url: `${site}/` };
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: guide.h1,
    description: guide.description,
    inLanguage: 'fr',
    mainEntityOfPage: `${site}${guidePath(guide)}`,
    ...(resolved.kind === 'editor'
      ? { datePublished: resolved.guide.firstPublishedAt, dateModified: resolved.guide.updatedAt }
      : guide.reviewedOn === null
        ? {}
        : { dateModified: guide.reviewedOn }),
    author: pluka,
    publisher: pluka,
  }).replace(/</g, '\\u003c');
}

export default async function GuidePage({ params }: { readonly params: Promise<Params> }) {
  const resolved = await guideOf(params);
  const { guide } = resolved;
  let body: ReactNode;
  let signature: string;
  if (resolved.kind === 'code') {
    const load = BODIES[guide.slug];
    if (load === undefined) throw new Error(`Texte du guide introuvable : ${guide.slug}`);
    const { default: Body } = await load();
    body = <Body />;
    signature =
      resolved.guide.reviewedOn === null
        ? 'PLUKA · brouillon'
        : `PLUKA · Mis à jour le ${formatDay(resolved.guide.reviewedOn)}`;
  } else {
    const outline = guideOutline(resolved.guide.body);
    body = (
      <>
        <GuideToc outline={outline} />
        <GuideBody body={resolved.guide.body} outline={outline} />
      </>
    );
    signature = `PLUKA · Mis à jour le ${formatDay(resolved.guide.reviewedOn)} · ${guideReadingMinutes(resolved.guide.body)} min de lecture`;
  }
  const draft = resolved.kind === 'code' && !isPublished(resolved.guide);

  return (
    <ProductShell>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: articleJsonLd(resolved) }}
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
          <p className="pp-signature">{signature}</p>
        </PageHero>

        {!draft ? null : (
          <div className="lp-wrap lp-narrow">
            <p className="rp-warning" role="note">
              Brouillon en relecture : ce guide n’est pas encore publié ni indexé.
            </p>
          </div>
        )}

        <div className="lp-section">
          <div className="lp-wrap lp-narrow">
            <div className="rp-section pp-article">{body}</div>
          </div>
        </div>
      </article>

      <Band label="Pour aller plus loin" tone="surface" narrow>
        <ul className="pp-links pp-links-flush">
          {guide.related === null ? null : (
            <li>
              <Link href={guide.related.href} className="pp-link">
                {guide.related.label}
                <Icon name="ArrowRight" size={18} />
              </Link>
            </li>
          )}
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
