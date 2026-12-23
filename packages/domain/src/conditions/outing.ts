import { z } from 'zod';

import type {
  ConditionsNightRecord,
  ConditionsPointRecord,
  EntitlementRepositories,
  OutingConditionsRepository,
  OutingPointRecord,
  OutingRecord,
  OutingRepository,
} from '@pluka/db';
import {
  OPEN_METEO,
  WEATHER_OUTING_ENGINE_V1,
  plannedDatetime,
  refreshDue,
  weatherEligibility,
  type WeatherEligibility,
  type WeatherEligibilityStatus,
  type WeatherHorizon,
} from '@pluka/weather';

import type { Actor } from '../authorization/organization-role.js';
import type { Capability } from '../entitlements/capabilities.js';
import { notFoundError, parseCommand } from '../errors.js';
import { decideOutingConditions } from '../outings/outings.js';
import type { ConditionsRefreshOutcome } from './race.js';

/**
 * Conditions d'une sortie — WEATHER_CONDITIONS §6, §12, §16, §28 à §32, §103 ;
 * 00_PRODUCT_SPEC §19.4 ; 04_ENTITLEMENTS §36 à §38 ; migration 0124 ;
 * décisions du 2026-12-03.
 *
 * La prévision projetée sur les passages de la sortie : ses points, et ceux
 * que le moteur pose sur la trace environ toutes les heures. Disponible
 * seulement avec le droit (Race Pass ou Pass Édition de la course liée, sur
 * ses deux sorties incluses ; Pass Saison pour toutes), un jour, une heure de
 * départ, une durée, et à J-14 ou moins. Sans le droit, rien d'autre n'est
 * demandé au coureur : compléter sa sortie ne lui ouvrirait pas les
 * Conditions.
 *
 * Une sortie se modifie après un run (§103) : une prévision calculée pour un
 * autre départ ou d'autres passages n'est pas montrée, elle est redemandée.
 * Le fournisseur n'est appelé que par le worker, qui revérifie tout.
 */

export interface OutingConditionsContext {
  readonly repositories: EntitlementRepositories & {
    readonly outingConditions: OutingConditionsRepository;
    readonly outings: Pick<OutingRepository, 'findById' | 'listPoints'>;
  };
  readonly actor: Actor;
  readonly now: () => Date;
  readonly disabledCapabilities?: ReadonlySet<Capability>;
}

export interface OutingConditionsPointView extends ConditionsPointRecord {
  /** Le nom du point de la sortie ; nul pour un point posé sur la trace. */
  readonly label: string | null;
}

export interface OutingConditionsView {
  /** §6, §12 : pourquoi la prévision est, ou non, disponible. */
  readonly status: WeatherEligibilityStatus;
  /**
   * Sans droit, mais avec le Race Pass ou le Pass Édition de la course liée :
   * la sortie n'est pas l'une des deux incluses (04 §36). Le Pass Saison l'ouvrirait.
   */
  readonly notIncluded: boolean;
  readonly daysToStart: number | null;
  /** Le jour où la fenêtre s'ouvre, dans le fuseau de la sortie. */
  readonly opensOn: string | null;
  readonly horizon: WeatherHorizon | null;
  readonly timezone: string;
  readonly startAt: string | null;
  /** La prévision qui décrit la sortie telle qu'elle est ; nulle sinon. */
  readonly forecast: {
    readonly fetchedAt: string;
    readonly completeness: 'unknown' | 'complete' | 'partial';
    readonly points: readonly OutingConditionsPointView[];
    readonly nights: readonly ConditionsNightRecord[];
  } | null;
  /** La dernière prévision a été calculée pour un autre état de la sortie (§103). */
  readonly outdated: boolean;
  /** La dernière mise à jour a échoué depuis la prévision affichée (§90). */
  readonly lastFailureAt: string | null;
  /** La prévision manque, a vieilli ou ne décrit plus la sortie : à redemander (§32). */
  readonly refreshDue: boolean;
  /** §53 et licence du fournisseur : la source se cite à côté de la donnée. */
  readonly attribution: typeof OPEN_METEO.attribution;
}

const outingQuery = z.object({ outingId: z.uuid() }).strict();

interface Loaded {
  readonly outing: OutingRecord;
  readonly waypoints: readonly OutingPointRecord[];
  readonly eligibility: WeatherEligibility;
  readonly notIncluded: boolean;
  readonly now: string;
}

async function load(
  context: OutingConditionsContext,
  input: unknown,
  useCase: string,
): Promise<Loaded> {
  const { outingId } = parseCommand(outingQuery, input, useCase);
  // La RLS ne rend que ses propres sorties : celle d'un autre est introuvable
  // (03_PRIVACY_RLS §120).
  const outing = await context.repositories.outings.findById(outingId);
  if (outing === null) throw notFoundError(useCase, 'sortie');

  const [waypoints, decision] = await Promise.all([
    context.repositories.outings.listPoints(outing.id),
    decideOutingConditions(context, outing),
  ]);
  const now = context.now().toISOString();
  const eligibility = weatherEligibility({
    scope: 'outing',
    now,
    timezone: outing.timezone,
    startAt: outing.plannedStartAt,
    startDate: outing.plannedDate,
    hasPlan: true,
    // 00 §19.4 : la durée situe chaque point ; sans elle, pas de passage.
    passagesKnown:
      outing.plannedDurationSeconds !== null &&
      waypoints.length >= 2 &&
      waypoints.every((point) => point.plannedElapsedSeconds !== null),
    entitled: decision.allowed,
  });
  return {
    outing,
    waypoints,
    eligibility,
    notIncluded: !decision.allowed && decision.reason === 'quota_exceeded',
    now,
  };
}

function waypointIdOf(pointKey: string): string | null {
  return pointKey.startsWith('wp-') ? pointKey.slice(3) : null;
}

/**
 * §103 : la prévision décrit-elle encore la sortie ? Chaque point de la sortie
 * y figure, à la même distance, au passage que donnent son départ et sa durée
 * d'aujourd'hui — et aucun autre. Les points posés sur la trace en découlent.
 * Tous les points géolocalisés d'une sortie reçoivent une prévision
 * (`WEATHER_OUTING_ENGINE_V1`).
 */
function describes(
  points: readonly ConditionsPointRecord[],
  startAt: string,
  waypoints: readonly OutingPointRecord[],
): boolean {
  const forecast = new Map(
    points.flatMap((point) => {
      const id = waypointIdOf(point.pointKey);
      return id === null ? [] : [[id, point] as const];
    }),
  );
  const expected = waypoints.filter((point) => point.latitude !== null && point.longitude !== null);
  if (forecast.size !== expected.length) return false;
  return expected.every((point) => {
    const found = forecast.get(point.id);
    return (
      found !== undefined &&
      point.plannedElapsedSeconds !== null &&
      found.distanceKm === point.distanceKm &&
      Date.parse(found.plannedDatetime) ===
        Date.parse(plannedDatetime(startAt, point.plannedElapsedSeconds))
    );
  });
}

/** Les Conditions d'une sortie, lisibles avec elle. */
export async function getOutingConditions(
  context: OutingConditionsContext,
  input: unknown,
): Promise<OutingConditionsView> {
  const { outing, waypoints, eligibility, notIncluded, now } = await load(
    context,
    input,
    'getOutingConditions',
  );
  const base = {
    status: eligibility.status,
    notIncluded: eligibility.status === 'not_entitled' && notIncluded,
    daysToStart: eligibility.daysToStart,
    opensOn: eligibility.opensOn,
    horizon: eligibility.horizon,
    timezone: outing.timezone,
    startAt: outing.plannedStartAt,
    attribution: OPEN_METEO.attribution,
  };
  const startAt = outing.plannedStartAt;
  // W01, W03 : hors fenêtre, sans droit ou sans passage, rien de personnalisé n'est rendu.
  if (eligibility.status !== 'eligible' || eligibility.horizon === null || startAt === null) {
    return { ...base, forecast: null, outdated: false, lastFailureAt: null, refreshDue: false };
  }

  const conditions = context.repositories.outingConditions;
  const [active, latest] = await Promise.all([
    conditions.activeRun(outing.id),
    conditions.latestRun(outing.id),
  ]);
  const [points, nights] =
    active === null
      ? [[], []]
      : await Promise.all([conditions.listPoints(active.id), conditions.listNights(active.id)]);
  const outdated = active !== null && !describes(points, startAt, waypoints);
  const shown = active !== null && !outdated ? active : null;
  const names = new Map(waypoints.map((point) => [point.id, point.name]));

  return {
    ...base,
    forecast:
      shown === null
        ? null
        : {
            fetchedAt: shown.fetchedAt,
            completeness: shown.completeness,
            points: points.map((point) => {
              const id = waypointIdOf(point.pointKey);
              return { ...point, label: id === null ? null : (names.get(id) ?? null) };
            }),
            nights,
          },
    outdated,
    lastFailureAt:
      latest !== null &&
      latest.status === 'failed' &&
      (shown === null || Date.parse(latest.fetchedAt) > Date.parse(shown.fetchedAt))
        ? latest.fetchedAt
        : null,
    refreshDue:
      outdated ||
      refreshDue(shown?.fetchedAt ?? null, now, eligibility.horizon, WEATHER_OUTING_ENGINE_V1),
  };
}

/**
 * Demande une prévision pour la sortie, seulement quand elle manque, a vieilli
 * ou ne la décrit plus : jamais à chaque affichage (§31, §92).
 */
export async function requestOutingConditionsRefresh(
  context: OutingConditionsContext,
  input: unknown,
): Promise<ConditionsRefreshOutcome> {
  const { outing, waypoints, eligibility, now } = await load(
    context,
    input,
    'requestOutingConditionsRefresh',
  );
  const startAt = outing.plannedStartAt;
  if (eligibility.status !== 'eligible' || eligibility.horizon === null || startAt === null) {
    return { result: 'unavailable', status: eligibility.status };
  }
  const conditions = context.repositories.outingConditions;
  const active = await conditions.activeRun(outing.id);
  if (active !== null) {
    const points = await conditions.listPoints(active.id);
    if (
      describes(points, startAt, waypoints) &&
      !refreshDue(active.fetchedAt, now, eligibility.horizon, WEATHER_OUTING_ENGINE_V1)
    ) {
      return { result: 'fresh' };
    }
  }
  return { result: await conditions.requestRefresh(outing.id) };
}
