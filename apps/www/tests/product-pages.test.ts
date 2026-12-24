import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

import { describe, expect, it } from 'vitest';

import * as home from '@/content/homepage';
import { faq } from '@/content/homepage';
import { CGV_PUBLISHED, sellerComplete } from '@/content/legal';
import { OFFERS } from '@/content/offers';
import * as org from '@/content/organisateurs';
import { assistancePage, planPage, preparationPage, pricingPage } from '@/content/product-pages';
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

describe('pages Préparation et Assistance', () => {
  it('disent ce qui reste gratuit avant ce qui demande la préparation complète', () => {
    // Grille §2 : le matériel obligatoire, le choix autonome et le contact d'urgence sont gratuits.
    expect(preparationPage.access).toMatch(/^Le matériel obligatoire est gratuit pour tous\./);
    expect(assistancePage.access).toContain('contact d’urgence sont gratuits');
    for (const page of [preparationPage, assistancePage]) {
      expect(page.access).toContain(OFFERS.racePass.name);
      expect(page.access).toContain(OFFERS.season.name);
      expect(page.access).toContain(OFFERS.edition.name);
    }
  });

  it('ne promettent pas de suivi en direct (00 §15.4)', () => {
    const text = JSON.stringify(assistancePage);
    expect(text).toContain('Pas de suivi en direct');
    expect(text).not.toMatch(/en temps réel|live tracking|position en direct/i);
  });
});

describe('CGV masquées tant que le vendeur manque (décision du 2026-12-24)', () => {
  it('aucun pied de page ne mène à /cgv quand le vendeur est incomplet', () => {
    const hrefs = [...home.footerColumns, ...org.footerColumns].flatMap((column) =>
      column.links.map((link) => link.href),
    );
    expect(hrefs.includes('/cgv')).toBe(CGV_PUBLISHED);
    expect(CGV_PUBLISHED).toBe(sellerComplete());
  });
});
