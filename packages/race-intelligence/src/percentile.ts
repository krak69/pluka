/**
 * Percentile ordinal dans une cohorte de provider — RACE_INTELLIGENCE §31, §32.
 *
 * 1 = meilleur rang relatif, 0 = le plus faible. Les ex æquo reçoivent le
 * rang moyen. Une valeur n'est jamais convertie en chrono (§19).
 */
export function providerPercentiles(
  values: ReadonlyMap<string, number>,
  direction: 'higher_is_better' | 'lower_is_better',
): Map<string, number> {
  // Du plus faible au meilleur ; l'identifiant départage pour un ordre stable.
  const ordered = [...values.entries()].sort(([leftId, left], [rightId, right]) => {
    const byValue = direction === 'higher_is_better' ? left - right : right - left;
    if (byValue !== 0) return byValue;
    return leftId < rightId ? -1 : leftId > rightId ? 1 : 0;
  });

  const result = new Map<string, number>();
  const n = ordered.length;
  let position = 0;
  while (position < n) {
    let end = position;
    const value = (ordered[position] as [string, number])[1];
    while (end + 1 < n && (ordered[end + 1] as [string, number])[1] === value) end += 1;
    // Rangs 1..n ; un groupe d'égalité occupe position+1 .. end+1.
    const midRank = (position + 1 + (end + 1)) / 2;
    const percentile = n === 1 ? 0.5 : (midRank - 1) / (n - 1);
    for (let index = position; index <= end; index += 1) {
      result.set((ordered[index] as [string, number])[0], percentile);
    }
    position = end + 1;
  }
  return result;
}
