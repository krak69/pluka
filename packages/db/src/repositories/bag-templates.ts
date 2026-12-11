import { defineRepository, type RepositoryContext } from '../repository.js';
import { unwrap, unwrapMaybe } from '../results.js';
import type { Json } from '../types.js';

/*
 * Modèles de sacs — migration 0147 ; 04_ENTITLEMENTS §48 ; 02_DATA_MODEL §17.1.
 *
 * Dans `library_templates` (`template_type = 'bag'`), sous la session du
 * coureur : la RLS (0005) borne chaque modèle à son propriétaire. Le payload
 * est rendu tel quel : le domaine le valide (Zod) et décide du droit.
 */

export interface BagTemplateRecord {
  readonly id: string;
  readonly name: string;
  /** Non validé ici : le domaine lit sa version et sa forme. */
  readonly payload: unknown;
  readonly createdAt: string;
}

export interface BagTemplateRepository {
  /** Les modèles du coureur, par nom. */
  list(userId: string): Promise<readonly BagTemplateRecord[]>;
  /** Nul s'il n'existe pas, ou s'il est à un autre. */
  findById(templateId: string): Promise<BagTemplateRecord | null>;
  /** Rend l'identifiant du modèle créé. */
  create(userId: string, name: string, payload: Json): Promise<string>;
  update(templateId: string, name: string, payload: Json): Promise<void>;
  remove(templateId: string): Promise<void>;
}

const COLUMNS = 'id, name, payload, created_at';

type Row = { id: string; name: string; payload: Json; created_at: string };

function toRecord(row: Row): BagTemplateRecord {
  return { id: row.id, name: row.name, payload: row.payload, createdAt: row.created_at };
}

export const bagTemplateRepository = defineRepository<BagTemplateRepository>((context) => ({
  async list(userId) {
    const rows = unwrapMaybe(
      await context.client
        .from('library_templates')
        .select(COLUMNS)
        .eq('user_id', userId)
        .eq('template_type', 'bag')
        .order('name', { ascending: true }),
      'library_templates.listBags',
    );
    return (rows ?? []).map(toRecord);
  },

  async findById(templateId) {
    const row = unwrapMaybe(
      await context.client
        .from('library_templates')
        .select(COLUMNS)
        .eq('id', templateId)
        .eq('template_type', 'bag')
        .maybeSingle(),
      'library_templates.findBag',
    );
    return row === null ? null : toRecord(row);
  },

  async create(userId, name, payload) {
    const row = unwrap(
      await context.client
        .from('library_templates')
        .insert({ user_id: userId, template_type: 'bag', name, payload })
        .select('id')
        .single(),
      'library_templates.createBag',
    );
    return row.id;
  },

  async update(templateId, name, payload) {
    unwrapMaybe(
      await context.client
        .from('library_templates')
        .update({ name, payload })
        .eq('id', templateId)
        .eq('template_type', 'bag'),
      'library_templates.updateBag',
    );
  },

  async remove(templateId) {
    unwrapMaybe(
      await context.client
        .from('library_templates')
        .delete()
        .eq('id', templateId)
        .eq('template_type', 'bag'),
      'library_templates.removeBag',
    );
  },
}));

export interface BagTemplateRepositories {
  readonly bagTemplates: BagTemplateRepository;
}

export function createBagTemplateRepositories(context: RepositoryContext): BagTemplateRepositories {
  return { bagTemplates: bagTemplateRepository(context) };
}
