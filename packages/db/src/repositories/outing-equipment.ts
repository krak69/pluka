import { defineRepository } from '../repository.js';
import { unwrap, unwrapMaybe } from '../results.js';

/*
 * Matériel d'une sortie — migration 0123 ; 00_PRODUCT_SPEC §19.3 bis ;
 * 02_DATA_MODEL §14.3.
 *
 * La checklist d'une sortie : un intitulé libre par pièce, prête ou non. Sous
 * la session du coureur : la RLS de 0005 borne chaque ligne au propriétaire de
 * la sortie ; le droit de modifier la sortie (`outing.edit`) se décide dans le
 * domaine.
 */

export type OutingEquipmentReadiness = 'ready' | 'not_ready';

export interface OutingEquipmentRecord {
  readonly id: string;
  readonly label: string;
  readonly ready: boolean;
}

export interface OutingEquipmentRepository {
  /** Dans l'ordre d'ajout. */
  list(outingId: string): Promise<readonly OutingEquipmentRecord[]>;
  /** Ajoute des pièces décochées, sans doublon ; rend le nombre ajouté. */
  add(outingId: string, labels: readonly string[]): Promise<number>;
  setReady(
    outingId: string,
    equipmentId: string,
    readiness: OutingEquipmentReadiness,
  ): Promise<void>;
  remove(outingId: string, equipmentId: string): Promise<void>;
}

const STATUS: Readonly<Record<OutingEquipmentReadiness, 'packed' | 'planned'>> = {
  ready: 'packed',
  not_ready: 'planned',
};

export const outingEquipmentRepository = defineRepository<OutingEquipmentRepository>((context) => ({
  async list(outingId) {
    const rows = unwrapMaybe(
      await context.client
        .from('outing_equipment')
        .select('id, custom_label, status')
        .eq('outing_id', outingId)
        .not('custom_label', 'is', null)
        .order('created_at', { ascending: true })
        .order('id', { ascending: true }),
      'outing_equipment.list',
    );
    return (rows ?? []).map((row) => ({
      id: row.id,
      label: row.custom_label ?? '',
      ready: row.status === 'packed',
    }));
  },

  async add(outingId, labels) {
    if (labels.length === 0) return 0;
    return unwrap(
      await context.client.rpc('add_outing_equipment', {
        p_outing_id: outingId,
        p_labels: [...labels],
      }),
      'add_outing_equipment',
    );
  },

  async setReady(outingId, equipmentId, readiness) {
    // La sortie borne aussi l'écriture : une pièce d'une autre sortie du
    // même coureur ne serait pas touchée.
    unwrapMaybe(
      await context.client
        .from('outing_equipment')
        .update({ status: STATUS[readiness] })
        .eq('id', equipmentId)
        .eq('outing_id', outingId),
      'outing_equipment.setReady',
    );
  },

  async remove(outingId, equipmentId) {
    unwrapMaybe(
      await context.client
        .from('outing_equipment')
        .delete()
        .eq('id', equipmentId)
        .eq('outing_id', outingId),
      'outing_equipment.remove',
    );
  },
}));
