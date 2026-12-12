import { describe, expect, it } from 'vitest';

import { DbError, outingFeedbackRepository, type PlukaClient } from '../src/index.js';

/**
 * Repository du retour de sortie — migration 0125.
 *
 * Un upsert ou un update sans `.select()` ne rend aucune donnée : PostgREST
 * répond `data: null` quand l'écriture a réussi. Seule une erreur doit lever.
 * (Trouvé par E2E-C11 : « Faire mon retour » échouait à chaque envoi.)
 */

function fakeClient(answer: { data: unknown; error: unknown }) {
  const writes: { kind: string; values: Record<string, unknown> }[] = [];
  const builder = (kind: string) => (values: Record<string, unknown>) => {
    writes.push({ kind, values });
    const result = Promise.resolve(answer);
    return Object.assign(result, { eq: () => result });
  };
  const client = {
    from: () => ({ upsert: builder('upsert'), update: builder('update') }),
  } as unknown as PlukaClient;
  return { client, writes };
}

const ANSWERS = {
  strategyEase: 'easy',
  ateEnough: 'not_enough',
  drankEnough: 'yes',
  digestion: 'good',
  notes: null,
} as const;

describe('outingFeedbackRepository', () => {
  it('enregistre le retour quand l’écriture réussit sans relecture', async () => {
    const { client, writes } = fakeClient({ data: null, error: null });

    await expect(
      outingFeedbackRepository({ client }).save('o-1', ANSWERS),
    ).resolves.toBeUndefined();
    expect(writes).toEqual([
      {
        kind: 'upsert',
        values: {
          outing_id: 'o-1',
          strategy_ease: 'easy',
          ate_enough: 'not_enough',
          drank_enough: 'yes',
          digestion: 'good',
          notes: null,
        },
      },
    ]);
  });

  it('marque les ajustements appliqués sans relecture', async () => {
    const { client } = fakeClient({ data: null, error: null });

    await expect(
      outingFeedbackRepository({ client }).markRaceChangesApplied('o-1', '2026-12-12T10:00:00Z'),
    ).resolves.toBeUndefined();
  });

  it('une erreur de la base lève toujours', async () => {
    const { client } = fakeClient({
      data: null,
      error: { code: '42501', message: 'new row violates row-level security policy' },
    });

    await expect(outingFeedbackRepository({ client }).save('o-1', ANSWERS)).rejects.toBeInstanceOf(
      DbError,
    );
  });
});
