/**
 * Calcul de l'exemple du guide « Barrières horaires en trail : calculer sa
 * marge » (brief SEO du 2026-12-22, §6, guide 2). Il reprend la course
 * fictive du guide « temps de passage » et ses heures calculées selon le
 * relief, pour que les deux guides restent d'accord.
 *
 * Marge = heure de la barrière − heure de référence, où la référence est
 * l'arrivée au point ou le départ du point selon le règlement
 * (PLAN_ENGINE §25.1). Statuts : seuils V1 de PLAN_ENGINE §26.
 */

import { PASSAGE_EXAMPLE, exampleRows } from '@/lib/passage-example';

export type CutoffBasis = 'arrival' | 'departure';

export type ExampleCutoff = {
  readonly point: string;
  /** Heure de la barrière (HH:MM), le jour de la course. */
  readonly time: string;
  readonly basis: CutoffBasis;
};

export const CUTOFF_EXAMPLE: readonly ExampleCutoff[] = [
  { point: 'Ravito du Moulin', time: '09:30', basis: 'arrival' },
  { point: 'Ravito de la Crête', time: '10:45', basis: 'departure' },
  { point: 'Ravito du Lac', time: '12:30', basis: 'arrival' },
  { point: 'Arrivée', time: '14:30', basis: 'arrival' },
];

export type MarginStatus = 'comfortable' | 'watch' | 'critical' | 'exceeded';

/** PLAN_ENGINE §26 : 60 min et plus, 30 à 59, 0 à 29, négative. */
export function marginStatus(minutes: number): MarginStatus {
  if (minutes < 0) return 'exceeded';
  if (minutes < 30) return 'critical';
  if (minutes < 60) return 'watch';
  return 'comfortable';
}

export const STATUS_LABELS: Record<MarginStatus, string> = {
  comfortable: 'Marge confortable',
  watch: 'À surveiller',
  critical: 'Marge critique',
  exceeded: 'Barrière dépassée',
};

function minutesOf(clock: string): number {
  const [hours = 0, minutes = 0] = clock.split(':').map(Number);
  return hours * 60 + minutes;
}

function clockOf(minutes: number): string {
  const total = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export type CutoffRow = {
  readonly point: string;
  readonly cutoff: string;
  readonly basis: CutoffBasis;
  /** Heure prévue au point : arrivée, ou départ si la barrière porte sur le départ. */
  readonly reference: string;
  readonly margin: number;
  readonly status: MarginStatus;
  /** Ce que donnerait une lecture « à l'arrivée » de la même barrière. */
  readonly marginIfArrival: number;
};

/**
 * Une ligne par barrière, sur les heures selon le relief (ou à allure
 * constante, pour montrer l'écart). L'arrêt au point compte seulement quand
 * la barrière porte sur le départ.
 */
export function cutoffRows(pace: 'relief' | 'constant' = 'relief'): CutoffRow[] {
  const { start, sections, targetMinutes } = PASSAGE_EXAMPLE;
  const rows = exampleRows(sections, targetMinutes);
  const startMinutes = minutesOf(start);

  return CUTOFF_EXAMPLE.map((cutoff) => {
    const index = rows.findIndex((row) => row.point === cutoff.point);
    const row = rows[index];
    const section = sections[index];
    if (row === undefined || section === undefined) {
      throw new Error(`Point inconnu dans l'exemple : ${cutoff.point}`);
    }
    const arrival = startMinutes + (pace === 'relief' ? row.relief : row.constant);
    const reference = cutoff.basis === 'departure' ? arrival + section.stopMinutes : arrival;
    const margin = minutesOf(cutoff.time) - reference;
    return {
      point: cutoff.point,
      cutoff: cutoff.time,
      basis: cutoff.basis,
      reference: clockOf(reference),
      margin,
      status: marginStatus(margin),
      marginIfArrival: minutesOf(cutoff.time) - arrival,
    };
  });
}

/** « 28 min », « 1 h 11 ». */
export function formatMargin(minutes: number): string {
  const sign = minutes < 0 ? '\u2212' : '';
  const value = Math.abs(minutes);
  if (value < 60) return `${sign}${String(value)}\u00a0min`;
  const rest = value % 60;
  return `${sign}${String(Math.floor(value / 60))}\u00a0h${rest === 0 ? '' : `\u00a0${String(rest).padStart(2, '0')}`}`;
}
