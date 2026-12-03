import { effortKm, type OutingSummary } from '@pluka/domain';

import { formatClock, formatDuration, formatPace } from '@/lib/plan-format';

/**
 * Le vocabulaire de « Mes sorties » — prototype, écran `sorties`.
 *
 * Tout ce qui se dit d'une sortie à l'écran vient d'ici, pour que la liste,
 * l'aperçu et le Plan parlent pareil.
 */

export const OUTING_STATUS_LABELS = {
  draft: 'Brouillon',
  planned: 'Planifiée',
  completed: 'Terminée',
  cancelled: 'Annulée',
  archived: 'Archivée',
} as const;

export const OUTING_POINT_LABELS = {
  start: 'Départ',
  water: 'Point d’eau',
  aid: 'Ravito',
  summit: 'Sommet',
  pass: 'Col',
  other: 'Repère',
  finish: 'Arrivée',
} as const;

/** Les points qu'un coureur pose lui-même — 00_PRODUCT_SPEC §19.2. */
export const OUTING_POINT_CHOICES = [
  { value: 'water', label: 'Eau' },
  { value: 'aid', label: 'Ravito' },
  { value: 'other', label: 'Autre' },
] as const;

export const OUTING_CONDITION_CHOICES = [
  { value: 'hot', label: 'Chaud' },
  { value: 'cold', label: 'Froid' },
  { value: 'night', label: 'Nuit' },
] as const;

export function conditionsLabel(conditions: OutingSummary['manualConditions']): string {
  const set = OUTING_CONDITION_CHOICES.filter((choice) => conditions[choice.value]);
  return set.length === 0 ? 'Normal' : set.map((choice) => choice.label).join(' · ');
}

/** « samedi 5 septembre » — un jour civil, sans fuseau à appliquer. */
export function outingDay(plannedDate: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${plannedDate}T00:00:00Z`));
}

const KM = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const METERS = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });

export function formatKm(kilometers: number): string {
  return `${KM.format(kilometers)} km`;
}

export function formatGain(meters: number): string {
  return `${METERS.format(meters)} m`;
}

/** Le jour et l'heure de départ, ou ce qui manque. */
export function outingWhen(outing: OutingSummary): string | null {
  if (outing.plannedDate === null) return null;
  const day = outingDay(outing.plannedDate);
  return outing.plannedStartAt === null
    ? `${day} · heure de départ à définir`
    : `${day} · départ ${formatClock(outing.plannedStartAt, outing.timezone)}`;
}

/** « 26,4 km · 1 150 m D+ · samedi 5 septembre · durée visée 4 h 40 ». */
export function outingMeta(outing: OutingSummary): string {
  const parts: string[] = [];
  if (outing.distanceKm !== null) parts.push(formatKm(outing.distanceKm));
  if (outing.elevationGainM !== null) parts.push(`${formatGain(outing.elevationGainM)} D+`);
  const when = outingWhen(outing);
  if (when !== null) parts.push(when);
  if (outing.plannedDurationSeconds !== null) {
    parts.push(`durée visée ${formatDuration(outing.plannedDurationSeconds)}`);
  }
  return parts.join(' · ');
}

/** Une durée en heures et minutes, pour préremplir un formulaire. */
export function durationParts(seconds: number | null): { hours: string; minutes: string } {
  if (seconds === null) return { hours: '', minutes: '' };
  const total = Math.round(seconds / 60);
  return { hours: String(Math.floor(total / 60)), minutes: String(total % 60) };
}

/** L'heure de départ en `HH:MM` dans le fuseau de la sortie, pour un champ `time`. */
export function startTimeValue(outing: OutingSummary): string {
  return outing.plannedStartAt === null ? '' : formatClock(outing.plannedStartAt, outing.timezone);
}

const SHORT_DAY = new Intl.DateTimeFormat('fr-FR', {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  timeZone: 'UTC',
});

/** « sam. 8 mai · 07:30 » — l'en-tête d'une carte de sortie. */
export function outingShortWhen(outing: OutingSummary): string {
  if (outing.plannedDate === null) return 'Jour à définir';
  const day = SHORT_DAY.format(new Date(`${outing.plannedDate}T00:00:00Z`));
  return outing.plannedStartAt === null
    ? day
    : `${day} · ${formatClock(outing.plannedStartAt, outing.timezone)}`;
}

/** « 3 h 15 », ou ce qui manque. */
export function outingDuration(outing: OutingSummary): string {
  return outing.plannedDurationSeconds === null
    ? '—'
    : formatDuration(outing.plannedDurationSeconds);
}

/** « 2 sorties » — un compte en toutes lettres. */
export function outingCount(count: number): string {
  return count === 0 ? 'Aucune sortie' : `${String(count)} sortie${count > 1 ? 's' : ''}`;
}

/**
 * Ce qu'une durée visée demande sur la trace : l'allure et la vitesse
 * moyennes, et l'allure à l'effort.
 *
 * Le km-effort (REPERE_PLUKA §3.1 : km + D+ / 100) compte 100 m de montée
 * comme un kilomètre de plus : deux sorties de relief différent se comparent
 * par lui. Nulle quand la trace ou la durée manquent ; sans D+ connu, pas
 * d'allure à l'effort — rien n'est deviné.
 */
export interface OutingPace {
  readonly secondsPerKm: number;
  readonly kmPerHour: number;
  readonly effortKm: number | null;
  readonly secondsPerEffortKm: number | null;
}

export function outingPace(
  distanceKm: number | null,
  elevationGainM: number | null,
  durationSeconds: number | null,
): OutingPace | null {
  if (distanceKm === null || distanceKm <= 0) return null;
  if (durationSeconds === null || durationSeconds <= 0) return null;
  const effort = elevationGainM === null ? null : effortKm(distanceKm, elevationGainM);
  return {
    secondsPerKm: durationSeconds / distanceKm,
    kmPerHour: distanceKm / (durationSeconds / 3600),
    effortKm: effort,
    secondsPerEffortKm: effort === null ? null : durationSeconds / effort,
  };
}

const ONE_DECIMAL = new Intl.NumberFormat('fr-FR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

/** Un chiffre de la sortie : sa valeur, puis son unité, écrite plus petite. */
export interface OutingFigure {
  readonly key: string;
  readonly value: string;
  readonly unit: string;
}

/**
 * Allure moyenne, vitesse moyenne, puis — avec le D+ — distance et allure à
 * l'effort.
 */
export function paceFigures(pace: OutingPace): readonly OutingFigure[] {
  const figures: OutingFigure[] = [
    { key: 'Allure moyenne', value: formatPace(pace.secondsPerKm), unit: '/km' },
    { key: 'Vitesse moyenne', value: ONE_DECIMAL.format(pace.kmPerHour), unit: 'km/h' },
  ];
  if (pace.effortKm !== null && pace.secondsPerEffortKm !== null) {
    figures.push(
      { key: 'Distance à l’effort', value: ONE_DECIMAL.format(pace.effortKm), unit: 'km-effort' },
      {
        key: 'Allure à l’effort',
        value: formatPace(pace.secondsPerEffortKm),
        unit: '/km-effort',
      },
    );
  }
  return figures;
}

/** Ce que ces moyennes comptent, et ce qu'est un km-effort quand il est affiché. */
export function paceNote(pace: OutingPace): string {
  const base = 'Moyennes sur la durée visée, arrêts compris.';
  return pace.effortKm === null
    ? base
    : `${base} En km-effort, 100 m de D+ comptent pour 1 km : l’allure à l’effort se compare d’une sortie à l’autre, quel que soit le relief.`;
}

/** Les chiffres d'une sortie : ceux de la trace, puis ce que la durée visée demande. */
export function outingFigures(outing: OutingSummary): readonly OutingFigure[] {
  const measured = (value: number | null, format: Intl.NumberFormat, unit: string) =>
    value === null ? { value: '—', unit: '' } : { value: format.format(value), unit };
  const figures: OutingFigure[] = [
    { key: 'Distance', ...measured(outing.distanceKm, KM, 'km') },
    { key: 'D+', ...measured(outing.elevationGainM, METERS, 'm') },
    { key: 'D−', ...measured(outing.elevationLossM, METERS, 'm') },
    { key: 'Durée visée', value: outingDuration(outing), unit: '' },
  ];
  const pace = outingPace(outing.distanceKm, outing.elevationGainM, outing.plannedDurationSeconds);
  return pace === null ? figures : [...figures, ...paceFigures(pace)];
}

/**
 * La durée saisie en heures et minutes, en secondes ; nulle tant qu'elle n'en
 * est pas une. L'écran ne fait que relire : c'est le serveur qui valide.
 */
export function durationInputSeconds(hours: string, minutes: string): number | null {
  const h = hours.trim();
  const m = minutes.trim();
  if (!/^\d*$/.test(h) || !/^\d*$/.test(m)) return null;
  const wholeHours = h === '' ? 0 : Number(h);
  const wholeMinutes = m === '' ? 0 : Number(m);
  if (wholeMinutes > 59) return null;
  const total = wholeHours * 3600 + wholeMinutes * 60;
  return total > 0 ? total : null;
}
