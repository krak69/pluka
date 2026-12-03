import { defineRepository } from '../repository.js';
import { unwrap, unwrapMaybe } from '../results.js';

/*
 * Nutrition d'une sortie — migration 0121 ; 00_PRODUCT_SPEC §19.3 ;
 * NUTRITION_ENGINE §5, §8.
 *
 * Une stratégie par sortie, réécrite à chaque réglage. Lecture sous la
 * session du coureur (policy de 0005) ; écriture par `save_outing_nutrition`,
 * qui vérifie la propriété de la sortie et des produits choisis.
 */

export interface OutingNutritionRecord {
  readonly id: string;
  readonly outingId: string;
  readonly carbsGPerHour: number;
  readonly hydrationMlPerHour: number;
  readonly sodiumMgPerHour: number;
  readonly caffeineTotalMg: number | null;
  readonly waterSharePercent: number;
  /** Désactivée, la stratégie garde ses réglages, pour une réactivation. */
  readonly enabled: boolean;
  readonly selectedProductIds: readonly string[];
  readonly flaskCount: number;
  readonly flaskCapacityMl: number;
  readonly bladderMl: number | null;
}

export interface SaveOutingNutrition {
  readonly carbsGPerHour: number;
  readonly hydrationMlPerHour: number;
  readonly sodiumMgPerHour: number;
  readonly caffeineTotalMg: number | null;
  readonly waterSharePercent: number;
  readonly productIds: readonly string[];
  readonly flaskCount: number;
  readonly flaskCapacityMl: number;
  readonly bladderMl: number | null;
  readonly engineVersion: string;
  readonly engineConfigVersion: string;
  readonly inputHash: string;
  readonly inputSnapshot: Readonly<Record<string, unknown>>;
}

export interface OutingNutritionRepository {
  /** La stratégie de la sortie ; nulle si elle n'a jamais été réglée, ou si la sortie n'est pas la sienne. */
  findByOuting(outingId: string): Promise<OutingNutritionRecord | null>;
  save(outingId: string, settings: SaveOutingNutrition): Promise<void>;
  disable(outingId: string): Promise<void>;
}

type Row = {
  id: string;
  outing_id: string;
  carbs_target_g_per_hour: number;
  hydration_target_ml_per_hour: number;
  sodium_target_mg_per_hour: number;
  caffeine_target_total_mg: number | null;
  water_share_percent: number;
  enabled: boolean;
  selected_user_product_ids: string[];
  flask_count: number;
  flask_capacity_ml: number;
  bladder_ml: number | null;
};

export const outingNutritionRepository = defineRepository<OutingNutritionRepository>(
  (context) => ({
    async findByOuting(outingId) {
      const row = unwrapMaybe(
        await context.client
          .from('nutrition_plans')
          .select(
            'id, outing_id, carbs_target_g_per_hour, hydration_target_ml_per_hour, sodium_target_mg_per_hour, caffeine_target_total_mg, water_share_percent, enabled, selected_user_product_ids, flask_count, flask_capacity_ml, bladder_ml',
          )
          .eq('outing_id', outingId)
          .maybeSingle(),
        'nutrition_plans.findByOuting',
      ) as Row | null;

      if (row === null || row.outing_id === null) return null;
      return {
        id: row.id,
        outingId: row.outing_id,
        carbsGPerHour: Number(row.carbs_target_g_per_hour),
        hydrationMlPerHour: row.hydration_target_ml_per_hour,
        sodiumMgPerHour: row.sodium_target_mg_per_hour,
        caffeineTotalMg: row.caffeine_target_total_mg,
        waterSharePercent: Number(row.water_share_percent),
        enabled: row.enabled,
        selectedProductIds: row.selected_user_product_ids,
        flaskCount: row.flask_count,
        flaskCapacityMl: row.flask_capacity_ml,
        bladderMl: row.bladder_ml,
      };
    },

    async save(outingId, settings) {
      unwrap(
        await context.client.rpc('save_outing_nutrition', {
          p_outing_id: outingId,
          p_carbs_g_per_hour: settings.carbsGPerHour,
          p_hydration_ml_per_hour: settings.hydrationMlPerHour,
          p_sodium_mg_per_hour: settings.sodiumMgPerHour,
          // Le type généré ne connaît pas la nullabilité des paramètres : la fonction l'accepte.
          p_caffeine_total_mg: settings.caffeineTotalMg as number,
          p_water_share_percent: settings.waterSharePercent,
          p_user_product_ids: [...settings.productIds],
          p_flask_count: settings.flaskCount,
          p_flask_capacity_ml: settings.flaskCapacityMl,
          p_bladder_ml: settings.bladderMl as number,
          p_engine_version: settings.engineVersion,
          p_engine_config_version: settings.engineConfigVersion,
          p_input_hash: settings.inputHash,
          p_input_snapshot: settings.inputSnapshot as never,
        }),
        'save_outing_nutrition',
      );
    },

    async disable(outingId) {
      unwrapMaybe(
        await context.client.rpc('disable_outing_nutrition', { p_outing_id: outingId }),
        'disable_outing_nutrition',
      );
    },
  }),
);
