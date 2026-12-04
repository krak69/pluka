import { defineRepository } from '../repository.js';
import { unwrap, unwrapMaybe } from '../results.js';
import type { Enum } from '../types.js';

/*
 * Le bilan après-course — migration 0126 ; 00_PRODUCT_SPEC §23 ;
 * 02_DATA_MODEL §19.2.
 *
 * Une ligne par participation. Lecture sous la session du coureur : la RLS de
 * 0005 la réserve au propriétaire de la participation, aucune organisation ne
 * la lit. L'écriture passe par `save_post_race_review`, qui écrit aussi le
 * statut de la participation. Le retour sur PLUKA (`pluka_*`) n'est ni lu ni
 * écrit ici.
 */

export type ResultStatus = Enum<'result_status'>;
export type OverallFeeling = Enum<'overall_feeling'>;
export type PlanAccuracy = Enum<'plan_accuracy'>;
export type NutritionFeedback = Enum<'nutrition_feedback'>;
export type FeedbackRating = Enum<'feedback_rating'>;

/** Les réponses du module complet (`postrace.edit_advanced`). */
export interface PostRaceAdvancedAnswers {
  readonly overallFeeling: OverallFeeling | null;
  readonly planAccuracy: PlanAccuracy | null;
  readonly nutritionFeedback: NutritionFeedback | null;
  readonly assistanceFeedback: FeedbackRating | null;
  readonly equipmentFeedback: string | null;
  readonly repeatSameText: string | null;
  readonly changeText: string | null;
  readonly privateNote: string | null;
}

export interface PostRaceReviewRecord extends PostRaceAdvancedAnswers {
  readonly id: string;
  readonly participantRaceId: string;
  readonly resultStatus: ResultStatus;
  readonly actualDurationSeconds: number | null;
  readonly updatedAt: string;
}

export interface SavePostRaceReviewInput {
  readonly participantRaceId: string;
  readonly resultStatus: ResultStatus;
  readonly actualDurationSeconds: number | null;
  /** Nul : les réponses du module complet restent telles qu'elles sont. */
  readonly advanced: PostRaceAdvancedAnswers | null;
}

export interface PostRaceReviewRepository {
  /** Nul sans bilan, ou pour la participation d'un autre. */
  findByParticipantRace(participantRaceId: string): Promise<PostRaceReviewRecord | null>;
  /**
   * Les bilans du coureur, pour Ma saison. La RLS ne rend que les siens.
   */
  listForParticipantRaces(
    participantRaceIds: readonly string[],
  ): Promise<readonly PostRaceReviewRecord[]>;
  /** Rend l'identifiant du bilan. */
  save(input: SavePostRaceReviewInput): Promise<string>;
}

const COLUMNS =
  'id, participant_race_id, result_status, actual_duration_seconds, overall_feeling, plan_accuracy, nutrition_feedback, assistance_feedback, equipment_feedback, repeat_same_text, change_text, private_note, updated_at';

type Row = {
  id: string;
  participant_race_id: string;
  result_status: ResultStatus;
  actual_duration_seconds: number | null;
  overall_feeling: OverallFeeling | null;
  plan_accuracy: PlanAccuracy | null;
  nutrition_feedback: NutritionFeedback | null;
  assistance_feedback: FeedbackRating | null;
  equipment_feedback: string | null;
  repeat_same_text: string | null;
  change_text: string | null;
  private_note: string | null;
  updated_at: string;
};

function toRecord(row: Row): PostRaceReviewRecord {
  return {
    id: row.id,
    participantRaceId: row.participant_race_id,
    resultStatus: row.result_status,
    actualDurationSeconds: row.actual_duration_seconds,
    overallFeeling: row.overall_feeling,
    planAccuracy: row.plan_accuracy,
    nutritionFeedback: row.nutrition_feedback,
    assistanceFeedback: row.assistance_feedback,
    equipmentFeedback: row.equipment_feedback,
    repeatSameText: row.repeat_same_text,
    changeText: row.change_text,
    privateNote: row.private_note,
    updatedAt: row.updated_at,
  };
}

/** Une réponse vide n'est pas envoyée : la fonction la lit nulle. */
function optional<TKey extends string, TValue>(
  key: TKey,
  value: TValue | null,
): Partial<Record<TKey, TValue>> {
  return value === null ? {} : ({ [key]: value } as Record<TKey, TValue>);
}

export const postRaceReviewRepository = defineRepository<PostRaceReviewRepository>((context) => ({
  async findByParticipantRace(participantRaceId) {
    const row = unwrapMaybe(
      await context.client
        .from('post_race_reviews')
        .select(COLUMNS)
        .eq('participant_race_id', participantRaceId)
        .maybeSingle(),
      'post_race_reviews.findByParticipantRace',
    ) as Row | null;
    return row === null ? null : toRecord(row);
  },

  async listForParticipantRaces(participantRaceIds) {
    if (participantRaceIds.length === 0) return [];
    const rows = unwrap(
      await context.client
        .from('post_race_reviews')
        .select(COLUMNS)
        .in('participant_race_id', [...participantRaceIds]),
      'post_race_reviews.listForParticipantRaces',
    ) as Row[];
    return rows.map(toRecord);
  },

  async save(input) {
    const advanced = input.advanced;
    return unwrap(
      await context.client.rpc('save_post_race_review', {
        p_participant_race_id: input.participantRaceId,
        p_result_status: input.resultStatus,
        p_include_advanced: advanced !== null,
        ...optional('p_actual_duration_seconds', input.actualDurationSeconds),
        ...(advanced === null
          ? {}
          : {
              ...optional('p_overall_feeling', advanced.overallFeeling),
              ...optional('p_plan_accuracy', advanced.planAccuracy),
              ...optional('p_nutrition_feedback', advanced.nutritionFeedback),
              ...optional('p_assistance_feedback', advanced.assistanceFeedback),
              ...optional('p_equipment_feedback', advanced.equipmentFeedback),
              ...optional('p_repeat_same_text', advanced.repeatSameText),
              ...optional('p_change_text', advanced.changeText),
              ...optional('p_private_note', advanced.privateNote),
            }),
      }),
      'post_race_reviews.save',
    );
  },
}));
