import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

import { faq } from '@/content/homepage';
import { OFFERS } from '@/content/offers';
import { planPage, pricingPage } from '@/content/product-pages';
import { pickFaq } from '@/lib/faq';

const SRC = join(import.meta.dirname, '..', 'src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) ? [path] : [];
  });
}

/** Un montant en euros : « 9,90 € », « 290 € HT », « 1 200 € ». */
const AMOUNT = /\d[\d \u00a0\u202f]*(?:,\d{1,2})?[ \u00a0\u202f]?(?:€|euros?\b)/;

describe('prix', () => {
  // Brief SEO du 2026-12-22, lot 4 : « aucun prix codé en dur dans une page ».
  it('aucun montant n’est écrit ailleurs que dans content/offers.ts', () => {
    const offenders = sourceFiles(SRC)
      .filter((path) => relative(SRC, path).split(sep).join('/') !== 'content/offers.ts')
      .flatMap((path) =>
        readFileSync(path, 'utf8')
          .split(/\r?\n/)
          .map((line, index) => ({ path: relative(SRC, path), line: index + 1, text: line }))
          .filter((entry) => AMOUNT.test(entry.text)),
      );
    expect(offenders).toEqual([]);
  });

  it('la page Tarifs cite les montants du catalogue', () => {
    expect(pricingPage.description).toContain(OFFERS.racePass.price);
    expect(pricingPage.description).toContain(OFFERS.season.annual.price);
    expect(pricingPage.description).toContain(OFFERS.season.monthly.price);
  });

  it('le prix d’appel du Pass Édition est dans sa phrase', () => {
    expect(OFFERS.edition.from).toContain(OFFERS.edition.fromAmount);
  });
});

describe('FAQ des pages produit', () => {
  it('la page Plan de course retrouve ses questions dans la FAQ de la homepage', () => {
    const entries = pickFaq(faq, planPage.faqQuestions);
    expect(entries).toHaveLength(planPage.faqQuestions.length);
    expect(entries.every((entry) => entry.a.length > 0)).toBe(true);
  });

  it('une question absente fait échouer le build plutôt que de disparaître', () => {
    expect(() => pickFaq(faq, ['Une question qui n’existe pas ?'])).toThrow(
      'Question absente de la FAQ',
    );
  });
});
