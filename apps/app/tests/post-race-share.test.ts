import { describe, expect, it } from 'vitest';

import { reviewFactLines } from '@/components/review-facts';
import { shareError } from '@/lib/post-race';

/** Partager son bilan — 00_PRODUCT_SPEC §23 ; 0129 ; décisions du 2026-12-05. */
describe('ce que montre un retour publié', () => {
  it('le résultat, le chrono choisi, le ressenti et le Plan', () => {
    expect(
      reviewFactLines({
        resultStatus: 'finisher',
        durationSeconds: 37800,
        overallFeeling: 'good',
        planAccuracy: 'optimistic',
      }),
    ).toEqual(['Finisher · 10:30:00', 'Ressenti : Bien', 'Plan réaliste : Un peu optimiste']);
  });

  it('sans chrono ni bilan complet : le statut seul', () => {
    expect(
      reviewFactLines({
        resultStatus: 'cutoff',
        durationSeconds: null,
        overallFeeling: null,
        planAccuracy: null,
      }),
    ).toEqual(['Hors délai']);
  });

  it('un code d’erreur inconnu ne dit rien', () => {
    expect(shareError('deja')).toBe('Un retour est déjà publié pour cette course.');
    expect(shareError('inconnu')).toBeNull();
    expect(shareError(undefined)).toBeNull();
  });
});
