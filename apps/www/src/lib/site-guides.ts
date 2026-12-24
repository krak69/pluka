import { publishedGuidesRepository, type PublishedGuideSummaryRecord } from '@pluka/db';
import {
  getPublishedGuide,
  listPublishedGuides,
  type PublishedEditorGuide,
  type PublishedGuidesContext,
} from '@pluka/domain';
import { unstable_cache } from 'next/cache';

import { GUIDES, type Guide } from '@/content/guides';
import { publicWriteClient } from '@/lib/public-db';

/**
 * Les guides du site : ceux du code et ceux de l'administration (0178,
 * 01_ARCHITECTURE §4.1, décision du 2026-12-24).
 *
 * La lecture est mise en cache sous l'étiquette `guides`, une heure au plus ;
 * l'administration la rafraîchit à chaque publication
 * (`/api/guides/revalidate`). Une lecture qui échoue lève : la page déjà en
 * cache reste servie, rien n'est inventé.
 */

export const GUIDES_CACHE_TAG = 'guides';
const ONE_HOUR = 3600;

/** Un guide tel que le site le liste, quelle que soit sa source. */
export interface SiteGuide {
  readonly slug: string;
  readonly source: 'code' | 'editor';
  readonly title: string;
  readonly h1: string;
  readonly description: string;
  readonly reviewedOn: string;
  readonly related: { readonly label: string; readonly href: string } | null;
}

/**
 * Pur : les guides du code relus et non dépubliés par l'administration, puis
 * ceux de l'administration publiés, du plus récemment relu au plus ancien. À
 * date égale, l'ordre d'entrée tient (le code d'abord, dans son ordre).
 */
export function mergeSiteGuides(
  code: readonly Guide[],
  rows: readonly PublishedGuideSummaryRecord[],
): SiteGuide[] {
  const hidden = new Set(
    rows
      .filter((row) => row.source === 'code' && row.status !== 'published')
      .map((row) => row.slug),
  );
  const codeSlugs = new Set(code.map((guide) => guide.slug));

  const fromCode: SiteGuide[] = code
    .filter((guide) => guide.reviewedOn !== null && !hidden.has(guide.slug))
    .map((guide) => ({
      slug: guide.slug,
      source: 'code',
      title: guide.title,
      h1: guide.h1,
      description: guide.description,
      reviewedOn: guide.reviewedOn ?? '',
      related: guide.related,
    }));

  const fromEditor: SiteGuide[] = rows.flatMap((row) =>
    row.source === 'editor' &&
    row.status === 'published' &&
    !codeSlugs.has(row.slug) &&
    row.title !== null &&
    row.h1 !== null &&
    row.description !== null &&
    row.reviewedOn !== null
      ? [
          {
            slug: row.slug,
            source: 'editor' as const,
            title: row.title,
            h1: row.h1,
            description: row.description,
            reviewedOn: row.reviewedOn,
            related:
              row.relatedLabel !== null && row.relatedHref !== null
                ? { label: row.relatedLabel, href: row.relatedHref }
                : null,
          },
        ]
      : [],
  );

  return [...fromCode, ...fromEditor].sort((left, right) =>
    right.reviewedOn.localeCompare(left.reviewedOn),
  );
}

/** Pur : un guide du code dépublié depuis l'administration. */
export function isCodeGuideHidden(
  slug: string,
  rows: readonly PublishedGuideSummaryRecord[],
): boolean {
  return rows.some(
    (row) => row.slug === slug && row.source === 'code' && row.status !== 'published',
  );
}

function context(): PublishedGuidesContext {
  return {
    repositories: { publishedGuides: publishedGuidesRepository({ client: publicWriteClient() }) },
  };
}

const readRows = unstable_cache(
  async (): Promise<readonly PublishedGuideSummaryRecord[]> => listPublishedGuides(context()),
  ['site-guides-rows'],
  { tags: [GUIDES_CACHE_TAG], revalidate: ONE_HOUR },
);

const readEditorGuide = unstable_cache(
  async (slug: string): Promise<PublishedEditorGuide | null> => getPublishedGuide(context(), slug),
  ['site-guides-editor'],
  { tags: [GUIDES_CACHE_TAG], revalidate: ONE_HOUR },
);

export async function guideRows(): Promise<readonly PublishedGuideSummaryRecord[]> {
  return readRows();
}

/** Les guides publiés, toutes sources. */
export async function siteGuides(): Promise<SiteGuide[]> {
  return mergeSiteGuides(GUIDES, await readRows());
}

/** Un guide de l'administration publié, ou `null`. */
export async function editorGuide(slug: string): Promise<PublishedEditorGuide | null> {
  return readEditorGuide(slug);
}
