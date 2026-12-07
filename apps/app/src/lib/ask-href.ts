/* Sans dépendance serveur : importé par la barre de l'application et le champ de question. */

/** L'adresse de l'écran, dans une conversation donnée ou une nouvelle. */
export function askHref(
  participantRaceId: string,
  target: { readonly conversationId?: string; readonly fresh?: boolean } = {},
): string {
  const base = `/courses/${encodeURIComponent(participantRaceId)}/demander`;
  if (target.fresh === true) return `${base}?nouvelle=1`;
  if (target.conversationId !== undefined) {
    return `${base}?conversation=${encodeURIComponent(target.conversationId)}`;
  }
  return base;
}
