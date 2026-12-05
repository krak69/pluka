import { createHash } from 'node:crypto';

import type { RaceIntelligenceInput } from './contracts.js';
import { byText } from './math.js';

/**
 * Input hash — RACE_INTELLIGENCE §97, §143.
 *
 * Course, points, barrières, vagues, inscrits, Plans et versions, signaux
 * utilisés, Conditions et âge de leur prévision (RI15), versions
 * d'algorithme, de config et de calibration, et le mode.
 * Les données privées sont canonicalisées ici ; seul le hash sort.
 */

/** JSON aux clés triées : même entrée, même chaîne, quel que soit l'ordre d'écriture. */
export function canonicalize(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => byText(left, right));
    return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonicalize(entry)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

export function computeRaceIntelligenceInputHash(input: RaceIntelligenceInput): string {
  const { race } = input;
  const segmentsRead = input.config.weather?.segments === true;
  const payload = {
    algorithmVersion: input.config.algorithmVersion,
    configVersion: input.config.configVersion,
    calibrationVersion: input.calibrationVersion,
    mode: input.mode,
    race: {
      raceId: race.raceId,
      timezone: race.timezone,
      startDatetime: Date.parse(race.startDatetime),
      waves: [...race.waves]
        .map((wave) => ({ ...wave, startDatetime: Date.parse(wave.startDatetime) }))
        .sort((left, right) => byText(left.id, right.id)),
      waypoints: [...race.waypoints].sort((left, right) => byText(left.id, right.id)),
      // beta.3 seulement : le hash d'une version qui ne lit pas les tronçons ne change pas.
      ...(segmentsRead
        ? { segments: [...(race.segments ?? [])].sort((left, right) => byText(left.id, right.id)) }
        : {}),
      cutoffs: [...race.cutoffs]
        .map((cutoff) => ({ ...cutoff, cutoffDatetime: Date.parse(cutoff.cutoffDatetime) }))
        .sort((left, right) => byText(left.id, right.id)),
    },
    participants: [...input.participants]
      .map((participant) => ({
        ...participant,
        effectiveStartDatetime: Date.parse(participant.effectiveStartDatetime),
      }))
      .sort((left, right) => byText(left.participantRaceId, right.participantRaceId)),
    planAnchors: [...input.planAnchors]
      .map((anchor) => ({
        ...anchor,
        waypoints: [...anchor.waypoints].sort((left, right) =>
          byText(left.raceWaypointId, right.raceWaypointId),
        ),
      }))
      .sort((left, right) => byText(left.racePlanId, right.racePlanId)),
    performanceSignals: [...input.performanceSignals].sort((left, right) =>
      byText(left.signalId, right.signalId),
    ),
    weatherConditions: [...(input.weatherConditions ?? [])]
      .map((condition) => ({
        ...condition,
        startDatetime: Date.parse(condition.startDatetime),
        endDatetime: Date.parse(condition.endDatetime),
        providerUpdatedAt: Date.parse(condition.providerUpdatedAt),
      }))
      .sort(
        (left, right) =>
          byText(left.raceWaypointId, right.raceWaypointId) ||
          left.startDatetime - right.startDatetime ||
          byText(left.conditionType, right.conditionType),
      ),
    ...(segmentsRead
      ? {
          weatherSegmentConditions: segmentConditionsOf(input),
        }
      : {}),
  };
  return createHash('sha256').update(canonicalize(payload)).digest('hex');
}

function segmentConditionsOf(input: RaceIntelligenceInput) {
  return [...(input.weatherSegmentConditions ?? [])]
    .map((condition) => ({
      ...condition,
      startDatetime: Date.parse(condition.startDatetime),
      endDatetime: Date.parse(condition.endDatetime),
      providerUpdatedAt: Date.parse(condition.providerUpdatedAt),
    }))
    .sort(
      (left, right) =>
        byText(left.raceSegmentId, right.raceSegmentId) ||
        left.startDatetime - right.startDatetime ||
        byText(left.conditionType, right.conditionType),
    );
}
