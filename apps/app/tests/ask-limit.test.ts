import { describe, expect, it } from 'vitest';

import { dailyLimitMessage, waitLabel } from '@/lib/ask-limit';

/** Demander à PLUKA, limite du jour — migration 0146. */

const MINUTE = 60_000;

describe('waitLabel', () => {
  it('heures et minutes, au pluriel comme au singulier', () => {
    expect(waitLabel((12 * 60 + 37) * MINUTE)).toBe('12 heures et 37 minutes');
    expect(waitLabel((60 + 1) * MINUTE)).toBe('1 heure et 1 minute');
    expect(waitLabel(3 * 60 * MINUTE)).toBe('3 heures');
    expect(waitLabel(4 * MINUTE)).toBe('4 minutes');
  });

  it('arrondit à la minute supérieure : jamais trop tôt', () => {
    expect(waitLabel(4 * MINUTE + 1_000)).toBe('5 minutes');
    expect(waitLabel(59 * MINUTE + 30_000)).toBe('1 heure');
  });

  it('une attente nulle ou passée : moins d’une minute', () => {
    expect(waitLabel(0)).toBe('moins d’une minute');
    expect(waitLabel(-5_000)).toBe('moins d’une minute');
  });
});

describe('dailyLimitMessage', () => {
  it('dit dans combien de temps reposer une question', () => {
    expect(dailyLimitMessage('2026-12-09T08:20:00Z', new Date('2026-12-08T19:43:00Z'))).toBe(
      'Tu as déjà posé 5 questions ces dernières 24 heures. Tu pourras en poser une nouvelle dans 12 heures et 37 minutes.',
    );
  });

  it('sans heure connue, reste vague', () => {
    expect(dailyLimitMessage(undefined, new Date())).toBe(
      'Tu as déjà posé 5 questions ces dernières 24 heures. Reviens un peu plus tard.',
    );
  });
});
