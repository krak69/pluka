import { defineRepository } from '../repository.js';
import { mapPostgrestError } from '../errors.js';

/*
 * Ma saison — migration 0127 ; 00_PRODUCT_SPEC §11.
 *
 * La seule écriture de Ma saison : le coureur se déclare prêt pour une course
 * active, ou revient sur sa déclaration. `set_preparation_ready` vérifie la
 * propriété ; le coureur n'écrit pas `participant_races` directement (0005).
 */

export interface SeasonRepository {
  setPreparationReady(participantRaceId: string, ready: boolean): Promise<void>;
}

export const seasonRepository = defineRepository<SeasonRepository>((context) => ({
  async setPreparationReady(participantRaceId, ready) {
    // La fonction ne rend rien : seule l'erreur compte (`unwrap` lirait
    // l'absence de données comme « aucune ligne »).
    const result = await context.client.rpc('set_preparation_ready', {
      p_participant_race_id: participantRaceId,
      p_ready: ready,
    });
    if (result.error !== null) {
      throw mapPostgrestError(result.error, 'participant_races.setPreparationReady');
    }
  },
}));
