import type { Database, Json } from '../generated/database.types.js';
import { DbError } from '../errors.js';
import { defineRepository, type RepositoryContext } from '../repository.js';
import { unwrap } from '../results.js';

/*
 * Questions participants agrégées — migration 0139 ; 00_PRODUCT_SPEC §34 ;
 * 03_PRIVACY_RLS §65. Une seule fonction : des agrégats déjà masqués sous
 * 10 participants. Jamais `pluka_messages`.
 */

export interface QuestionInsightsRepository {
  /** Payload brut d'une course, lu par le domaine. Membres de l'organisation. */
  forRace(raceId: string): Promise<Json>;
  /** Réponse officielle (0140) : rend l'identifiant du fait publié. Éditeur de l'organisation. */
  publishAnswer(input: PublishRaceAnswerInput): Promise<string>;
}

export interface PublishRaceAnswerInput {
  readonly raceId: string;
  /** Une catégorie de fait, hors matériel. */
  readonly category: Exclude<Database['public']['Enums']['fact_category'], 'equipment'>;
  readonly text: string;
}

export const questionInsightsRepository = defineRepository<QuestionInsightsRepository>(
  (context) => ({
    async forRace(raceId) {
      return unwrap(
        await context.client.rpc('organizer_question_insights', { p_race_id: raceId }),
        'organizer_question_insights',
      );
    },
    async publishAnswer(input) {
      const operation = 'publish_race_answer';
      const data = unwrap(
        await context.client.rpc(operation, {
          p_race_id: input.raceId,
          p_category: input.category,
          p_text: input.text,
        }),
        operation,
      );
      if (typeof data !== 'string') {
        throw new DbError({
          code: 'unknown',
          operation,
          message: 'la fonction devait rendre un identifiant',
        });
      }
      return data;
    },
  }),
);

export function createQuestionInsightsRepositories(context: RepositoryContext): {
  readonly questionInsights: QuestionInsightsRepository;
} {
  return { questionInsights: questionInsightsRepository(context) };
}
