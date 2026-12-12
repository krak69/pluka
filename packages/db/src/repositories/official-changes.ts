import type { Enum } from '../types.js';
import { defineRepository, type RepositoryContext } from '../repository.js';
import { unwrapMaybe } from '../results.js';

/*
 * Changements officiels qui concernent une participation — migration 0149.
 *
 * Lus sous la session du coureur, par une fonction qui revérifie que la
 * participation est à lui : la valeur d'avant vient d'une version remplacée,
 * que la RLS des faits publiés ne rend plus. Aucune donnée de préparation ;
 * l'organisation n'y a jamais accès.
 */

export interface OfficialFactValue {
  readonly valueText: string | null;
  readonly valueNumber: number | null;
  readonly unit: string | null;
  readonly valueJson: Readonly<Record<string, unknown>> | null;
}

export interface OfficialChangeRecord {
  readonly changeEventId: string;
  readonly publishedAt: string;
  /** `published` (nouvelle version), `revised`, `retired` ou `restored` (0043). */
  readonly changeKind: string;
  readonly severity: Enum<'change_severity'>;
  readonly category: Enum<'fact_category'>;
  /** Nulle pour une première publication. */
  readonly previous: OfficialFactValue | null;
  /** Nulle pour une information retirée. */
  readonly current: OfficialFactValue | null;
  readonly modules: readonly string[];
  /** Le coureur en a pris connaissance. */
  readonly seen: boolean;
}

export interface OfficialChangeRepository {
  /** Les changements de la participation, le plus récent d'abord. */
  list(participantRaceId: string): Promise<readonly OfficialChangeRecord[]>;
  /** Rend le nombre d'impacts passés à « consulté ». */
  acknowledge(participantRaceId: string): Promise<number>;
}

function number(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function valueOf(
  text: string | null,
  value: unknown,
  unit: string | null,
  json: unknown,
): OfficialFactValue | null {
  const valueNumber = number(value);
  const valueJson =
    json !== null && typeof json === 'object' ? (json as Readonly<Record<string, unknown>>) : null;
  if (text === null && valueNumber === null && unit === null && valueJson === null) return null;
  return { valueText: text, valueNumber, unit, valueJson };
}

export const officialChangeRepository = defineRepository<OfficialChangeRepository>((context) => ({
  async list(participantRaceId) {
    const rows = unwrapMaybe(
      await context.client.rpc('list_official_changes', {
        p_participant_race_id: participantRaceId,
      }),
      'list_official_changes',
    );

    return (rows ?? []).map((row) => ({
      changeEventId: row.change_event_id,
      publishedAt: row.published_at,
      changeKind: row.change_kind,
      severity: row.severity,
      category: row.category,
      previous: valueOf(
        row.previous_text,
        row.previous_number,
        row.previous_unit,
        row.previous_json,
      ),
      current: valueOf(row.new_text, row.new_number, row.new_unit, row.new_json),
      modules: row.modules ?? [],
      seen: row.seen === true,
    }));
  },

  async acknowledge(participantRaceId) {
    const data = unwrapMaybe(
      await context.client.rpc('acknowledge_official_changes', {
        p_participant_race_id: participantRaceId,
      }),
      'acknowledge_official_changes',
    );
    return typeof data === 'number' ? data : 0;
  },
}));

export interface OfficialChangeRepositories {
  readonly officialChanges: OfficialChangeRepository;
}

export function createOfficialChangeRepositories(
  context: RepositoryContext,
): OfficialChangeRepositories {
  return { officialChanges: officialChangeRepository(context) };
}
