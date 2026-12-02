import type { OutingProfileSample } from '@pluka/domain';

/**
 * Le profil d'une sortie en chemins SVG, construit côté serveur : le navigateur
 * reçoit un tracé, pas une série à projeter (même règle que le profil du Plan).
 */

export const OUTING_PROFILE_WIDTH = 700;
export const OUTING_PROFILE_HEIGHT = 130;
const PADDING = 10;

export interface OutingProfilePaths {
  readonly line: string;
  readonly area: string;
  /** Abscisse d'un kilomètre dans le repère du SVG. */
  readonly xAt: (distanceKm: number) => number;
  /** Ordonnée d'une altitude dans le repère du SVG. */
  readonly yAt: (elevationMeters: number) => number;
}

export function outingProfilePaths(
  samples: readonly OutingProfileSample[],
): OutingProfilePaths | null {
  if (samples.length < 2) return null;

  const elevations = samples.map((sample) => sample.elevationMeters);
  const min = Math.min(...elevations);
  const max = Math.max(...elevations);
  const total = samples[samples.length - 1]?.distanceKm ?? 0;
  const span = max - min;

  const xAt = (distanceKm: number) =>
    total === 0 ? 0 : (distanceKm / total) * OUTING_PROFILE_WIDTH;
  // Un profil plat se trace au milieu : il ne monte pas.
  const yAt = (elevation: number) =>
    OUTING_PROFILE_HEIGHT -
    PADDING -
    (span === 0 ? 0.5 : (elevation - min) / span) * (OUTING_PROFILE_HEIGHT - 2 * PADDING);

  const points = samples.map(
    (sample) => `${xAt(sample.distanceKm).toFixed(1)} ${yAt(sample.elevationMeters).toFixed(1)}`,
  );
  const line = `M${points.join(' L')}`;
  const area = `${line} L${OUTING_PROFILE_WIDTH} ${OUTING_PROFILE_HEIGHT} L0 ${OUTING_PROFILE_HEIGHT} Z`;

  return { line, area, xAt, yAt };
}
