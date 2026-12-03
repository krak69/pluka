import type { PaceNote, PlanOverview } from '@pluka/domain';

import { formatGain, formatKm } from '@/lib/outing-format';
import { formatClock, formatDuration, formatPace } from '@/lib/plan-format';

/**
 * PaceNotes à l'écran et sur le bracelet — 00_PRODUCT_SPEC §19.2 ;
 * PLAN_ENGINE §64.1.
 *
 * Rien ne se calcule ici : les kilomètres viennent du moteur Plan, déjà
 * arrondis à la seconde. Ce module les met en mots — allure, temps écoulé,
 * heure, relief, arrêt — et dit sous quel kilomètre tombe chaque point : ceux
 * du coureur sur une sortie, ceux du parcours sur une course.
 */

export interface PaceNoteRow {
  readonly index: number;
  /** « 12 » ; le dernier kilomètre, partiel, garde son numéro. */
  readonly km: string;
  /** La longueur d'un kilomètre partiel, « 0,4 km » ; nulle pour un kilomètre entier. */
  readonly partial: string | null;
  readonly relief: string;
  /** « 7:45 », en minutes par kilomètre. */
  readonly pace: string;
  /** Le temps écoulé à la fin du kilomètre, « 1:32:10 ». */
  readonly elapsed: string;
  /** L'heure à la fin du kilomètre, quand le départ est fixé. */
  readonly clock: string | null;
  /** Les points qui tombent dans ce kilomètre. */
  readonly points: readonly string[];
  /**
   * L'arrêt compté dans ce kilomètre, « 10 min d’arrêt » : celui du point où
   * le coureur repart. Il est dans le temps écoulé, jamais dans l'allure.
   */
  readonly stop: string | null;
  /** L'allure rapportée à la plus lente, de 0 à 1 : la longueur de la barre. */
  readonly share: number;
}

export interface PaceNotesView {
  readonly rows: readonly PaceNoteRow[];
  readonly fastest: PaceNoteRow;
  readonly slowest: PaceNoteRow;
  readonly timed: boolean;
}

/** « 1:32:10 » — un chrono, comme la montre l'affiche. Les heures ne repassent pas à zéro. */
export function formatChrono(seconds: number): string {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return `${String(hours)}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
}

const PARTIAL = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 });
const METERS = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

/** « +120/−5 m » comme le relief d'une section du Plan, « −60 m », ou « — » sur un kilomètre sans relief. */
export function formatKmRelief(gainMeters: number, lossMeters: number): string {
  const parts = [
    ...(gainMeters > 0 ? [`+${METERS.format(gainMeters)}`] : []),
    ...(lossMeters > 0 ? [`−${METERS.format(lossMeters)}`] : []),
  ];
  return parts.length === 0 ? '—' : `${parts.join('/')} m`;
}

/** Une bande du bracelet : vingt kilomètres, une douzaine de centimètres à l'impression. */
export const PACE_STRIP_ROWS = 20;

/** Les kilomètres répartis en bandes, dans l'ordre. */
export function paceStrips<T>(rows: readonly T[]): readonly (readonly T[])[] {
  const strips: T[][] = [];
  for (let start = 0; start < rows.length; start += PACE_STRIP_ROWS) {
    strips.push(rows.slice(start, start + PACE_STRIP_ROWS));
  }
  return strips;
}

/** Un kilomètre est entier à un mètre près : les flottants n'en font pas un partiel. */
const WHOLE_KM_TOLERANCE_METERS = 1;

export function paceNotesView(
  notes: readonly PaceNote[],
  options: {
    readonly points: readonly { readonly name: string; readonly distanceKm: number }[];
    readonly startAt: string | null;
    readonly timezone: string;
  },
): PaceNotesView | null {
  if (notes.length === 0) return null;

  const slowestPace = Math.max(...notes.map((note) => note.paceSecondsPerKm));
  const rows = notes.map((note): PaceNoteRow => {
    const partial = Math.abs(note.distanceMeters - 1000) > WHOLE_KM_TOLERANCE_METERS;
    const startAt = options.startAt;
    return {
      index: note.index,
      km: String(note.index),
      partial: partial ? `${PARTIAL.format(note.distanceMeters / 1000)} km` : null,
      relief: formatKmRelief(note.elevationGainMeters, note.elevationLossMeters),
      pace: formatPace(note.paceSecondsPerKm),
      elapsed: formatChrono(note.elapsedAtEndSeconds),
      clock:
        startAt === null
          ? null
          : formatClock(
              new Date(Date.parse(startAt) + note.elapsedAtEndSeconds * 1000).toISOString(),
              options.timezone,
            ),
      points: options.points
        .filter((point) => {
          const meters = point.distanceKm * 1000;
          return meters > note.startMeters && meters <= note.endMeters;
        })
        .map((point) => point.name),
      stop: note.stopSeconds > 0 ? `${formatDuration(note.stopSeconds)} d’arrêt` : null,
      share: slowestPace > 0 ? note.paceSecondsPerKm / slowestPace : 0,
    };
  });

  const byPace = [...notes].sort(
    (left, right) => left.paceSecondsPerKm - right.paceSecondsPerKm || left.index - right.index,
  );
  const fastest = rows[(byPace[0] as PaceNote).index - 1] as PaceNoteRow;
  const slowest = rows[(byPace[byPace.length - 1] as PaceNote).index - 1] as PaceNoteRow;

  return { rows, fastest, slowest, timed: options.startAt !== null };
}

/**
 * L'en-tête du bracelet d'une course : « 42 km · 2 400 m D+ · samedi 20 juin ·
 * départ 04:00 · Plan 13 h 42 ». La distance et le D+ sont ceux de l'arrivée du
 * Plan ; le D+ se tait quand la trace ne le mesure pas.
 */
export function racePaceNotesMeta(overview: PlanOverview): string {
  const finish = overview.points[overview.points.length - 1];
  const day = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: overview.timezone,
  }).format(new Date(overview.startAt));
  const gain = finish?.gainFromStartM ?? null;
  return [
    ...(finish === undefined ? [] : [formatKm(finish.distanceKm)]),
    ...(gain === null ? [] : [`${formatGain(gain)} D+`]),
    day,
    `départ ${formatClock(overview.startAt, overview.timezone)}`,
    `Plan ${formatDuration(overview.finishElapsedSeconds)}`,
  ].join(' · ');
}
