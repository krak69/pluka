import type { PlanCourseRepository } from '@pluka/db';
import { z } from 'zod';

import { parseCommand } from '../errors.js';

/**
 * Le profil altimétrique d'une épreuve — Design System §47, §48.
 *
 * Construit par accumulation des deltas des micro-segments de la trace
 * prétraitée, ancré sur l'altitude officielle du départ quand elle existe.
 * Sans elle, la courbe garde exactement la même forme mais ses valeurs sont
 * relatives : `anchored` le dit à l'écran, plutôt que d'afficher des mètres
 * inventés (AGENTS §38).
 *
 * Le Plan du coureur et le site de l'événement lisent la même courbe : c'est
 * la même trace, il n'y a pas deux profils d'une épreuve.
 */

export interface CourseProfileSample {
  readonly distanceKm: number;
  readonly elevationMeters: number;
}

export interface CourseProfile {
  readonly samples: readonly CourseProfileSample[];
  readonly anchored: boolean;
}

export function buildCourseProfile(
  micro: readonly {
    readonly sortOrder: number;
    readonly distanceMeters: number;
    readonly elevationDeltaMeters: number;
  }[],
  waypoints: readonly { readonly sortOrder: number; readonly altitudeM: number | null }[],
): CourseProfile {
  if (micro.length === 0) return { samples: [], anchored: false };

  const start = [...waypoints].sort((left, right) => left.sortOrder - right.sortOrder)[0];
  const anchor = start?.altitudeM ?? null;

  const samples: CourseProfileSample[] = [{ distanceKm: 0, elevationMeters: anchor ?? 0 }];

  let distanceMeters = 0;
  let elevation = anchor ?? 0;

  for (const segment of [...micro].sort((left, right) => left.sortOrder - right.sortOrder)) {
    distanceMeters += segment.distanceMeters;
    elevation += segment.elevationDeltaMeters;

    samples.push({
      distanceKm: Number((distanceMeters / 1000).toFixed(3)),
      elevationMeters: Number(elevation.toFixed(1)),
    });
  }

  return { samples, anchored: anchor !== null };
}

/**
 * Une courbe allégée pour l'affichage : au plus `maxPoints` échantillons.
 *
 * Chaque tranche garde son point le plus haut et son point le plus bas, dans
 * l'ordre du parcours : un col ne disparaît pas parce qu'il tombe entre deux
 * échantillons. Le premier et le dernier point restent toujours.
 */
export function simplifyCourseProfile(
  samples: readonly CourseProfileSample[],
  maxPoints: number,
): readonly CourseProfileSample[] {
  if (samples.length <= maxPoints || maxPoints < 4) return samples;

  const first = samples[0] as CourseProfileSample;
  const last = samples[samples.length - 1] as CourseProfileSample;
  const inner = samples.slice(1, -1);
  const buckets = Math.floor((maxPoints - 2) / 2);
  const size = inner.length / buckets;
  const kept: CourseProfileSample[] = [first];

  for (let bucket = 0; bucket < buckets; bucket += 1) {
    const slice = inner.slice(Math.floor(bucket * size), Math.floor((bucket + 1) * size));
    if (slice.length === 0) continue;

    let low = slice[0] as CourseProfileSample;
    let high = low;
    for (const sample of slice) {
      if (sample.elevationMeters < low.elevationMeters) low = sample;
      if (sample.elevationMeters > high.elevationMeters) high = sample;
    }

    if (low === high) kept.push(low);
    else if (low.distanceKm < high.distanceKm) kept.push(low, high);
    else kept.push(high, low);
  }

  kept.push(last);
  return kept;
}

export interface CourseProfileContext {
  readonly repositories: {
    readonly planCourse: Pick<
      PlanCourseRepository,
      'findCurrentCourseGeometryId' | 'listMicroSegments' | 'listWaypoints'
    >;
  };
}

export const getRaceCourseProfileQuerySchema = z.object({
  raceId: z.string().uuid(),
  maxPoints: z.number().int().min(4).max(2000).default(240),
});

/**
 * Le profil d'une épreuve lisible par l'appelant. La RLS décide : une épreuve
 * illisible n'a pas de géométrie visible, et son profil est vide, comme celui
 * d'une épreuve dont la trace n'est pas encore prétraitée.
 */
export async function getRaceCourseProfile(
  context: CourseProfileContext,
  input: unknown,
): Promise<CourseProfile> {
  const query = parseCommand(getRaceCourseProfileQuerySchema, input, 'getRaceCourseProfile');
  const geometryId = await context.repositories.planCourse.findCurrentCourseGeometryId(
    query.raceId,
  );
  if (geometryId === null) return { samples: [], anchored: false };

  const [micro, waypoints] = await Promise.all([
    context.repositories.planCourse.listMicroSegments(geometryId),
    context.repositories.planCourse.listWaypoints(query.raceId),
  ]);
  const profile = buildCourseProfile(micro, waypoints);

  return { ...profile, samples: simplifyCourseProfile(profile.samples, query.maxPoints) };
}
