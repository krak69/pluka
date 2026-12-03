import {
  WEATHER_OUTING_ENGINE_V1,
  WeatherProviderError,
  assembleWeatherRoutePoints,
  buildOutingRun,
  planWeatherRoutePoints,
  weatherEligibility,
  type BuiltRun,
  type FetchedSeries,
  type TimelinePoint,
  type TracePosition,
  type WeatherEngineConfig,
  type WeatherTimeline,
} from '@pluka/weather';

import { normalizeError } from '../errors.js';
import type {
  QueueMessage,
  WeatherOuting,
  WeatherOutingRunRecord,
  WeatherPorts,
  WorkerPorts,
} from '../ports.js';
import {
  MAX_WEATHER_ATTEMPTS,
  passingProviderFailure,
  type WeatherRefreshOutcome,
} from './weather-refresh.js';

/**
 * Job `weather.refresh` d'une sortie — WEATHER_CONDITIONS §16, §19 à §21, §28
 * à §32, §90 ; 00_PRODUCT_SPEC §19.4 ; 0124.
 *
 * Le coureur ouvre sa sortie, sa prévision manque, a vieilli ou ne la décrit
 * plus : l'app demande un rafraîchissement (`request_outing_weather_refresh`).
 * Ici :
 *
 * 1. la sortie doit exister, avec son heure de départ et ses passages ;
 * 2. la fenêtre J-14 et les droits du coureur sont revérifiés : aucun appel au
 *    fournisseur sans eux (§6, §10) ;
 * 3. les points que le moteur ajoute environ toutes les heures sont placés sur
 *    la vraie trace ; un point qui ne peut pas l'être est écarté (§21) ;
 * 4. tous les points sont demandés au fournisseur, sur la durée de la sortie :
 *    ils ne servent qu'à elle, rien n'est partagé ;
 * 5. le run est enregistré avec ses nuits ; l'ancien reste, `stale` (§29).
 *
 * La sortie n'est jamais modifiée. Une panne du fournisseur se retente, puis
 * s'enregistre comme run échoué ; le dernier run réussi reste affiché (§90).
 * Les journaux ne portent ni le coureur ni ses heures.
 */

/** Une heure de marge de part et d'autre : la série encadre chaque passage. */
const MARGIN_MS = 3600 * 1000;

export function isOutingWeatherRefreshMessage(message: QueueMessage): boolean {
  return typeof message.payload.outingId === 'string';
}

/** Les points de la sortie avec leur passage ; null si l'un d'eux n'en a pas. */
function timelinePoints(outing: WeatherOuting): readonly TimelinePoint[] | null {
  if (outing.durationSeconds === null || outing.points.length < 2) return null;
  const points: TimelinePoint[] = [];
  for (const point of outing.points) {
    if (point.elapsedSeconds === null) return null;
    points.push({
      ...point,
      elapsedSeconds: point.elapsedSeconds,
      departureElapsedSeconds: point.elapsedSeconds,
    });
  }
  return points;
}

/** Les distances lues sur la trace, rendues à la clé du point virtuel qui les a demandées. */
function positionsOf(
  requests: readonly { readonly pointKey: string; readonly distanceKm: number }[],
  placed: readonly {
    readonly distanceKm: number;
    readonly latitude: number;
    readonly longitude: number;
    readonly altitudeM: number | null;
  }[],
): ReadonlyMap<string, TracePosition | null> {
  return new Map(
    requests.map((request) => {
      const found = placed.find((entry) => Math.abs(entry.distanceKm - request.distanceKm) < 1e-6);
      return [
        request.pointKey,
        found === undefined
          ? null
          : { latitude: found.latitude, longitude: found.longitude, altitudeM: found.altitudeM },
      ] as const;
    }),
  );
}

function recordOf(
  ports: WeatherPorts,
  timeline: WeatherTimeline,
  run: BuiltRun,
  config: WeatherEngineConfig,
  fetchedAt: string,
  failureCode: string | null,
): WeatherOutingRunRecord {
  return {
    outingId: timeline.scopeId,
    startAt: timeline.startAt,
    timezone: timeline.timezone,
    ...ports.identity,
    conditionsEngineVersion: config.conditionsEngineVersion,
    routePointsVersion: config.routePoints.version,
    astronomyVersion: config.astronomy.version,
    inputHash: run.inputHash,
    fetchedAt,
    completeness: failureCode === null ? run.completeness : 'failed',
    failureCode,
    inputSnapshot: run.inputSnapshot,
  };
}

export async function handleOutingWeatherRefreshMessage(
  ports: WorkerPorts,
  message: QueueMessage,
  config: WeatherEngineConfig = WEATHER_OUTING_ENGINE_V1,
): Promise<WeatherRefreshOutcome> {
  const outingId = message.payload.outingId;
  if (typeof outingId !== 'string') {
    ports.logger.error('demande météo de sortie illisible', { msgId: message.msgId });
    return { kind: 'abandoned', code: 'PAYLOAD_INVALID' };
  }

  const weather = ports.weather;
  try {
    const now = weather.now().toISOString();
    const outing = await weather.store.outing(outingId);
    if (outing === null) return { kind: 'skipped', reason: 'outing_missing' };
    if (outing.startAt === null) return { kind: 'skipped', reason: 'no_start' };
    const points = timelinePoints(outing);
    if (points === null) return { kind: 'skipped', reason: 'no_passages' };

    const entitled = await weather.outingEntitled(outing.userId, {
      id: outing.outingId,
      linkedParticipantRaceId: outing.linkedParticipantRaceId,
    });
    const eligibility = weatherEligibility({
      scope: 'outing',
      now,
      timezone: outing.timezone,
      startAt: outing.startAt,
      startDate: null,
      hasPlan: true,
      passagesKnown: true,
      entitled,
    });
    if (eligibility.status !== 'eligible') return { kind: 'skipped', reason: eligibility.status };

    const timeline: WeatherTimeline = {
      scope: 'outing',
      scopeId: outing.outingId,
      startAt: outing.startAt,
      timezone: outing.timezone,
      points,
      geometryKey: outing.geometryKey,
    };
    const plan = planWeatherRoutePoints(timeline, config);
    const placed = await weather.store.outingTracePositions(
      outing.outingId,
      plan.virtual.map((request) => request.distanceKm),
    );
    const positions = positionsOf(plan.virtual, placed);
    const located = assembleWeatherRoutePoints(timeline, plan, positions).points;
    if (located.length === 0) return { kind: 'skipped', reason: 'no_points' };

    const series = new Map<string, FetchedSeries>();
    try {
      const times = located.map((point) => Date.parse(point.plannedDatetime));
      const response = await weather.provider.getSeries({
        locations: located.map((point) => ({
          key: point.pointKey,
          latitude: point.latitude,
          longitude: point.longitude,
          elevationM: point.routeAltitudeM,
        })),
        from: new Date(Math.min(...times) - MARGIN_MS).toISOString(),
        to: new Date(Math.max(...times) + MARGIN_MS).toISOString(),
      });
      for (const point of located) {
        const found = response.series.get(point.pointKey);
        if (found !== undefined) {
          series.set(point.pointKey, { series: found, fetchedAt: response.fetchedAt });
        }
      }
    } catch (error) {
      if (!(error instanceof WeatherProviderError)) throw error;
      if (passingProviderFailure(error) && message.readCount < MAX_WEATHER_ATTEMPTS) {
        ports.logger.warn('fournisseur météo indisponible, nouvel essai', {
          outingId: outing.outingId,
          code: error.code,
          status: error.status,
        });
        return { kind: 'retry', code: `PROVIDER_${error.code.toUpperCase()}` };
      }
      // §90 : l'échec est enregistré ; le dernier run réussi reste l'actif.
      const failed = buildOutingRun(timeline, positions, new Map(), weather.identity, config);
      const runId = await weather.store.recordOutingRun(
        recordOf(weather, timeline, failed, config, now, `provider_${error.code}`),
        [],
        [],
      );
      ports.logger.error('prévision météo de sortie en échec', {
        outingId: outing.outingId,
        code: error.code,
        status: error.status,
      });
      return runId === null
        ? { kind: 'skipped', reason: 'outing_changed' }
        : { kind: 'recorded', runId, completeness: 'failed', fetched: 0 };
    }

    const run = buildOutingRun(timeline, positions, series, weather.identity, config);
    const failed = run.completeness === 'failed' || run.fetchedAt === null;
    const runId = await weather.store.recordOutingRun(
      recordOf(weather, timeline, run, config, run.fetchedAt ?? now, failed ? 'no_forecast' : null),
      failed ? [] : run.points,
      failed ? [] : run.nights,
    );
    if (runId === null) return { kind: 'skipped', reason: 'outing_changed' };

    ports.logger.info('prévision météo de sortie enregistrée', {
      outingId: outing.outingId,
      completeness: failed ? 'failed' : run.completeness,
      points: run.points.length,
      unplaced: run.issues.length,
    });
    return {
      kind: 'recorded',
      runId,
      completeness: failed ? 'failed' : run.completeness,
      fetched: located.length,
    };
  } catch (error) {
    const normalized = normalizeError(error);
    ports.logger.error('rafraîchissement météo de sortie en échec', {
      outingId,
      code: normalized.code,
      kind: normalized.kind,
    });
    return normalized.kind === 'permanent'
      ? { kind: 'abandoned', code: normalized.code }
      : { kind: 'retry', code: normalized.code };
  }
}
