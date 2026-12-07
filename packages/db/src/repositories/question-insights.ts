import type { Json } from '../generated/database.types.js';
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
}

export const questionInsightsRepository = defineRepository<QuestionInsightsRepository>(
  (context) => ({
    async forRace(raceId) {
      return unwrap(
        await context.client.rpc('organizer_question_insights', { p_race_id: raceId }),
        'organizer_question_insights',
      );
    },
  }),
);

export function createQuestionInsightsRepositories(context: RepositoryContext): {
  readonly questionInsights: QuestionInsightsRepository;
} {
  return { questionInsights: questionInsightsRepository(context) };
}
