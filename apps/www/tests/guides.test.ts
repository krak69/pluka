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
import { passageWindow } from '@/lib/assistance-example';
import { bagRows, formatDuration, portionsFor } from '@/lib/bags-example';
import { CARRIED_FLASKS, ISSN_FOODS, nutritionRows } from '@/lib/nutrition-example';
import { cutoffRows, formatMargin, marginStatus } from '@/lib/cutoff-example';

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

  it('seuls les guides relus par Clément sont publiés (brief §6)', () => {
    // Un nouveau guide entre ici avec sa date de relecture, jamais avant.
    expect(publishedGuides().map(guidePath)).toEqual([
      '/guides/nutrition-ultra-trail',
      '/guides/assistance-ultra-trail',
      '/guides/barrieres-horaires-trail',
      '/guides/sacs-ultra-trail',
      '/guides/temps-de-passage-trail',
    ]);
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

describe('exemple du guide « sacs »', () => {
  const rows = bagRows();

  it('répond à la question dès le premier paragraphe (brief §6)', () => {
    const body = readFileSync(join(GUIDES_DIR, 'sacs-ultra-trail.mdx'), 'utf8');
    const firstParagraph = body.split(/\r?\n\r?\n/).find((block) => !block.startsWith('import'));
    expect(firstParagraph).toMatch(/^Pour préparer tes sacs d’ultra-trail/);
  });

  it('compte la durée de course après l’arrêt, jusqu’au sac suivant', () => {
    expect(rows.map((row) => [row.bag, formatDuration(row.minutes), row.portions])).toEqual([
      ['Sac porté', '4\u00a0h\u00a030', 12],
      ['Sac d’assistance', '5\u00a0h\u00a050', 15],
      ['Drop bag', '6\u00a0h', 16],
    ]);
  });

  it('arrondit au-dessus avant d’ajouter la réserve', () => {
    expect(portionsFor(270, 60, 25, 1)).toBe(12);
    expect(portionsFor(250, 60, 25, 0)).toBe(10);
  });

  it('le texte reprend les portions calculées', () => {
    const body = readFileSync(join(GUIDES_DIR, 'sacs-ultra-trail.mdx'), 'utf8');
    for (const row of rows) expect(body).toContain(`${String(row.portions)} portions`);
  });
});

describe('exemple du guide « barrières horaires »', () => {
  const body = readFileSync(join(GUIDES_DIR, 'barrieres-horaires-trail.mdx'), 'utf8');

  it('répond à la question dès le premier paragraphe (brief §6)', () => {
    const firstParagraph = body.split(/\r?\n\r?\n/).find((block) => !block.startsWith('import'));
    expect(firstParagraph).toMatch(/^Pour calculer ta marge à une barrière horaire/);
  });

  it('suit les seuils de PLAN_ENGINE §26', () => {
    expect([60, 59, 30, 29, 0, -1].map(marginStatus)).toEqual([
      'comfortable',
      'watch',
      'watch',
      'critical',
      'critical',
      'exceeded',
    ]);
  });

  it('compte l’arrêt seulement quand la barrière porte sur le départ', () => {
    expect(
      cutoffRows().map((row) => [row.point, row.reference, formatMargin(row.margin), row.status]),
    ).toEqual([
      ['Ravito du Moulin', '08:19', '1\u00a0h\u00a011', 'comfortable'],
      ['Ravito de la Crête', '10:17', '28\u00a0min', 'critical'],
      ['Ravito du Lac', '11:54', '36\u00a0min', 'watch'],
      ['Arrivée', '14:00', '30\u00a0min', 'watch'],
    ]);
    expect(cutoffRows().find((row) => row.basis === 'departure')?.marginIfArrival).toBe(38);
  });

  it('à allure constante, le point le plus serré change de place', () => {
    const constant = cutoffRows('constant');
    const tightest = constant.reduce((min, row) => (row.margin < min.margin ? row : min));
    expect(tightest.point).toBe('Ravito du Lac');
    expect(constant.find((row) => row.point === 'Ravito de la Crête')?.margin).toBe(39);
  });

  it('le texte reprend les chiffres calculés', () => {
    for (const text of ['10:07', '10:17', '28 minutes', '38 minutes', '10:06', '39 minutes']) {
      expect(body).toContain(text);
    }
  });
});

describe('exemple du guide « assistance »', () => {
  const body = readFileSync(join(GUIDES_DIR, 'assistance-ultra-trail.mdx'), 'utf8');

  it('répond à la question dès le premier paragraphe (brief §6)', () => {
    const firstParagraph = body.split(/\r?\n\r?\n/).find((block) => !block.startsWith('import'));
    expect(firstParagraph).toMatch(/^Pour bien briefer tes proches sur un ultra-trail/);
  });

  it('ouvre la fenêtre de 10 % du temps écoulé, de chaque côté', () => {
    expect(passageWindow()).toEqual({
      elapsed: 270,
      halfWidth: 27,
      earliest: '08:03',
      latest: '08:57',
      beThereBy: '07:43',
    });
  });

  it('passe minuit sur un ultra de nuit', () => {
    const window = passageWindow({
      start: '22:00',
      arrival: '02:00',
      windowShare: 0.1,
      accessMinutes: 20,
    });
    expect([window.elapsed, window.earliest, window.latest]).toEqual([240, '01:36', '02:24']);
  });

  it('le texte reprend les chiffres calculés', () => {
    for (const text of ['270 minutes', '27 minutes', '08:03', '08:57', '07:43']) {
      expect(body).toContain(text);
    }
  });
});

describe('exemple du guide « nutrition »', () => {
  it('signale les sections qui demandent plus que deux flasques', () => {
    expect(
      nutritionRows()
        .filter((row) => row.flasks > CARRIED_FLASKS)
        .map((row) => row.from),
    ).toEqual([
      'Départ',
      'Les Granges',
      'Ravito du Col',
      'Base de vie du Refuge',
      'Ravito des Bois',
    ]);
    const over = nutritionRows().filter((row) => row.flasks > CARRIED_FLASKS);
    expect(Math.min(...over.map((row) => row.fluidMl))).toBe(1250);
    expect(Math.max(...over.map((row) => row.fluidMl))).toBe(1600);
  });

  it('reprend les aliments du tableau 4 de l’ISSN sans en inventer', () => {
    expect(ISSN_FOODS.find((row) => row.food.startsWith('Gel'))).toMatchObject({
      carbsG: 23,
      sodiumMg: 50,
    });
    expect(ISSN_FOODS.every((row) => row.kcal > 0)).toBe(true);
  });

  const body = readFileSync(join(GUIDES_DIR, 'nutrition-ultra-trail.mdx'), 'utf8');
  const rows = nutritionRows();

  it('répond dès le premier paragraphe et renvoie vers un professionnel (brief §6)', () => {
    const firstParagraph = body.split(/\r?\n\r?\n/).find((block) => !block.startsWith('import'));
    expect(firstParagraph).toMatch(/^Pour savoir combien manger et boire sur un ultra-trail/);
    expect(firstParagraph).toContain('professionnel de santé');
  });

  it('cite sa source, avec son DOI (brief §6)', () => {
    expect(body).toContain('https://doi.org/10.1186/s12970-019-0312-9');
  });

  it('calcule chaque section, arrêt déduit', () => {
    expect(
      rows.map((row) => [row.to, row.minutes, row.portions, row.fluidMl, row.sodiumMg]),
    ).toEqual([
      ['Ravito du Pont', 150, 5, 1250, 750],
      ['Les Granges', 118, 4, 1000, 600],
      ['Ravito du Col', 180, 6, 1500, 900],
      ['Base de vie du Refuge', 165, 6, 1400, 840],
      ['Ravito des Bois', 165, 6, 1400, 840],
      ['Arrivée', 190, 7, 1600, 960],
    ]);
  });

  it('ne place la caféine que sur les heures de nuit', () => {
    expect(rows.map((row) => row.caffeineMg)).toEqual([0, 0, 0, 0, 0, 100]);
  });

  it('le texte reprend les chiffres calculés', () => {
    for (const text of [
      '5 portions',
      '1 250 ml',
      '150 g',
      '6 portions',
      '1 500 ml',
      '3 flasques',
    ]) {
      expect(body.replace(/\u00a0/g, ' ')).toContain(text);
    }
  });
});
