/**
 * Arithmétique déterministe partagée — RACE_INTELLIGENCE §35, §57.
 */

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Arrondi « half away from zero », indépendant du runtime (§57). */
export function roundHalfAwayFromZero(value: number): number {
  const sign = value < 0 ? -1 : 1;
  // Le décalage absorbe l'erreur binaire d'une somme qui vaut « x,5 ».
  return sign * Math.floor(Math.abs(value) + 0.5 + 1e-9);
}

/** Arrondi à deux décimales, pour les pourcentages persistés en numeric(5,2). */
export function round2(value: number): number {
  return roundHalfAwayFromZero(value * 100) / 100;
}

export function pct(part: number, total: number): number {
  return total === 0 ? 0 : round2((100 * part) / total);
}

/**
 * Quantile empirique par interpolation linéaire sur positions triées (§35).
 * `sorted` doit être trié par ordre croissant et non vide.
 */
export function empiricalQuantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) throw new Error('empiricalQuantile: aucune valeur');
  const index = clamp(q, 0, 1) * (sorted.length - 1);
  const lo = Math.floor(index);
  const hi = Math.ceil(index);
  const fraction = index - lo;
  const low = sorted[lo] as number;
  const high = sorted[hi] as number;
  return low * (1 - fraction) + high * fraction;
}

export function ascending(values: Iterable<number>): number[] {
  return [...values].sort((left, right) => left - right);
}

/** Comparaison stable de chaînes, sans dépendre de la locale. */
export function byText(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}
