import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { GUIDES, type Guide, guidePath, isPublished, publishedGuides } from '@/content/guides';
import {
  PASSAGE_EXAMPLE,
  arrivalMinutes,
  clockAfter,
  exampleRows,
  formatGap,
  kmEffort,
} from '@/lib/passage-example';

const GUIDES_DIR = join(import.meta.dirname, '..', 'src', 'content', 'guides');

describe('guides', () => {
  it('chaque guide a son texte MDX', () => {
    for (const guide of GUIDES) {
      expect(existsSync(join(GUIDES_DIR, `${guide.slug}.mdx`)), guide.slug).toBe(true);
    }
  });

  it('un guide non relu n’est pas publié', () => {
    const draft: Guide = { ...(GUIDES[0] as Guide), reviewedOn: null };
    expect(isPublished(draft)).toBe(false);
    expect(publishedGuides().every((guide) => guide.reviewedOn !== null)).toBe(true);
  });

  it('aucun guide n’est publié sans la relecture de Clément (brief §6)', () => {
    // Le premier guide attend sa relecture : quand elle est faite, sa date
    // remplace `null` dans content/guides.ts et ce test change avec elle.
    expect(publishedGuides().map(guidePath)).toEqual([]);
  });

  it('chaque guide renvoie vers une page du site', () => {
    for (const guide of GUIDES) expect(guide.related.href.startsWith('/')).toBe(true);
  });

  it('le premier paragraphe du guide répond à la question (brief §6)', () => {
    const body = readFileSync(join(GUIDES_DIR, 'temps-de-passage-trail.mdx'), 'utf8');
    const firstParagraph = body.split(/\r?\n\r?\n/).find((block) => !block.startsWith('import'));
    expect(firstParagraph).toMatch(/^Pour calculer tes temps de passage/);
  });
});

describe('exemple du guide « temps de passage »', () => {
  const { sections, targetMinutes, start } = PASSAGE_EXAMPLE;
  const rows = exampleRows(sections, targetMinutes);

  it('calcule le km-effort : distance + D+ / 100', () => {
    expect(kmEffort({ km: 8, gainM: 900 })).toBe(17);
  });

  it('arrive à l’heure de l’objectif des deux façons, arrêts compris', () => {
    expect(rows.at(-1)?.constant).toBe(targetMinutes);
    expect(rows.at(-1)?.relief).toBe(targetMinutes);
  });

  it('donne les heures attendues à chaque point', () => {
    expect(
      rows.map((row) => [
        row.point,
        clockAfter(start, row.constant),
        clockAfter(start, row.relief),
        formatGap(row.gap),
      ]),
    ).toEqual([
      ['Ravito du Moulin', '08:35', '08:19', '\u221216\u00a0min'],
      ['Ravito de la Crête', '09:56', '10:07', '+11\u00a0min'],
      ['Ravito du Lac', '12:01', '11:54', '\u22127\u00a0min'],
      ['Arrivée', '14:00', '14:00', '0'],
    ]);
  });

  it('cumule les arrêts des points précédents, pas celui du point', () => {
    const arrivals = arrivalMinutes(
      [
        { to: 'A', km: 10, gainM: 0, stopMinutes: 10 },
        { to: 'B', km: 10, gainM: 0, stopMinutes: 0 },
      ],
      70,
      (section) => section.km,
    );
    expect(arrivals).toEqual([30, 70]);
  });

  it('passe minuit sans repartir en arrière', () => {
    expect(clockAfter('22:30', 120)).toBe('00:30');
  });
});
