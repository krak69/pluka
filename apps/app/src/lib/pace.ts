import { effortKm } from '@pluka/domain';

import { formatPace } from '@/lib/plan-format';

/**
 * Ce qu'une durée demande sur un parcours — la durée visée d'une sortie
 * (00_PRODUCT_SPEC §19.1), l'objectif d'une course (§9.1) : l'allure et la
 * vitesse moyennes, et l'allure à l'effort.
 *
 * Le km-effort (REPERE_PLUKA §3.1 : km + D+ / 100) compte 100 m de montée
 * comme un kilomètre de plus : deux parcours de relief différent se comparent
 * par lui. Nulle quand la distance ou la durée manquent ; sans D+ connu, pas
 * d'allure à l'effort — rien n'est deviné. Une lecture de ce qui est saisi,
 * jamais envoyée ni stockée.
 */
export interface AveragePace {
  readonly secondsPerKm: number;
  readonly kmPerHour: number;
  readonly effortKm: number | null;
  readonly secondsPerEffortKm: number | null;
}

export function averagePace(
  distanceKm: number | null,
  elevationGainM: number | null,
  durationSeconds: number | null,
): AveragePace | null {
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

/** Un chiffre : sa valeur, puis son unité, écrite plus petite. */
export interface PaceFigure {
  readonly key: string;
  readonly value: string;
  readonly unit: string;
}

/**
 * Allure moyenne, vitesse moyenne, puis — avec le D+ — distance et allure à
 * l'effort.
 */
export function paceFigures(pace: AveragePace): readonly PaceFigure[] {
  const figures: PaceFigure[] = [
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

/**
 * Ce que ces moyennes comptent, et ce qu'est un km-effort quand il est
 * affiché. `basis` dit sur quelle durée : « la durée visée », « l’objectif ».
 */
export function paceNote(pace: AveragePace, basis: string): string {
  const base = `Moyennes sur ${basis}, arrêts compris.`;
  return pace.effortKm === null
    ? base
    : `${base} En km-effort, 100 m de D+ comptent pour 1 km : l’allure à l’effort se compare d’un parcours à l’autre, quel que soit le relief.`;
}

/**
 * Un objectif saisi en `HH:MM`, en secondes ; nul tant qu'il n'en est pas un.
 * La même forme que celle que le serveur accepte : l'écran ne fait que
 * relire, c'est le serveur qui valide.
 */
export function clockInputSeconds(value: string): number | null {
  const match = /^(\d{1,3}):([0-5]\d)$/.exec(value.trim());
  if (match === null) return null;
  const total = Number(match[1]) * 3600 + Number(match[2]) * 60;
  return total > 0 ? total : null;
}
