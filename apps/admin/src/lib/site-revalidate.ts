import { publicEnv } from '@/lib/env';

/**
 * Demande au site public de rafraîchir ses guides — 01_ARCHITECTURE §4.1.
 *
 * Les pages des guides sont en cache sous l'étiquette `guides` ; cet appel les
 * invalide tout de suite après une publication, une dépublication ou une
 * modification d'un guide publié. Sans secret configuré, ou si le site ne
 * répond pas, rien n'échoue : le cache expire de lui-même dans l'heure, et
 * l'écran le dit.
 */
export type SiteRefresh = 'done' | 'later';

export async function refreshSiteGuides(): Promise<SiteRefresh> {
  const secret = process.env.GUIDES_REVALIDATE_SECRET;
  if (secret === undefined || secret.length < 32) return 'later';

  try {
    const response = await fetch(
      new URL('/api/guides/revalidate', publicEnv().NEXT_PUBLIC_SITE_URL),
      {
        method: 'POST',
        headers: { authorization: `Bearer ${secret}` },
        cache: 'no-store',
        signal: AbortSignal.timeout(5_000),
      },
    );
    return response.ok ? 'done' : 'later';
  } catch {
    return 'later';
  }
}
