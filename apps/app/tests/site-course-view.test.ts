import type { AidStationItemRecord, CourseWaypointRecord, RaceCutoffRecord } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  durationLabel,
  elapsedLabel,
  pointRows,
  pointsSummary,
  profileChart,
} from '@/app/site/course-view';

const RACE = 'rrrrrrrr-0000-4000-8000-000000000001';

function waypoint(
  id: string,
  sortOrder: number,
  name: string,
  distanceKm: number,
  waypointType: CourseWaypointRecord['waypointType'],
  extra: Partial<CourseWaypointRecord> = {},
): CourseWaypointRecord {
  return {
    id,
    raceId: RACE,
    name,
    sortOrder,
    distanceKm,
    waypointType,
    altitudeM: null,
    dropBagAllowed: false,
    assistanceAllowed: false,
    ...extra,
  };
}

const waypoints = [
  waypoint('w3', 2, 'Arrivée', 20, 'finish', { altitudeM: 1000 }),
  waypoint('w1', 0, 'Départ', 0, 'start', { altitudeM: 1000 }),
  waypoint('w2', 1, 'Les Granges', 10, 'aid_station', { assistanceAllowed: true }),
];

const cutoffs: RaceCutoffRecord[] = [
  {
    id: 'c1',
    raceId: RACE,
    raceWaypointId: 'w2',
    cutoffDatetime: '2027-06-26T09:00:00Z',
    cutoffType: 'hard',
    basis: 'arrival',
  },
  {
    id: 'c2',
    raceId: RACE,
    raceWaypointId: 'w3',
    cutoffDatetime: '2027-06-26T13:30:00Z',
    cutoffType: 'hard',
    basis: 'arrival',
  },
];

const race = { startDatetime: '2027-06-26T03:00:00Z', timezone: 'Europe/Paris' };

describe('durées', () => {
  it('se lisent en heures et minutes', () => {
    expect(durationLabel(6 * 3600)).toBe('6 h');
    expect(durationLabel(11.5 * 3600)).toBe('11 h 30');
    expect(durationLabel(45 * 60)).toBe('45 min');
  });

  it('le temps écoulé à une barrière part du départ', () => {
    expect(elapsedLabel(race.startDatetime, '2027-06-26T09:00:00Z')).toBe('6 h de course');
    expect(elapsedLabel(race.startDatetime, race.startDatetime)).toBeNull();
  });
});

describe('pointRows', () => {
  it('numérote dans l’ordre du parcours et réunit ravitaillement, barrière, assistance', () => {
    const items: AidStationItemRecord[] = [
      { waypointId: 'w2', kind: 'salty', label: 'Solide', sortOrder: 1 },
      { waypointId: 'w2', kind: 'water', label: 'Liquide', sortOrder: 0 },
    ];
    const rows = pointRows(waypoints, cutoffs, items, race);

    expect(rows.map((row) => [row.n, row.name, row.kind])).toEqual([
      [1, 'Départ', 'end'],
      [2, 'Les Granges', 'rav'],
      [3, 'Arrivée', 'end'],
    ]);
    expect(rows[1]).toMatchObject({
      aid: 'Liquide, Solide',
      cutoff: '11:00',
      cutoffElapsed: '6 h de course',
      assistance: 'Autorisée',
      altitude: null,
    });
    expect(rows[0]?.tag).toBe('Départ');
    expect(pointsSummary(rows)).toBe('3 points · 1 ravitaillement · 2 barrières horaires');
  });

  it('un ravitaillement sans contenu le dit, sans rien supposer', () => {
    const rows = pointRows(waypoints, [], [], race);

    expect(rows[1]?.aid).toBe('Ravitaillement, contenu à venir');
    expect(rows[0]?.aid).toBeNull();
  });
});

describe('profileChart', () => {
  const samples = [
    { distanceKm: 0, elevationMeters: 1000 },
    { distanceKm: 10, elevationMeters: 1600 },
    { distanceKm: 20, elevationMeters: 1000 },
  ];

  it('place les repères sur la courbe et ne garde que les barrières en route', () => {
    const rows = pointRows(waypoints, cutoffs, [], race);
    const chart = profileChart(samples, true, rows, waypoints);

    expect(chart?.marks.map((mark) => mark.left)).toEqual(['0%', '50%', '100%']);
    expect(chart?.bars.map((bar) => bar.time)).toEqual(['11:00']);
    expect(chart?.ticks.at(-1)?.label).toBe('20 km');
    expect(chart?.grid.every((line) => line.label !== null)).toBe(true);
  });

  it('sans altitude officielle, aucune altitude n’est écrite', () => {
    const chart = profileChart(samples, false, [], waypoints);

    expect(chart?.grid.every((line) => line.label === null)).toBe(true);
  });

  it('rien à dessiner sans trace', () => {
    expect(profileChart([], true, [], waypoints)).toBeNull();
  });
});
