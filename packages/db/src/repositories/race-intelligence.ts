import type { Json } from '../generated/database.types.js';
import { defineRepository, type RepositoryContext } from '../repository.js';
import { unwrap, unwrapMaybe } from '../results.js';

/*
 * Race Intelligence bêta — migration 0132 ; RACE_INTELLIGENCE §185 à §190 ;
 * 03_PRIVACY_RLS §68 à §74.
 *
 * L'organisation lit par `organizer_race_intelligence` : un payload déjà
 * agrégé et masqué. Le worker lit et écrit par les fonctions `worker_*`,
 * réservées à `service_role`. Aucune lecture directe des tables.
 */

export interface RaceIntelligencePilotRecord {
  readonly enabledAt: string;
}

export interface RaceIntelligenceRepository {
  /** Le payload sûr d'une course. Membres de l'organisation et équipe PLUKA. */
  readForOrganizer(raceId: string): Promise<Json>;
  /** Nul : l'organisation n'est pas pilote. */
  pilot(organizationId: string): Promise<RaceIntelligencePilotRecord | null>;
  /** Console admin, pluka_admin seulement. */
  setPilot(organizationId: string, enabled: boolean): Promise<void>;
  /** RI17 (0137) : course, points, vagues et prévision avant départ. pluka_admin. */
  backtestInput(raceId: string): Promise<Json>;
  recordBacktest(record: RaceIntelligenceBacktestRecord): Promise<string>;
  backtests(raceId: string): Promise<Json>;
  deleteBacktest(backtestId: string): Promise<void>;
}

export interface RaceIntelligenceBacktestRecord {
  readonly raceId: string;
  readonly runId: string;
  readonly sourceLabel: string;
  readonly rightsConfirmed: boolean;
  readonly rowCount: number;
  readonly report: Json;
}

export interface RaceIntelligenceWorkerRepository {
  /** Le snapshot d'entrée brut d'une course ; nul si elle n'existe plus. */
  input(raceId: string): Promise<Json | null>;
  record(raceId: string, run: Json, members: Json): Promise<{ runId: string; created: boolean }>;
  recordFailure(
    raceId: string,
    mode: 'demo' | 'beta' | 'production',
    algorithmVersion: string,
    configVersion: string,
    failureCode: string,
  ): Promise<void>;
}

export const raceIntelligenceRepository = defineRepository<RaceIntelligenceRepository>(
  (context) => ({
    async readForOrganizer(raceId) {
      return unwrap(
        await context.client.rpc('organizer_race_intelligence', { p_race_id: raceId }),
        'organizer_race_intelligence',
      );
    },

    async pilot(organizationId) {
      const row = unwrapMaybe(
        await context.client.rpc('race_intelligence_pilot', { p_organization_id: organizationId }),
        'race_intelligence_pilot',
      ) as unknown as { enabledAt?: string } | null;
      return row === null || typeof row.enabledAt !== 'string'
        ? null
        : { enabledAt: row.enabledAt };
    },

    async setPilot(organizationId, enabled) {
      unwrapMaybe(
        await context.client.rpc('admin_set_race_intelligence_pilot', {
          p_organization_id: organizationId,
          p_enabled: enabled,
        }),
        'admin_set_race_intelligence_pilot',
      );
    },

    async backtestInput(raceId) {
      return unwrap(
        await context.client.rpc('admin_race_intelligence_backtest_input', { p_race_id: raceId }),
        'admin_race_intelligence_backtest_input',
      );
    },

    async recordBacktest(record) {
      return unwrap(
        await context.client.rpc('admin_record_race_intelligence_backtest', {
          p_race_id: record.raceId,
          p_run_id: record.runId,
          p_source_label: record.sourceLabel,
          p_rights_confirmed: record.rightsConfirmed,
          p_row_count: record.rowCount,
          p_report: record.report,
        }),
        'admin_record_race_intelligence_backtest',
      );
    },

    async backtests(raceId) {
      return unwrap(
        await context.client.rpc('admin_race_intelligence_backtests', { p_race_id: raceId }),
        'admin_race_intelligence_backtests',
      );
    },

    async deleteBacktest(backtestId) {
      unwrapMaybe(
        await context.client.rpc('admin_delete_race_intelligence_backtest', {
          p_backtest_id: backtestId,
        }),
        'admin_delete_race_intelligence_backtest',
      );
    },
  }),
);

export const raceIntelligenceWorkerRepository = defineRepository<RaceIntelligenceWorkerRepository>(
  (context) => ({
    async input(raceId) {
      return (
        unwrapMaybe(
          await context.client.rpc('worker_race_intelligence_input', { p_race_id: raceId }),
          'worker_race_intelligence_input',
        ) ?? null
      );
    },

    async record(raceId, run, members) {
      const row = unwrap(
        await context.client.rpc('worker_record_race_intelligence_run', {
          p_race_id: raceId,
          p_run: run,
          p_members: members,
        }),
        'worker_record_race_intelligence_run',
      ) as unknown as { runId: string; created: boolean };
      return { runId: row.runId, created: row.created };
    },

    async recordFailure(raceId, mode, algorithmVersion, configVersion, failureCode) {
      unwrapMaybe(
        await context.client.rpc('worker_record_race_intelligence_failure', {
          p_race_id: raceId,
          p_mode: mode,
          p_algorithm_version: algorithmVersion,
          p_config_version: configVersion,
          p_failure_code: failureCode,
        }),
        'worker_record_race_intelligence_failure',
      );
    },
  }),
);

export interface RaceIntelligenceRepositories {
  readonly raceIntelligence: RaceIntelligenceRepository;
}

export function createRaceIntelligenceRepositories(
  context: RepositoryContext,
): RaceIntelligenceRepositories {
  return { raceIntelligence: raceIntelligenceRepository(context) };
}
