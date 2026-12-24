import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { PublishedGuideSummaryRecord } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import { GUIDES } from '@/content/guides';
import { revalidateAuthorized } from '@/lib/revalidate-auth';
import { isCodeGuideHidden, mergeSiteGuides } from '@/lib/site-guides';

/**
 * Guides administrables — 0178, décision du 2026-12-24. La lecture publique
 * (rien qu'un guide publié) est prouvée en base (pgTAP 143) ; ici, la fusion
 * des deux sources et la garde de la route de rafraîchissement.
 */

function row(
  partial: Partial<PublishedGuideSummaryRecord> & { slug: string },
): PublishedGuideSummaryRecord {
  return {
    source: 'editor',
    status: 'published',
    title: 'Un guide de l’administration',
    h1: 'Un guide de l’administration, le h1',
    description: 'Une description.',
    relatedLabel: null,
    relatedHref: null,
    reviewedOn: '2026-12-30',
    updatedAt: '2026-12-30T10:00:00Z',
    ...partial,
  };
}

describe('guides du site, toutes sources', () => {
  it('met en tête un guide de l’administration relu plus récemment', () => {
    const guides = mergeSiteGuides(GUIDES, [row({ slug: 'trail-court' })]);
    expect(guides[0]).toMatchObject({ slug: 'trail-court', source: 'editor', related: null });
    expect(guides.filter((guide) => guide.source === 'code')).toHaveLength(
      GUIDES.filter((guide) => guide.reviewedOn !== null).length,
    );
  });

  it('retire un guide du code dépublié depuis l’administration', () => {
    const rows = [row({ slug: 'sacs-ultra-trail', source: 'code', status: 'draft', title: null })];
    expect(mergeSiteGuides(GUIDES, rows).map((guide) => guide.slug)).not.toContain(
      'sacs-ultra-trail',
    );
    expect(isCodeGuideHidden('sacs-ultra-trail', rows)).toBe(true);
    expect(isCodeGuideHidden('nutrition-ultra-trail', rows)).toBe(false);
  });

  it('ignore un brouillon et une ligne incomplète, et ne double jamais un guide du code', () => {
    const rows = [
      row({ slug: 'brouillon', status: 'draft' }),
      row({ slug: 'sans-titre', title: null }),
      row({ slug: 'nutrition-ultra-trail' }),
    ];
    const slugs = mergeSiteGuides(GUIDES, rows).map((guide) => guide.slug);
    expect(slugs).not.toContain('brouillon');
    expect(slugs).not.toContain('sans-titre');
    expect(slugs.filter((slug) => slug === 'nutrition-ultra-trail')).toHaveLength(1);
  });

  it('la migration 0178 connaît chaque guide publié du code', () => {
    const sql = readFileSync(
      join(import.meta.dirname, '..', '..', '..', 'supabase', 'migrations', '0178_guides.sql'),
      'utf8',
    );
    for (const guide of GUIDES.filter((entry) => entry.reviewedOn !== null)) {
      expect(sql, guide.slug).toContain(`('${guide.slug}', 'code', 'published'`);
    }
  });
});

describe('rafraîchissement à la demande de l’administration', () => {
  const secret = 'x'.repeat(40);

  it('accepte le secret partagé', () => {
    expect(revalidateAuthorized(`Bearer ${secret}`, secret)).toBe(true);
  });

  it('refuse un autre secret, un en-tête absent ou un secret trop court', () => {
    expect(revalidateAuthorized('Bearer autre', secret)).toBe(false);
    expect(revalidateAuthorized(null, secret)).toBe(false);
    expect(revalidateAuthorized('Bearer court', 'court')).toBe(false);
    expect(revalidateAuthorized(`Bearer ${secret}`, undefined)).toBe(false);
  });
});
