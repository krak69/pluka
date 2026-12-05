import { mapPostgrestError } from '../errors.js';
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
 * statut de la participation. « Le plus aidé » et « Et PLUKA ? » (0130)
 * suivent la même règle ; l'équipe PLUKA les relit sans identité
 * (`admin_runner_feedback`).
 */

export type ResultStatus = Enum<'result_status'>;
export type OverallFeeling = Enum<'overall_feeling'>;
export type PlanAccuracy = Enum<'plan_accuracy'>;
export type NutritionFeedback = Enum<'nutrition_feedback'>;
export type FeedbackRating = Enum<'feedback_rating'>;
export type PlukaHelpLevel = Enum<'pluka_help_level'>;

/** Prototype, `postHelps` (0130). */
export const HELPED_MOST_VALUES = [
  'plan',
  'equipment',
  'nutrition',
  'assistance',
  'course_info',
  'community',
] as const;
export type HelpedMost = (typeof HELPED_MOST_VALUES)[number];

/** Prototype, `postPlukaAreas` (0130). */
export const PLUKA_IMPROVE_AREAS = [
  'plan',
  'nutrition',
  'assistance',
  'preparation',
  'course_info',
  'community',
  'mobile',
] as const;
export type PlukaImproveArea = (typeof PLUKA_IMPROVE_AREAS)[number];

/** « Et PLUKA ? », tel que le coureur l'a envoyé ; nul s'il ne l'a pas fait. */
export interface PlukaFeedbackRecord {
  readonly help: PlukaHelpLevel | null;
  readonly areas: readonly PlukaImproveArea[];
  readonly text: string | null;
  readonly sentAt: string;
}

export interface PlukaFeedbackInput {
  readonly participantRaceId: string;
  readonly help: PlukaHelpLevel | null;
  readonly areas: readonly PlukaImproveArea[];
  readonly text: string | null;
}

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
  readonly helpedMost: readonly HelpedMost[];
  readonly plukaFeedback: PlukaFeedbackRecord | null;
  readonly updatedAt: string;
}

export interface SavePostRaceReviewInput {
  readonly participantRaceId: string;
  readonly resultStatus: ResultStatus;
  readonly actualDurationSeconds: number | null;
  /** Nul : les réponses du module complet restent telles qu'elles sont. */
  readonly advanced: PostRaceAdvancedAnswers | null;
  /** Posé à tous ; nul : inchangé. */
  readonly helpedMost: readonly HelpedMost[] | null;
}

/** Son retour publié (0129), tel que `my_post_race_publication` le rend. */
export interface PostRacePublicationRecord {
  readonly threadId: string;
  /** `hidden` : masqué par la modération ; l'auteur le voit avec son motif. */
  readonly status: 'published' | 'hidden';
  readonly title: string;
  readonly publishedAt: string;
  readonly showFirstName: boolean;
  readonly showFinishTime: boolean;
  readonly showChange: boolean;
}

export interface PublishPostRaceReviewInput {
  readonly participantRaceId: string;
  readonly title: string;
  readonly advice: string;
  readonly showFirstName: boolean;
  readonly showFinishTime: boolean;
  readonly showChange: boolean;
  readonly waypointId: string | null;
}

function toPublication(value: unknown): PostRacePublicationRecord | null {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (
    typeof raw.threadId !== 'string' ||
    (raw.status !== 'published' && raw.status !== 'hidden') ||
    typeof raw.title !== 'string' ||
    typeof raw.publishedAt !== 'string'
  ) {
    return null;
  }
  return {
    threadId: raw.threadId,
    status: raw.status,
    title: raw.title,
    publishedAt: raw.publishedAt,
    showFirstName: raw.showFirstName === true,
    showFinishTime: raw.showFinishTime === true,
    showChange: raw.showChange === true,
  };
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
  /** Son retour publié pour cette course ; nul sans retour en ligne. */
  findPublication(participantRaceId: string): Promise<PostRacePublicationRecord | null>;
  /** Publie un retour tiré du bilan ; rend l'identifiant du sujet. */
  publish(input: PublishPostRaceReviewInput): Promise<string>;
  /** Retire son retour ; sans retour publié, ne fait rien. */
  withdraw(participantRaceId: string): Promise<void>;
  /** « Et PLUKA ? » ; remplace l'envoi précédent. */
  sendPlukaFeedback(input: PlukaFeedbackInput): Promise<void>;
}

const COLUMNS =
  'id, participant_race_id, result_status, actual_duration_seconds, overall_feeling, plan_accuracy, nutrition_feedback, assistance_feedback, equipment_feedback, repeat_same_text, change_text, private_note, helped_most, pluka_help, pluka_improve_areas, pluka_feedback, pluka_feedback_at, updated_at';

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
  helped_most: string[];
  pluka_help: PlukaHelpLevel | null;
  pluka_improve_areas: string[];
  pluka_feedback: string | null;
  pluka_feedback_at: string | null;
  updated_at: string;
};

/** La base borne les valeurs (0130) ; on ne garde que celles qu'on connaît. */
function known<T extends string>(values: readonly T[], raw: readonly string[]): T[] {
  return raw.filter((value): value is T => (values as readonly string[]).includes(value));
}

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
    helpedMost: known(HELPED_MOST_VALUES, row.helped_most),
    plukaFeedback:
      row.pluka_feedback_at === null
        ? null
        : {
            help: row.pluka_help,
            areas: known(PLUKA_IMPROVE_AREAS, row.pluka_improve_areas),
            text: row.pluka_feedback,
            sentAt: row.pluka_feedback_at,
          },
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
        ...(input.helpedMost === null ? {} : { p_helped_most: [...input.helpedMost] }),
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

  async findPublication(participantRaceId) {
    const result = await context.client.rpc('my_post_race_publication', {
      p_participant_race_id: participantRaceId,
    });
    if (result.error !== null) {
      throw mapPostgrestError(result.error, 'post_race_reviews.findPublication');
    }
    return toPublication(result.data);
  },

  async publish(input) {
    return unwrap(
      await context.client.rpc('publish_post_race_review', {
        p_participant_race_id: input.participantRaceId,
        p_title: input.title,
        p_advice: input.advice,
        p_show_first_name: input.showFirstName,
        p_show_finish_time: input.showFinishTime,
        p_show_change: input.showChange,
        ...(input.waypointId === null ? {} : { p_waypoint_id: input.waypointId }),
      }),
      'post_race_reviews.publish',
    );
  },

  // `returns void` : une réponse sans données n'est pas une absence (0127).
  async withdraw(participantRaceId) {
    const result = await context.client.rpc('withdraw_post_race_review', {
      p_participant_race_id: participantRaceId,
    });
    if (result.error !== null) {
      throw mapPostgrestError(result.error, 'post_race_reviews.withdraw');
    }
  },

  async sendPlukaFeedback(input) {
    const result = await context.client.rpc('send_pluka_feedback', {
      p_participant_race_id: input.participantRaceId,
      p_areas: [...input.areas],
      ...optional('p_help', input.help),
      ...optional('p_text', input.text),
    });
    if (result.error !== null) {
      throw mapPostgrestError(result.error, 'post_race_reviews.sendPlukaFeedback');
    }
  },
}));
