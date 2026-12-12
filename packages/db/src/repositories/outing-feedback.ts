import { defineRepository } from '../repository.js';
import { unwrapMaybe } from '../results.js';

/*
 * Le retour d'une sortie test — migration 0125 ; 00_PRODUCT_SPEC §19.5 ;
 * 02_DATA_MODEL §14.4.
 *
 * Une ligne par sortie, réécrite à chaque envoi. Lecture et écriture sous la
 * session du coureur : la RLS de 0005 réserve la ligne au propriétaire de la
 * sortie (03 §39). Les colonnes de 0001 que le produit ne pose pas ne sont ni
 * lues ni écrites.
 */

export type StrategyEase = 'easy' | 'hard';
export type AteEnough = 'yes' | 'not_enough' | 'too_much';
export type DrankEnough = 'yes' | 'not_enough';
export type Digestion = 'good' | 'difficult';

export interface OutingFeedbackAnswers {
  readonly strategyEase: StrategyEase | null;
  readonly ateEnough: AteEnough | null;
  readonly drankEnough: DrankEnough | null;
  readonly digestion: Digestion | null;
  /** « Que changerais-tu ? » */
  readonly notes: string | null;
}

export interface OutingFeedbackRecord extends OutingFeedbackAnswers {
  readonly outingId: string;
  /** Les ajustements ont été appliqués à la course, par le coureur. */
  readonly raceChangesAppliedAt: string | null;
  readonly updatedAt: string;
}

export interface OutingFeedbackRepository {
  /** Nul sans retour, ou pour la sortie d'un autre. */
  findByOuting(outingId: string): Promise<OutingFeedbackRecord | null>;
  save(outingId: string, answers: OutingFeedbackAnswers): Promise<void>;
  markRaceChangesApplied(outingId: string, at: string): Promise<void>;
}

type Row = {
  outing_id: string;
  strategy_ease: string | null;
  ate_enough: string | null;
  drank_enough: string | null;
  digestion: string | null;
  notes: string | null;
  race_changes_applied_at: string | null;
  updated_at: string;
};

export const outingFeedbackRepository = defineRepository<OutingFeedbackRepository>((context) => ({
  async findByOuting(outingId) {
    const row = unwrapMaybe(
      await context.client
        .from('outing_feedback')
        .select(
          'outing_id, strategy_ease, ate_enough, drank_enough, digestion, notes, race_changes_applied_at, updated_at',
        )
        .eq('outing_id', outingId)
        .maybeSingle(),
      'outing_feedback.findByOuting',
    ) as Row | null;
    if (row === null) return null;
    // Les contraintes de 0125 bornent ces valeurs.
    return {
      outingId: row.outing_id,
      strategyEase: row.strategy_ease as StrategyEase | null,
      ateEnough: row.ate_enough as AteEnough | null,
      drankEnough: row.drank_enough as DrankEnough | null,
      digestion: row.digestion as Digestion | null,
      notes: row.notes,
      raceChangesAppliedAt: row.race_changes_applied_at,
      updatedAt: row.updated_at,
    };
  },

  async save(outingId, answers) {
    // Une écriture sans relecture ne rend aucune ligne : seule une erreur compte.
    unwrapMaybe(
      await context.client.from('outing_feedback').upsert(
        {
          outing_id: outingId,
          strategy_ease: answers.strategyEase,
          ate_enough: answers.ateEnough,
          drank_enough: answers.drankEnough,
          digestion: answers.digestion,
          notes: answers.notes,
        },
        { onConflict: 'outing_id' },
      ),
      'outing_feedback.save',
    );
  },

  async markRaceChangesApplied(outingId, at) {
    unwrapMaybe(
      await context.client
        .from('outing_feedback')
        .update({ race_changes_applied_at: at })
        .eq('outing_id', outingId),
      'outing_feedback.markRaceChangesApplied',
    );
  },
}));
