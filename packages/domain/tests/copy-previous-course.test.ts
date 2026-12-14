import { beforeEach, describe, expect, it } from 'vitest';

import { copyPreviousRaceCourse, DomainError, getPreviousRaceCourse } from '../src/index.js';
import {
  baseState,
  createFakeRepositories,
  EDITOR_A,
  OUTSIDER,
  RACE_ID,
  VIEWER_A,
  type FakeState,
} from './fixtures/repositories.js';

/**
 * Reprendre le parcours de l'édition précédente — 0158. L'éditeur de
 * l'organisation le fait ; un lecteur ou une autre organisation, non.
 */

let state: FakeState;
let copied: string[];

function contextFor(userId: string) {
  const repositories = createFakeRepositories(state);
  return {
    repositories: {
      ...repositories,
      waypoints: {
        ...repositories.waypoints,
        previousCourse: async () => ({ sourceYear: 2026, waypointCount: 7 }),
        copyPreviousCourse: async (raceId: string) => {
          copied.push(raceId);
          return 7;
        },
      },
    },
    actor: { userId },
  };
}

beforeEach(() => {
  state = baseState();
  copied = [];
});

describe('reprendre le parcours de l’édition précédente', () => {
  it('l’éditeur voit ce qu’il peut reprendre, et le reprend', async () => {
    await expect(getPreviousRaceCourse(contextFor(EDITOR_A), { raceId: RACE_ID })).resolves.toEqual(
      {
        sourceYear: 2026,
        waypointCount: 7,
      },
    );
    await expect(copyPreviousRaceCourse(contextFor(EDITOR_A), { raceId: RACE_ID })).resolves.toBe(
      7,
    );
    expect(copied).toEqual([RACE_ID]);
  });

  it('un lecteur et une autre organisation sont refusés avant toute écriture', async () => {
    for (const actor of [VIEWER_A, OUTSIDER]) {
      await expect(
        copyPreviousRaceCourse(contextFor(actor), { raceId: RACE_ID }),
      ).rejects.toBeInstanceOf(DomainError);
    }
    expect(copied).toEqual([]);
  });

  it('un identifiant illisible ne part pas en base', async () => {
    await expect(
      copyPreviousRaceCourse(contextFor(EDITOR_A), { raceId: 'pas-un-uuid' }),
    ).rejects.toMatchObject({ code: 'validation' });
  });
});
