import {
  ASK_PROMPT_VERSION,
  ASK_THEME_KEYS,
  askEvidenceOf,
  askInstructions,
  askOutcomeOf,
  type AskCitation,
  type AskConditions,
  type AskPersonalContext,
} from '@pluka/sources';
import { weatherEligibility } from '@pluka/weather';

import { normalizeError } from '../errors.js';
import type { AskAccess, AskPersonalRecord, QueueMessage, WorkerPorts } from '../ports.js';

/**
 * Job `ask.answer` — Demander à PLUKA ; 00 §22, 01 §19, SOURCES_EXTRACTION
 * §47 à §49 ; migration 0138.
 *
 * 1. la question et ses preuves autorisées se relisent en base ;
 * 2. sans preuve, la réponse est « non trouvée » ; le modèle, s'il est
 *    configuré, ne sert alors qu'à classer la question (0139) ;
 * 3. sans fournisseur configuré, ou après trois échecs, la question est
 *    close comme « indisponible » : rien n'est inventé (AGENTS §37, §38) ;
 * 4. une réponse qui ne cite aucune preuve fournie devient « non trouvée » ;
 * 5. (0144) un coureur premium fait lire aussi son Plan, sa nutrition, ses sacs
 *    et son assistance ; ses Conditions seulement entre J-14 et le départ.
 *    Les droits se décident dans le domaine à chaque réponse (AC-ASK-05).
 *
 * Les journaux portent l'identifiant du message et des comptes, jamais la
 * question ni la réponse (AGENTS §62).
 */

export const ASK_QUEUE = 'pluka_ask';
export const MAX_ASK_ATTEMPTS = 3;
export const ASK_UNAVAILABLE_TEXT =
  'PLUKA ne peut pas répondre pour le moment. Repose ta question un peu plus tard.';

export type AskOutcomeKind =
  | { readonly kind: 'recorded'; readonly status: 'answered' | 'not_found' | 'unavailable' }
  | { readonly kind: 'skipped'; readonly reason: string }
  | { readonly kind: 'retry'; readonly code: string }
  | { readonly kind: 'abandoned'; readonly code: string };

export function isAskMessage(message: QueueMessage): boolean {
  return (
    typeof message.payload.messageId === 'string' &&
    typeof message.payload.idempotencyKey === 'string' &&
    message.payload.idempotencyKey.startsWith('ask.answer:')
  );
}

const NO_CITATIONS: readonly AskCitation[] = [];

/**
 * Ce que le modèle lit du coureur — 0144, 04 §84 à §86, AC-ASK-04/05. Pur.
 *
 * Sans `ask.personal_context`, ou sans Plan actif : rien. Les Conditions
 * suivent leur propre règle — flag, `conditions.race.read`, fenêtre J-14 :
 * avant, PLUKA dit seulement quand elles ouvrent ; après le départ, rien.
 */
export function personalContextOf(
  record: AskPersonalRecord | null,
  access: AskAccess,
  options: { readonly conditionsEnabled: boolean; readonly now: Date },
): AskPersonalContext | undefined {
  if (record === null || record.plan === null || !access.personal) return undefined;

  let conditions: AskConditions | undefined;
  if (options.conditionsEnabled && access.conditions) {
    const eligibility = weatherEligibility({
      scope: 'race_plan',
      now: options.now.toISOString(),
      timezone: record.timezone,
      startAt: record.startDatetime,
      startDate: null,
      hasPlan: true,
      entitled: true,
    });
    if (eligibility.status === 'too_early' && eligibility.opensOn !== null) {
      conditions = { status: 'not_yet', opensOn: eligibility.opensOn };
    } else if (eligibility.status === 'eligible') {
      conditions =
        record.conditions === null
          ? { status: 'unavailable' }
          : { status: 'available', ...record.conditions };
    }
  }

  return {
    racePlanId: record.plan.racePlanId,
    planVersion: record.plan.version,
    timezone: record.timezone,
    targetDurationSeconds: record.plan.targetDurationSeconds,
    plannedFinishAt: record.plan.plannedFinishAt,
    waypoints: record.plan.waypoints,
    nutrition: record.nutrition,
    bags: record.bags,
    assistance: record.assistance,
    ...(conditions === undefined ? {} : { conditions }),
  };
}

export async function handleAskMessage(
  ports: WorkerPorts,
  message: QueueMessage,
): Promise<AskOutcomeKind> {
  const { ask, ai, logger } = ports;
  const messageId = message.payload.messageId;
  if (typeof messageId !== 'string') return { kind: 'abandoned', code: 'PAYLOAD_INVALID' };

  try {
    const context = await ask.context(messageId);
    if (context === null) return { kind: 'skipped', reason: 'message_absent' };
    if (context.answerStatus !== 'pending') return { kind: 'skipped', reason: 'deja_repondu' };

    const unavailable = async (code: string): Promise<AskOutcomeKind> => {
      await ask.record(messageId, {
        status: 'unavailable',
        text: ASK_UNAVAILABLE_TEXT,
        citations: NO_CITATIONS,
        model: null,
        promptVersion: ASK_PROMPT_VERSION,
        inputTokens: null,
        outputTokens: null,
        theme: null,
      });
      logger.warn('question sans réponse', { messageId, code });
      return { kind: 'recorded', status: 'unavailable' };
    };

    // 0144 : les données du coureur, si ses droits les ouvrent — relus ici, jamais reçus du client.
    const record = await ask.personalContext(messageId);
    const personal =
      record === null
        ? undefined
        : personalContextOf(record, await ask.access(record.userId, record.participantRaceId), {
            conditionsEnabled: ask.conditionsEnabled,
            now: ask.now(),
          });
    const evidence = askEvidenceOf(personal === undefined ? context : { ...context, personal });
    // Sans preuve et sans fournisseur : non trouvée, sans thème. Avec un
    // fournisseur, le modèle est appelé pour classer la question (0139) ; il
    // ne peut rien citer, la réponse reste « non trouvée ».
    if (evidence.length === 0 && ai === null) {
      const outcome = askOutcomeOf({ status: 'not_found' }, evidence);
      await ask.record(messageId, {
        status: 'not_found',
        text: outcome.text,
        citations: NO_CITATIONS,
        model: null,
        promptVersion: ASK_PROMPT_VERSION,
        inputTokens: null,
        outputTokens: null,
        theme: null,
      });
      logger.info('question sans preuve', { messageId });
      return { kind: 'recorded', status: 'not_found' };
    }

    if (ai === null) return await unavailable('AI_NOT_CONFIGURED');

    let result;
    try {
      result = await ai.provider.answerFromEvidence({
        instructions: askInstructions(context.race, personal !== undefined),
        question: context.question,
        evidence,
        themes: ASK_THEME_KEYS,
      });
    } catch (error) {
      const normalized = normalizeError(error);
      if (normalized.kind === 'transient' && message.readCount < MAX_ASK_ATTEMPTS) {
        logger.warn('fournisseur IA en échec, nouvel essai', { messageId, code: normalized.code });
        return { kind: 'retry', code: normalized.code };
      }
      return await unavailable(normalized.code);
    }

    const outcome = askOutcomeOf(result.answer, evidence);
    await ask.record(messageId, {
      status: outcome.status,
      text: outcome.text,
      citations: outcome.status === 'answered' ? outcome.citations : NO_CITATIONS,
      model: result.model.model,
      promptVersion: ASK_PROMPT_VERSION,
      inputTokens: result.usage?.inputTokens ?? null,
      outputTokens: result.usage?.outputTokens ?? null,
      theme: outcome.theme,
    });
    logger.info('question répondue', {
      messageId,
      status: outcome.status,
      evidence: evidence.length,
      personal: personal !== undefined,
      citations: outcome.status === 'answered' ? outcome.citations.length : 0,
    });
    return { kind: 'recorded', status: outcome.status };
  } catch (error) {
    // Base indisponible : le message reviendra.
    const normalized = normalizeError(error);
    logger.error('question non traitée', { messageId, code: normalized.code });
    return message.readCount < MAX_ASK_ATTEMPTS + 2
      ? { kind: 'retry', code: normalized.code }
      : { kind: 'abandoned', code: normalized.code };
  }
}
