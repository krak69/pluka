import {
  DbError,
  type AdminGuidesRepository,
  type PublishedGuidesRepository,
  type SaveGuideInput,
} from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  DomainError,
  deleteGuide,
  getPublishedGuide,
  guideOutline,
  guideReadingMinutes,
  guideSeoChecks,
  saveGuide,
  type AdminGuidesContext,
  type GuideBody,
} from '../src/index.js';

/**
 * Guides administrables — migration 0178. La garde, le slug figé et le
 * journal sont prouvés en base (pgTAP 143) ; ici, la liste blanche du texte,
 * les images, les conseils de référencement et la traduction des refus.
 */

const IMAGE = 'http://127.0.0.1:54321/storage/v1/object/public/guide-images/0b9c.webp';

const BODY: GuideBody = {
  type: 'doc',
  content: [
    { type: 'paragraph', content: [{ type: 'text', text: 'Intro. '.repeat(30) }] },
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Les glucides' }] },
    {
      type: 'paragraph',
      content: [
        { type: 'text', text: 'Voir ' },
        { type: 'text', text: 'la page', marks: [{ type: 'link', attrs: { href: '/nutrition' } }] },
      ],
    },
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Les glucides' }] },
    {
      type: 'callout',
      attrs: { tone: 'warning', title: 'Attention' },
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Boire.' }] }],
    },
    { type: 'image', attrs: { src: IMAGE, alt: 'Un coureur au ravitaillement' } },
  ],
};

function fakeRepo(saved: SaveGuideInput[] = []): AdminGuidesRepository {
  return {
    list: async () => [],
    get: async () => {
      throw new DbError({ code: 'not_found', operation: 'admin_get_guide', message: 'x' });
    },
    save: async (input) => {
      saved.push(input);
      return '00000000-0000-4000-8000-000000000001';
    },
    setStatus: async () => 'slug',
    remove: async () => {
      throw new DbError({ code: 'invalid_state', operation: 'admin_delete_guide', message: 'x' });
    },
    uploadImage: async () => IMAGE,
  };
}

function context(repo: AdminGuidesRepository): AdminGuidesContext {
  return {
    repositories: { guides: repo },
    actor: { userId: '00000000-0000-4000-8000-000000000009' },
  };
}

const VALID = {
  guideId: null,
  slug: 'nutrition-trail-court',
  title: 'Nutrition sur un trail court',
  h1: 'Que manger sur un trail court ?',
  description:
    'Combien de glucides et de boisson sur un trail de moins de trois heures, et comment s’organiser.',
  body: BODY,
  relatedLabel: 'La nutrition avec PLUKA',
  relatedHref: '/nutrition',
};

describe('enregistrer un guide', () => {
  it('accepte un guide complet et transmet le texte validé', async () => {
    const saved: SaveGuideInput[] = [];
    await expect(saveGuide(context(fakeRepo(saved)), VALID)).resolves.toEqual({
      guideId: '00000000-0000-4000-8000-000000000001',
    });
    expect(saved[0]?.body).toEqual(BODY);
  });

  it('retire les attributs inconnus et refuse les nœuds hors liste blanche', async () => {
    const saved: SaveGuideInput[] = [];
    const body = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { onclick: 'alert(1)' },
          content: [{ type: 'text', text: 'ok' }],
        },
      ],
    };
    await saveGuide(context(fakeRepo(saved)), { ...VALID, body });
    expect(saved[0]?.body).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'ok' }] }],
    });

    await expect(
      saveGuide(context(fakeRepo()), {
        ...VALID,
        body: { type: 'doc', content: [{ type: 'codeBlock', content: [] }] },
      }),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('refuse un titre de niveau 1, un lien javascript: et une image sans texte alternatif', async () => {
    const bodies = [
      { type: 'doc', content: [{ type: 'heading', attrs: { level: 1 }, content: [] }] },
      {
        type: 'doc',
        content: [
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'x',
                marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }],
              },
            ],
          },
        ],
      },
      { type: 'doc', content: [{ type: 'image', attrs: { src: IMAGE, alt: '' } }] },
    ];
    for (const body of bodies) {
      await expect(saveGuide(context(fakeRepo()), { ...VALID, body })).rejects.toMatchObject({
        code: 'validation',
      });
    }
  });

  it('refuse une image d’un autre site', async () => {
    const body = {
      type: 'doc',
      content: [{ type: 'image', attrs: { src: 'https://ailleurs.test/a.png', alt: 'Une image' } }],
    };
    await expect(saveGuide(context(fakeRepo()), { ...VALID, body })).rejects.toMatchObject({
      code: 'validation',
    });
  });

  it('refuse une adresse mal formée et une page liée sans libellé', async () => {
    await expect(
      saveGuide(context(fakeRepo()), { ...VALID, slug: 'Mon Guide' }),
    ).rejects.toMatchObject({
      code: 'validation',
    });
    await expect(
      saveGuide(context(fakeRepo()), { ...VALID, relatedLabel: '' }),
    ).rejects.toMatchObject({
      code: 'validation',
    });
  });

  it('traduit une adresse prise en conflit', async () => {
    const repo = {
      ...fakeRepo(),
      save: async () => {
        throw new DbError({ code: 'conflict', operation: 'admin_save_guide', message: 'x' });
      },
    };
    await expect(saveGuide(context(repo), VALID)).rejects.toMatchObject({ code: 'conflict' });
  });

  it('traduit le refus de supprimer un guide publié', async () => {
    await expect(
      deleteGuide(context(fakeRepo()), { guideId: '00000000-0000-4000-8000-000000000001' }),
    ).rejects.toMatchObject({ code: 'invalid_state' });
  });
});

describe('lecture du texte', () => {
  it('donne des ancres uniques aux titres', () => {
    expect(guideOutline(BODY).map((entry) => entry.anchor)).toEqual([
      'les-glucides',
      'les-glucides-2',
    ]);
  });

  it('compte au moins une minute de lecture', () => {
    expect(guideReadingMinutes(BODY)).toBe(1);
  });

  it('donne des conseils de référencement, sans bloquer', () => {
    const checks = guideSeoChecks({ ...VALID, body: BODY });
    const byKey = Object.fromEntries(checks.map((check) => [check.key, check.level]));
    expect(byKey).toMatchObject({
      title_length: 'advice',
      answer_first: 'ok',
      sections: 'ok',
      internal_links: 'ok',
      related_page: 'ok',
      images_alt: 'ok',
      length: 'advice',
    });
  });
});

describe('lecture du site', () => {
  const published: PublishedGuidesRepository = {
    list: async () => [],
    get: async (slug) =>
      slug === 'casse'
        ? {
            slug,
            title: 't',
            h1: 'h',
            description: 'd',
            body: { type: 'doc', content: [{ type: 'script' }] },
            relatedLabel: null,
            relatedHref: null,
            reviewedOn: '2026-12-24',
            firstPublishedAt: '2026-12-24T10:00:00Z',
            updatedAt: '2026-12-24T10:00:00Z',
          }
        : null,
  };

  it('ne lit pas une adresse mal formée', async () => {
    await expect(
      getPublishedGuide({ repositories: { publishedGuides: published } }, '../x'),
    ).resolves.toBeNull();
  });

  it('refuse un texte hors liste blanche plutôt que de l’afficher à moitié', async () => {
    await expect(
      getPublishedGuide({ repositories: { publishedGuides: published } }, 'casse'),
    ).rejects.toThrow();
  });
});
