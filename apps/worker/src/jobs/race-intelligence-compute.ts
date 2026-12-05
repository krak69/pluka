import type { Json } from '@pluka/db';
import {
  raceIntelligenceInputOf,
  raceIntelligenceSegmentConditionsOf,
  raceIntelligenceWeatherConditionsOf,
  raceIntelligenceWeatherPlanOf,
  type RaceIntelligenceInputResolution,
} from '@pluka/domain';
import {
  RACE_INTELLIGENCE_BETA_3,
  applyRaceIntelligencePrivacyMask,
  calculateRaceIntelligence,
  type RaceIntelligenceConfig,
  type RaceIntelligenceMode,
  type WeatherConditionInput,
  type WeatherSegmentConditionInput,
} from '@pluka/race-intelligence';
import { WEATHER_ENGINE_V1, WeatherProviderError } from '@pluka/weather';

import type { QueueMessage, WorkerPorts } from '../ports.js';
import { loadSharedSeries } from './weather-series.js';

/**
 * Job `race-intelligence.compute` — RACE_INTELLIGENCE §142 à §149, §185, §186 ;
 * migration 0132.
 *
 * 1. le flag coupé, rien n'existe ; une organisation retirée des pilotes ou
 *    une course annulée, rien à calculer ;
 * 2. le snapshot se relit en base (le message ne porte que la course) ;
 * 3. RI15 (flag `weather_b2b_exposure`, J-14) : les nuits des points de
 *    flux, avec les faits de leur prévision, tirés des séries partagées ;
 *    une panne du fournisseur n'empêche pas l'analyse, qui se calcule sans
 *    météo (AGENTS §37) ; avec `weather_b2b_segment_exposure`, les nuits
 *    des tronçons aussi (§87, §88) ;
 * 4. le moteur pur calcule ; le PrivacyMask passe avant toute écriture
 *    publique ; les membres du run vont dans `private` ;
 * 5. l'écriture est une transaction, idempotente sur le hash d'entrée : un
 *    retry ne crée pas de second run (§143).
 *
 * Le mode est décidé ici, jamais par le message : `demo` ne se calcule pas
 * sur des données réelles, `production` est refusé tant que la config n'est
 * pas approuvée (§10.3, §127). Les journaux portent des comptes et des
 * versions, jamais un participant (§149).
 */

export const INSIGHTS_QUEUE = 'pluka_insights';

/** Au-delà, une panne de base s'enregistre comme run échoué. */
export const MAX_RACE_INTELLIGENCE_ATTEMPTS = 3;

export type RaceIntelligenceOutcome =
  | { readonly kind: 'recorded'; readonly runId: string; readonly created: boolean }
  | { readonly kind: 'skipped'; readonly reason: string }
  | { readonly kind: 'retry'; readonly code: string }
  | { readonly kind: 'abandoned'; readonly code: string };

export function isRaceIntelligenceMessage(message: QueueMessage): boolean {
  return typeof message.payload.raceId === 'string' && 'requestedMode' in message.payload;
}

function modeOf(requested: unknown): RaceIntelligenceMode | null {
  if (requested === 'beta' || requested === 'production') return requested;
  return null;
}

export async function handleRaceIntelligenceMessage(
  ports: WorkerPorts,
  message: QueueMessage,
  config: RaceIntelligenceConfig = RACE_INTELLIGENCE_BETA_3,
): Promise<RaceIntelligenceOutcome> {
  const { raceIntelligence, logger } = ports;
  const raceId = message.payload.raceId;
  const mode = modeOf(message.payload.requestedMode);
  if (typeof raceId !== 'string' || mode === null) {
    logger.error('demande Race Intelligence illisible', { msgId: message.msgId });
    return { kind: 'abandoned', code: 'PAYLOAD_INVALID' };
  }
  if (!raceIntelligence.enabled) return { kind: 'skipped', reason: 'flag_off' };

  const startedAt = raceIntelligence.now();
  try {
    const raw = await raceIntelligence.store.input(raceId);
    if (raw === null) return { kind: 'skipped', reason: 'race_missing' };

    // La calibration n'existe pas encore : bêta, sans `calibration_version` (§128).
    const resolution = raceIntelligenceInputOf(raw, mode, config, null);
    if (resolution.kind === 'skipped') {
      if (resolution.reason === 'invalid_snapshot') {
        logger.error('snapshot Race Intelligence illisible', { raceId });
      }
      return { kind: 'skipped', reason: resolution.reason };
    }

    const { conditions: weatherConditions, segments: weatherSegmentConditions } =
      raceIntelligence.weatherEnabled
        ? await weatherConditionsOf(ports, raceId, resolution, config, startedAt)
        : NO_WEATHER;
    const result = calculateRaceIntelligence({
      ...resolution.input,
      weatherConditions,
      weatherSegmentConditions,
    });
    if (result.status === 'error') {
      await raceIntelligence.store.recordFailure(
        raceId,
        mode,
        config.algorithmVersion,
        config.configVersion,
        result.issues[0]?.code ?? 'RI_ERROR',
      );
      logger.warn('Race Intelligence refusé', {
        raceId,
        code: result.issues[0]?.code ?? 'RI_ERROR',
      });
      return { kind: 'skipped', reason: 'refused' };
    }

    const safe = applyRaceIntelligencePrivacyMask(result, config);
    const recorded = await raceIntelligence.store.record(
      raceId,
      { ...safe, startedAt: startedAt.toISOString() } as unknown as Json,
      result.members as unknown as Json,
    );

    logger.info('Race Intelligence calculé', {
      raceId,
      runId: recorded.runId,
      created: recorded.created,
      status: result.status,
      participantCount: result.coverage.participantCount,
      planCount: result.coverage.planCount,
      performanceCount: result.coverage.performanceCount,
      genericCount: result.coverage.genericCount,
      coveragePct: result.coverage.coveragePct,
      flowsReady: result.readiness.flows,
      waypoints: result.waypointFlows.length,
      buckets: result.waypointFlows.reduce((total, flow) => total + flow.buckets.length, 0),
      cutoffs: result.cutoffSummaries.length,
      weatherConditions: weatherConditions.length,
      weatherExposures: result.weatherExposures.length,
      weatherSegmentConditions: weatherSegmentConditions.length,
      weatherSegmentExposures: result.weatherSegmentExposures.length,
      issues: result.issues.map((issue) => issue.code),
      durationMs: raceIntelligence.now().getTime() - startedAt.getTime(),
      algorithmVersion: config.algorithmVersion,
      configVersion: config.configVersion,
    });
    return { kind: 'recorded', runId: recorded.runId, created: recorded.created };
  } catch (error) {
    const name = error instanceof Error ? error.name : 'inconnu';
    if (message.readCount < MAX_RACE_INTELLIGENCE_ATTEMPTS) {
      logger.warn('Race Intelligence en échec, nouvel essai', { raceId, error: name });
      return { kind: 'retry', code: 'DB_UNAVAILABLE' };
    }
    // §186 : le run est marqué échoué ; le dernier run terminé reste l'actuel.
    await raceIntelligence.store
      .recordFailure(raceId, mode, config.algorithmVersion, config.configVersion, 'DB_UNAVAILABLE')
      .catch(() => undefined);
    logger.error('Race Intelligence abandonné', { raceId, error: name });
    return { kind: 'abandoned', code: 'DB_UNAVAILABLE' };
  }
}

interface RaceWeather {
  readonly conditions: WeatherConditionInput[];
  readonly segments: WeatherSegmentConditionInput[];
}

const NO_WEATHER: RaceWeather = { conditions: [], segments: [] };

/**
 * Les Conditions de la course pour RI15, ou rien : hors J-14, sans point
 * situé, ou fournisseur en panne. Une panne de base remonte et se retente.
 */
async function weatherConditionsOf(
  ports: WorkerPorts,
  raceId: string,
  resolution: Extract<RaceIntelligenceInputResolution, { kind: 'ready' }>,
  config: RaceIntelligenceConfig,
  startedAt: Date,
): Promise<RaceWeather> {
  const now = startedAt.toISOString();
  const plan = raceIntelligenceWeatherPlanOf(
    resolution.input,
    resolution.places,
    now,
    config,
    WEATHER_ENGINE_V1,
    {
      segments: ports.raceIntelligence.weatherSegmentsEnabled && config.weather?.segments === true,
    },
  );
  if (plan.kind === 'skipped') return NO_WEATHER;
  try {
    const shared = await loadSharedSeries(
      ports.weather,
      plan.points,
      plan.window,
      plan.horizon,
      now,
      WEATHER_ENGINE_V1,
    );
    const provider = ports.weather.identity.provider;
    return {
      conditions: raceIntelligenceWeatherConditionsOf(
        plan,
        shared.series,
        provider,
        WEATHER_ENGINE_V1,
      ),
      segments: raceIntelligenceSegmentConditionsOf(
        plan,
        shared.series,
        provider,
        WEATHER_ENGINE_V1,
      ),
    };
  } catch (error) {
    if (!(error instanceof WeatherProviderError)) throw error;
    ports.logger.warn('Race Intelligence sans météo : fournisseur indisponible', {
      raceId,
      code: error.code,
      status: error.status,
    });
    return NO_WEATHER;
  }
}
