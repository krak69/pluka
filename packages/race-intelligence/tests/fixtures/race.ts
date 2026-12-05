import {
  RACE_INTELLIGENCE_BETA_1,
  type ParticipantInput,
  type PerformanceSignalInput,
  type PlanAnchorInput,
  type RaceIntelligenceInput,
  type RaceSnapshot,
} from '../../src/index.js';

/**
 * Course de test — FIXTURE SIMULÉE, aucune course réelle, aucune
 * affiliation (RACE_INTELLIGENCE §192). Ne sert ni à calibrer ni à fixer un
 * seuil.
 *
 * 60 km, deux vagues à 30 min d'écart. Un ravitaillement à 20 km, une
 * barrière au départ du point de 40 km, l'arrivée.
 */

export const T0 = '2027-06-12T05:00:00.000Z';
export const T0_MS = Date.parse(T0);
export const WAVE_1 = 'wave-1';
export const WAVE_2 = 'wave-2';
export const WAVE_2_START = '2027-06-12T05:30:00.000Z';

export const RACE: RaceSnapshot = {
  raceId: 'race-1',
  timezone: 'Europe/Paris',
  startDatetime: T0,
  waves: [
    { id: WAVE_1, sortOrder: 1, startDatetime: T0 },
    { id: WAVE_2, sortOrder: 2, startDatetime: WAVE_2_START },
  ],
  waypoints: [
    { id: 'wp-start', sortOrder: 0, label: 'Départ', distanceKm: 0, type: 'start' },
    { id: 'wp-aid', sortOrder: 1, label: 'Ravito du Col', distanceKm: 20, type: 'aid_station' },
    { id: 'wp-summit', sortOrder: 2, label: 'Sommet', distanceKm: 30, type: 'summit' },
    { id: 'wp-cut', sortOrder: 3, label: 'Les Granges', distanceKm: 40, type: 'checkpoint' },
    { id: 'wp-finish', sortOrder: 4, label: 'Arrivée', distanceKm: 60, type: 'finish' },
  ],
  cutoffs: [
    {
      id: 'cutoff-granges',
      raceWaypointId: 'wp-cut',
      // 9 h après le départ de la vague 1.
      cutoffDatetime: '2027-06-12T14:00:00.000Z',
      basis: 'departure',
    },
  ],
};

/** Une allure en heures pour 60 km, étalée régulièrement entre `fast` et `slow`. */
export function finishHours(index: number, count: number, fast = 6, slow = 12): number {
  return count === 1 ? fast : fast + ((slow - fast) * index) / (count - 1);
}

export function participantId(index: number): string {
  return `pr-${String(index).padStart(4, '0')}`;
}

export interface BuildOptions {
  readonly participants: number;
  /** Indices des participants qui ont un Plan. */
  readonly withPlan?: (index: number) => boolean;
  /** Valeur ITRA, ou null. */
  readonly itra?: (index: number) => number | null;
  readonly utmb?: (index: number) => number | null;
  readonly wave?: (index: number) => string | null;
  /** Allure en heures pour 60 km. */
  readonly hours?: (index: number) => number;
}

export function planFor(index: number, hours: number): PlanAnchorInput {
  const seconds = hours * 3600;
  return {
    participantRaceId: participantId(index),
    racePlanId: `plan-${String(index).padStart(4, '0')}`,
    planVersion: 1,
    waypoints: [
      { raceWaypointId: 'wp-start', arrivalElapsedSeconds: 0, departureElapsedSeconds: 0 },
      {
        raceWaypointId: 'wp-aid',
        arrivalElapsedSeconds: seconds / 3,
        departureElapsedSeconds: seconds / 3 + 300,
      },
      {
        raceWaypointId: 'wp-summit',
        arrivalElapsedSeconds: seconds / 2,
        departureElapsedSeconds: seconds / 2,
      },
      {
        raceWaypointId: 'wp-cut',
        arrivalElapsedSeconds: (seconds * 2) / 3,
        departureElapsedSeconds: (seconds * 2) / 3 + 600,
      },
      {
        raceWaypointId: 'wp-finish',
        arrivalElapsedSeconds: seconds,
        departureElapsedSeconds: seconds,
      },
    ],
  };
}

export function buildInput(options: BuildOptions): RaceIntelligenceInput {
  const count = options.participants;
  const wave = options.wave ?? ((index: number) => (index % 2 === 0 ? WAVE_1 : WAVE_2));
  const hours = options.hours ?? ((index: number) => finishHours(index, count));
  const participants: ParticipantInput[] = [];
  const planAnchors: PlanAnchorInput[] = [];
  const performanceSignals: PerformanceSignalInput[] = [];

  for (let index = 0; index < count; index += 1) {
    const waveId = wave(index);
    participants.push({
      participantRaceId: participantId(index),
      startWaveId: waveId,
      effectiveStartDatetime: waveId === WAVE_2 ? WAVE_2_START : T0,
      status: 'active',
    });
    if (options.withPlan?.(index) === true) planAnchors.push(planFor(index, hours(index)));
    const itra = options.itra?.(index) ?? null;
    if (itra !== null) {
      performanceSignals.push({
        signalId: `itra-${String(index)}`,
        participantRaceId: participantId(index),
        provider: 'itra',
        value: itra,
        category: null,
      });
    }
    const utmb = options.utmb?.(index) ?? null;
    if (utmb !== null) {
      performanceSignals.push({
        signalId: `utmb-${String(index)}`,
        participantRaceId: participantId(index),
        provider: 'utmb',
        value: utmb,
        category: null,
      });
    }
  }

  return {
    race: RACE,
    participants,
    planAnchors,
    performanceSignals,
    mode: 'beta',
    config: RACE_INTELLIGENCE_BETA_1,
    calibrationVersion: null,
  };
}
