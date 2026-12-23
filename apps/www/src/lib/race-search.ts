/**
 * Recherche de la liste des courses (`/courses`) : sans accents ni
 * ponctuation, chaque mot cherché doit apparaître. Module sans dépendance, lu
 * aussi par le navigateur.
 */

/** Texte de recherche : minuscules, sans accents ni ponctuation. */
export function searchKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Chaque mot cherché doit se trouver dans le texte de la course. */
export function matchesSearch(haystack: string, query: string): boolean {
  const words = searchKey(query)
    .split(' ')
    .filter((word) => word !== '');
  const target = searchKey(haystack);
  return words.every((word) => target.includes(word));
}
