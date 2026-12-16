import type { EditionRecord } from '@pluka/db';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  DomainError,
  editionToFollow,
  listEventEntriesForAdministration,
  type CourseContext,
} from '../src/index.js';
import {
  baseState,
  createFakeRepositories,
  EDITION_ID,
  EVENT_ID,
  OUTSIDER,
  PLUKA_SUPPORT,
  type FakeState,
} from './fixtures/repositories.js';

/**
 * La liste admin des événements : chaque ligne porte l'édition à suivre (la
 * prochaine, sinon la dernière passée) et son nombre d'épreuves.
 */

let state: FakeState;

function contextFor(userId: string): CourseContext {
  return { repositories: createFakeRepositories(state), actor: { userId } };
}

function edition(id: string, startDate: string, endDate: string | null = null): EditionRecord {
  return {
    id,
    eventId: 'e',
    year: Number(startDate.slice(0, 4)),
    slug: id,
    startDate,
    endDate,
    status: 'published',
  };
}

beforeEach(() => {
  state = baseState();
});

describe('editionToFollow', () => {
  it('prend la prochaine édition, pas la plus lointaine', () => {
    const result = editionToFollow(
      [edition('2028', '2028-10-10'), edition('2027', '2027-10-10'), edition('2026', '2026-10-10')],
      '2026-12-16',
    );

    expect(result).toEqual({ edition: expect.objectContaining({ id: '2027' }), isPast: false });
  });

  it('garde une édition en cours jusqu’à son dernier jour', () => {
    const result = editionToFollow([edition('multi', '2026-12-14', '2026-12-16')], '2026-12-16');

    expect(result.isPast).toBe(false);
  });

  it('sans édition à venir, rend la dernière passée et le dit', () => {
    const result = editionToFollow(
      [edition('2025', '2025-10-10'), edition('2026', '2026-10-10')],
      '2026-12-16',
    );

    expect(result).toEqual({ edition: expect.objectContaining({ id: '2026' }), isPast: true });
  });

  it('rien pour un événement sans édition', () => {
    expect(editionToFollow([], '2026-12-16')).toEqual({ edition: null, isPast: false });
  });
});

describe('listEventEntriesForAdministration', () => {
  it('compte les épreuves de l’édition suivie', async () => {
    const entries = await listEventEntriesForAdministration(
      contextFor(PLUKA_SUPPORT),
      {},
      '2026-01-01',
    );
    const entry = entries.find((candidate) => candidate.event.id === EVENT_ID);

    expect(entry?.edition?.id).toBe(EDITION_ID);
    expect(entry?.editionIsPast).toBe(false);
    expect(entry?.racesCount).toBe(
      state.races.filter((race) => race.editionId === EDITION_ID).length,
    );
    expect(entry?.editionsCount).toBe(1);
  });

  it('refuse une personne hors de l’équipe PLUKA', async () => {
    await expect(
      listEventEntriesForAdministration(contextFor(OUTSIDER), {}, '2026-01-01'),
    ).rejects.toBeInstanceOf(DomainError);
  });
});
