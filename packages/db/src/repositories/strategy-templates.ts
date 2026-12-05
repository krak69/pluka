import { defineRepository } from '../repository.js';
import { unwrap, unwrapMaybe } from '../results.js';
import type { Json } from '../types.js';

/*
 * « Mes stratégies » — migration 0128 ; 04_ENTITLEMENTS §49 ;
 * NUTRITION_ENGINE §71 ; 02_DATA_MODEL §17.1.
 *
 * Les stratégies Nutrition gardées par le coureur, dans `library_templates`
 * (`template_type = 'nutrition_strategy'`). Sous la session du coureur : la
 * RLS (0005) borne chaque ligne à son propriétaire. Le payload est rendu tel
 * quel : le domaine le valide (Zod) et décide du droit (`strategy.reuse`).
 */

export interface StrategyTemplateRecord {
  readonly id: string;
  readonly name: string;
  /** Non validé ici : le domaine lit sa version et sa forme. */
  readonly payload: unknown;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface StrategyTemplateRepository {
  /** Les stratégies du coureur, les plus récentes d'abord. */
  list(userId: string): Promise<readonly StrategyTemplateRecord[]>;
  /** Nulle si elle n'existe pas, ou si elle est à un autre. */
  findById(templateId: string): Promise<StrategyTemplateRecord | null>;
  /** Rend l'identifiant de la stratégie gardée. */
  create(userId: string, name: string, payload: Json): Promise<string>;
  rename(templateId: string, name: string): Promise<void>;
  /** Le nom et le contenu, réécrits par l'éditeur de stratégie. */
  update(templateId: string, name: string, payload: Json): Promise<void>;
  remove(templateId: string): Promise<void>;
}

const COLUMNS = 'id, name, payload, created_at, updated_at';

type Row = {
  id: string;
  name: string;
  payload: Json;
  created_at: string;
  updated_at: string;
};

function toRecord(row: Row): StrategyTemplateRecord {
  return {
    id: row.id,
    name: row.name,
    payload: row.payload,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export const strategyTemplateRepository = defineRepository<StrategyTemplateRepository>(
  (context) => ({
    async list(userId) {
      const rows = unwrapMaybe(
        await context.client
          .from('library_templates')
          .select(COLUMNS)
          .eq('user_id', userId)
          .eq('template_type', 'nutrition_strategy')
          .order('created_at', { ascending: false }),
        'library_templates.listStrategies',
      );
      return (rows ?? []).map(toRecord);
    },

    async findById(templateId) {
      const row = unwrapMaybe(
        await context.client
          .from('library_templates')
          .select(COLUMNS)
          .eq('id', templateId)
          .eq('template_type', 'nutrition_strategy')
          .maybeSingle(),
        'library_templates.findStrategy',
      );
      return row === null ? null : toRecord(row);
    },

    async create(userId, name, payload) {
      const row = unwrap(
        await context.client
          .from('library_templates')
          .insert({ user_id: userId, template_type: 'nutrition_strategy', name, payload })
          .select('id')
          .single(),
        'library_templates.createStrategy',
      );
      return row.id;
    },

    async rename(templateId, name) {
      unwrapMaybe(
        await context.client.from('library_templates').update({ name }).eq('id', templateId),
        'library_templates.renameStrategy',
      );
    },

    async update(templateId, name, payload) {
      unwrapMaybe(
        await context.client
          .from('library_templates')
          .update({ name, payload })
          .eq('id', templateId),
        'library_templates.updateStrategy',
      );
    },

    async remove(templateId) {
      unwrapMaybe(
        await context.client.from('library_templates').delete().eq('id', templateId),
        'library_templates.removeStrategy',
      );
    },
  }),
);
