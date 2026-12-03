import { distanceSplits, PLAN_ENGINE_V1, type DistanceSplit } from '@pluka/plan-engine';

import { can } from '../entitlements/resolver.js';
import { resolveEntitlements } from '../entitlements/use-cases.js';
import { notFoundError, parseCommand } from '../errors.js';
import { getActivePlanQuerySchema } from './commands.js';
import { loadPlanScope } from './snapshot.js';
import { authorizePlanRead, entitlementServiceOf, type PlanContext } from './use-cases.js';

/**
 * PaceNotes d'une course — 00_PRODUCT_SPEC §19.2, 04_ENTITLEMENTS §42.2,
 * PLAN_ENGINE §64.1.
 *
 * Le Plan actif, relu kilomètre par kilomètre : les durées de ses sections,
 * réparties sur les micro-segments de la géométrie courante, et ses arrêts.
 * Rien n'est recalculé ni stocké.
 *
 * La lecture suit celle du Plan : la propriété de la participation d'abord
 * (`plan.read`, 03_PRIVACY_RLS §120), la question commerciale ensuite. Sans
 * `plan.edit`, le domaine ne rend que le premier kilomètre : l'écran ne
 * masque rien, il n'a reçu que l'aperçu.
 */

/** Un kilomètre des PaceNotes : la tranche rendue par le moteur. */
export type PaceNote = DistanceSplit;

export type PlanPaceNotes =
  | {
      readonly state: 'ready';
      /** Tous les kilomètres, ou le premier seul en aperçu. */
      readonly notes: readonly PaceNote[];
      /** Le nombre de kilomètres de la course, aperçu ou non. */
      readonly totalKm: number;
      /** Vrai quand seul l'aperçu est rendu (04_ENTITLEMENTS §42.2). */
      readonly locked: boolean;
    }
  /**
   * Les sections du parcours ne sont plus celles du Plan : un parcours modifié
   * depuis le calcul a son alerte (§39), et des kilomètres relus sur des
   * sections qui ne sont plus les siennes seraient faux.
   */
  | { readonly state: 'course_changed' };

/**
 * Les PaceNotes du Plan actif. Nulles quand le parcours n'a pas de relief
 * prétraité : rien n'est estimé à la place (§54).
 */
export async function getPlanPaceNotes(
  context: PlanContext,
  input: unknown,
): Promise<PlanPaceNotes | null> {
  const useCase = 'getPlanPaceNotes';
  const query = parseCommand(getActivePlanQuerySchema, input, useCase);

  await authorizePlanRead(context, query.participantRaceId);

  const scope = await loadPlanScope(
    context.repositories,
    context.actor.userId,
    query.participantRaceId,
    useCase,
  );

  const plan = await context.repositories.racePlans.findActive(query.participantRaceId);
  if (plan === null) throw notFoundError(useCase, 'Plan');

  const geometryId = await context.repositories.planCourse.findCurrentCourseGeometryId(
    scope.race.id,
  );
  if (geometryId === null) return null;

  const [planWaypoints, planSegments, courseSegments, micro, entitlements] = await Promise.all([
    context.repositories.racePlans.listWaypoints(plan.id),
    context.repositories.racePlans.listSegments(plan.id),
    context.repositories.planCourse.listSegments(scope.race.id),
    context.repositories.planCourse.listMicroSegments(geometryId),
    resolveEntitlements(entitlementServiceOf(context), {
      participantRaceId: query.participantRaceId,
    }),
  ]);
  if (micro.length === 0 || courseSegments.length === 0) return null;

  const planned = new Set(planSegments.map((segment) => segment.raceSegmentId));
  const current = courseSegments.every((segment) => planned.has(segment.id));
  if (!current || planned.size !== courseSegments.length) return { state: 'course_changed' };

  const notes = distanceSplits({
    microSegments: micro.map((segment) => ({
      id: segment.id,
      raceSegmentId: segment.raceSegmentId,
      sortOrder: segment.sortOrder,
      distanceMeters: segment.distanceMeters,
      elevationDeltaMeters: segment.elevationDeltaMeters,
      elevationGainMeters: segment.elevationGainMeters,
      elevationLossMeters: segment.elevationLossMeters,
      rawGrade: segment.rawGrade,
      modelGrade: segment.modelGrade,
      progress: segment.progress,
      technicality: segment.technicality,
    })),
    raceSegments: courseSegments.map((segment) => ({
      id: segment.id,
      sortOrder: segment.sortOrder,
      fromWaypointId: segment.fromWaypointId,
      toWaypointId: segment.toWaypointId,
    })),
    planSegments,
    planWaypoints,
    stepMeters: 1000,
    engineConfig: context.engineConfig ?? PLAN_ENGINE_V1,
  });

  const entitled = can(entitlements, 'plan.edit').allowed;

  return {
    state: 'ready',
    notes: entitled ? notes : notes.slice(0, 1),
    totalKm: notes.length,
    locked: !entitled,
  };
}
