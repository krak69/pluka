import { describe, expect, it } from 'vitest';

import {
  buildCourseProfile,
  getRaceCourseProfile,
  simplifyCourseProfile,
  type CourseProfileContext,
} from '../src/index.js';

const RACE = '11111111-1111-4111-8111-111111111111';

const micro = [
  { sortOrder: 1, distanceMeters: 500, elevationDeltaMeters: -20 },
  { sortOrder: 0, distanceMeters: 1000, elevationDeltaMeters: 100 },
];

describe('buildCourseProfile', () => {
  it('accumule les deltas dans l’ordre du parcours, ancré sur l’altitude du départ', () => {
    const profile = buildCourseProfile(micro, [
      { sortOrder: 2, altitudeM: 900 },
      { sortOrder: 0, altitudeM: 1000 },
    ]);

    expect(profile.anchored).toBe(true);
    expect(profile.samples).toEqual([
      { distanceKm: 0, elevationMeters: 1000 },
      { distanceKm: 1, elevationMeters: 1100 },
      { distanceKm: 1.5, elevationMeters: 1080 },
    ]);
  });

  it('reste relatif, et le dit, sans altitude officielle au départ', () => {
    const profile = buildCourseProfile(micro, [{ sortOrder: 0, altitudeM: null }]);

    expect(profile.anchored).toBe(false);
    expect(profile.samples[1]).toEqual({ distanceKm: 1, elevationMeters: 100 });
  });

  it('est vide sans micro-segments', () => {
    expect(buildCourseProfile([], [])).toEqual({ samples: [], anchored: false });
  });
});

describe('simplifyCourseProfile', () => {
  const samples = Array.from({ length: 101 }, (_, index) => ({
    distanceKm: index / 10,
    // Un sommet isolé au km 3,7 : il ne doit pas disparaître.
    elevationMeters: index === 37 ? 2000 : 1000 + index,
  }));

  it('borne le nombre de points, garde les extrémités et le sommet', () => {
    const simplified = simplifyCourseProfile(samples, 20);

    expect(simplified.length).toBeLessThanOrEqual(20);
    expect(simplified[0]).toEqual(samples[0]);
    expect(simplified.at(-1)).toEqual(samples[100]);
    expect(simplified).toContainEqual({ distanceKm: 3.7, elevationMeters: 2000 });
  });

  it('garde l’ordre du parcours', () => {
    const distances = simplifyCourseProfile(samples, 20).map((sample) => sample.distanceKm);

    expect(distances).toEqual([...distances].sort((left, right) => left - right));
  });

  it('rend la courbe telle quelle quand elle est déjà courte', () => {
    expect(simplifyCourseProfile(samples.slice(0, 10), 20)).toHaveLength(10);
  });
});

describe('getRaceCourseProfile', () => {
  function context(geometryId: string | null): CourseProfileContext {
    return {
      repositories: {
        planCourse: {
          findCurrentCourseGeometryId: () => Promise.resolve(geometryId),
          listMicroSegments: () =>
            Promise.resolve(
              micro.map((segment, index) => ({
                ...segment,
                id: `m${String(index)}`,
                raceSegmentId: 's',
                elevationGainMeters: 0,
                elevationLossMeters: 0,
                rawGrade: 0,
                modelGrade: 0,
                progress: 0,
                technicality: null,
                preprocessingVersion: 'v1',
              })),
            ),
          listWaypoints: () =>
            Promise.resolve([
              {
                id: 'w',
                raceId: RACE,
                name: 'Départ',
                sortOrder: 0,
                distanceKm: 0,
                waypointType: 'start' as const,
                altitudeM: 500,
              },
            ]),
        },
      },
    };
  }

  it('lit la trace courante de l’épreuve', async () => {
    const profile = await getRaceCourseProfile(context('g'), { raceId: RACE });

    expect(profile.anchored).toBe(true);
    expect(profile.samples.at(-1)).toEqual({ distanceKm: 1.5, elevationMeters: 580 });
  });

  it('est vide sans trace prétraitée', async () => {
    expect(await getRaceCourseProfile(context(null), { raceId: RACE })).toEqual({
      samples: [],
      anchored: false,
    });
  });
});
