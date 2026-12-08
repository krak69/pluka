import type { PlukaClient } from '@pluka/db';
import type { AskChunk, AskFact, AskQuantityItem } from '@pluka/sources';

import { transient } from './errors.js';
import type { AskPersonalRecord, AskStore } from './ports.js';

/**
 * Adaptateur de Demander à PLUKA — migration 0138.
 *
 * Deux fonctions `worker_*`, réservées à `service_role` : les preuves
 * autorisées d'une question, puis la réponse et ses citations, que la base
 * revérifie contre la course.
 */

type RpcClient = {
  rpc(name: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
};

function call(client: PlukaClient): RpcClient {
  return client as unknown as RpcClient;
}

function unwrap(result: { data: unknown; error: unknown }, operation: string): unknown {
  if (result.error !== null && result.error !== undefined) {
    throw transient('DB_UNAVAILABLE', `${operation} a échoué`, result.error);
  }
  return result.data;
}

type Row = Record<string, unknown>;

const text = (value: unknown): string | null => (typeof value === 'string' ? value : null);
const num = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;
const rows = (value: unknown): Row[] =>
  Array.isArray(value)
    ? value.filter((item): item is Row => typeof item === 'object' && item !== null)
    : [];
/** `numeric` arrive en nombre ou en texte selon le pilote : les deux se lisent. */
const decimal = (value: unknown): number | null => {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
};
const items = (value: unknown): AskQuantityItem[] =>
  rows(value).map((item) => ({
    label: text(item['label']) ?? '',
    quantity: decimal(item['quantity']),
    unit: text(item['unit']),
  }));

/** Le contexte personnel d'une question (0144), lu tel quel ; les droits se jugent après. */
export function personalRecordOf(data: unknown): AskPersonalRecord | null {
  if (data === null || typeof data !== 'object') return null;
  const row = data as Row;
  const userId = text(row['userId']);
  const participantRaceId = text(row['participantRaceId']);
  if (userId === null || participantRaceId === null) return null;
  const race = (row['race'] ?? {}) as Row;
  const plan = row['plan'] as Row | null | undefined;
  const conditions = row['conditions'] as Row | null | undefined;
  const racePlanId = plan == null ? null : text(plan['racePlanId']);
  const weatherRunId = conditions == null ? null : text(conditions['weatherRunId']);

  return {
    userId,
    participantRaceId,
    startDatetime: text(race['startDatetime']),
    timezone: text(race['timezone']) ?? 'Europe/Paris',
    plan:
      plan == null || racePlanId === null
        ? null
        : {
            racePlanId,
            version: num(plan['version']) ?? 1,
            targetDurationSeconds: num(plan['targetDurationSeconds']),
            plannedFinishAt: text(plan['plannedFinishAt']),
            waypoints: rows(plan['waypoints']).map((point) => ({
              name: text(point['name']) ?? 'Point',
              type: text(point['type']) ?? 'other',
              distanceKm: decimal(point['distanceKm']),
              elevationGainM: num(point['elevationGainM']),
              plannedArrivalAt: text(point['plannedArrivalAt']),
              elapsedSeconds: num(point['elapsedSeconds']),
              stopSeconds: num(point['stopSeconds']),
              cutoffAt: text(point['cutoffAt']),
              cutoffBasis: text(point['cutoffBasis']),
              marginSeconds: num(point['marginSeconds']),
              marginStatus: text(point['marginStatus']),
            })),
          },
    nutrition: rows(row['nutrition']).map((point) => ({
      label: text(point['label']) ?? 'Point',
      plannedAt: text(point['plannedAt']),
      distanceKm: decimal(point['distanceKm']),
      items: rows(point['items']).map((item) => ({
        label: text(item['label']) ?? '',
        quantity: decimal(item['quantity']),
        unit: text(item['unit']),
        action: text(item['action']) ?? 'consume',
      })),
    })),
    bags: rows(row['bags']).map((bag) => ({
      name: text(bag['name']) ?? 'Sac',
      type: text(bag['type']) ?? 'other',
      waypoint: text(bag['waypoint']),
      items: items(bag['items']),
    })),
    assistance: rows(row['assistance']).map((point) => ({
      waypoint: text(point['waypoint']) ?? 'Point',
      plannedAt: text(point['plannedAt']),
      windowBeforeMinutes: num(point['windowBeforeMinutes']),
      windowAfterMinutes: num(point['windowAfterMinutes']),
      items: items(point['items']),
    })),
    conditions:
      conditions == null || weatherRunId === null
        ? null
        : {
            weatherRunId,
            fetchedAt: text(conditions['fetchedAt']) ?? '',
            points: rows(conditions['points']).map((point) => ({
              name: text(point['name']),
              distanceKm: decimal(point['distanceKm']),
              altitudeM: num(point['altitudeM']),
              plannedAt: text(point['plannedAt']),
              temperatureC: decimal(point['temperatureC']),
              apparentTemperatureC: decimal(point['apparentTemperatureC']),
              precipitationProbabilityPct: decimal(point['precipitationProbabilityPct']),
              precipitationMm: decimal(point['precipitationMm']),
              windKmh: decimal(point['windKmh']),
              gustKmh: decimal(point['gustKmh']),
            })),
          },
  };
}

export function createAskStore(client: PlukaClient): AskStore {
  return {
    async context(messageId) {
      const operation = 'worker_ask_context';
      const data = unwrap(
        await call(client).rpc(operation, { p_message_id: messageId }),
        operation,
      );
      if (data === null || typeof data !== 'object') return null;
      const row = data as Row;
      const race = (row['race'] ?? {}) as Row;

      const facts: AskFact[] = rows(row['facts']).flatMap((fact) => {
        const id = text(fact['factVersionId']);
        return id === null
          ? []
          : [
              {
                factVersionId: id,
                category: text(fact['category']) ?? '',
                factKey: text(fact['factKey']) ?? '',
                value: text(fact['value']),
                trustLevel: text(fact['trustLevel']) ?? '',
              },
            ];
      });
      const chunks: AskChunk[] = rows(row['chunks']).flatMap((chunk) => {
        const id = text(chunk['chunkId']);
        const content = text(chunk['content']);
        return id === null || content === null
          ? []
          : [
              {
                chunkId: id,
                sourceTitle: text(chunk['sourceTitle']) ?? 'Document de la course',
                pageStart: num(chunk['pageStart']),
                pageEnd: num(chunk['pageEnd']),
                sectionLabel: text(chunk['sectionLabel']),
                content,
              },
            ];
      });

      return {
        answerStatus: text(row['answerStatus']) ?? 'none',
        question: text(row['question']) ?? '',
        race: {
          name: text(race['name']) ?? '',
          distanceKm: num(race['distanceKm']),
          startDatetime: text(race['startDatetime']) ?? '',
          timezone: text(race['timezone']) ?? '',
        },
        facts,
        chunks,
      };
    },

    async personalContext(messageId) {
      const operation = 'worker_ask_personal_context';
      return personalRecordOf(
        unwrap(await call(client).rpc(operation, { p_message_id: messageId }), operation),
      );
    },

    async record(messageId, answer) {
      const operation = 'worker_record_ask_answer';
      unwrap(
        await call(client).rpc(operation, {
          p_message_id: messageId,
          p_status: answer.status,
          p_content: answer.text,
          p_citations: answer.citations,
          p_ai_model: answer.model,
          p_prompt_version: answer.promptVersion,
          p_input_tokens: answer.inputTokens,
          p_output_tokens: answer.outputTokens,
          p_theme: answer.theme,
        }),
        operation,
      );
    },
  };
}
