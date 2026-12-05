import type { UncertaintyConfig } from './config.js';
import { clamp } from './math.js';

/**
 * Kernel triangulaire déterministe — RACE_INTELLIGENCE §27 à §29, §41.
 */

/** CDF du kernel triangulaire de centre `center` et de demi-largeur `half` > 0. */
export function triangularCdf(t: number, center: number, half: number): number {
  const x = t - center;
  if (x <= -half) return 0;
  if (x >= half) return 1;
  if (x <= 0) return ((x + half) * (x + half)) / (2 * half * half);
  return 1 - ((half - x) * (half - x)) / (2 * half * half);
}

/** Probabilité d'un passage dans `[from, to[`. */
export function triangularMass(from: number, to: number, center: number, half: number): number {
  return triangularCdf(to, center, half) - triangularCdf(from, center, half);
}

/**
 * Demi-largeur en secondes : clamp(min + écoulé × relatif, min, max) (§29).
 * La même forme sert aux Plans et aux signaux mappés, avec des paramètres
 * distincts (§41).
 */
export function halfWidthSeconds(elapsedSeconds: number, config: UncertaintyConfig): number {
  return clamp(
    config.minSeconds + Math.max(0, elapsedSeconds) * config.relativeToElapsed,
    config.minSeconds,
    config.maxSeconds,
  );
}
