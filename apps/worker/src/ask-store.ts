import type { PlukaClient } from '@pluka/db';
import type { AskChunk, AskFact } from '@pluka/sources';

import { transient } from './errors.js';
import type { AskStore } from './ports.js';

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
