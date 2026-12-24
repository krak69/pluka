import { revalidateTag } from 'next/cache';

import { revalidateAuthorized } from '@/lib/revalidate-auth';
import { GUIDES_CACHE_TAG } from '@/lib/site-guides';

/**
 * Rafraîchit les guides à la demande de l'administration — 01_ARCHITECTURE
 * §4.1, décision du 2026-12-24.
 *
 * Secret partagé `GUIDES_REVALIDATE_SECRET`. Sans secret configuré, la route
 * refuse tout : le cache expire alors de lui-même dans l'heure. Elle ne lit
 * ni n'écrit rien d'autre.
 */
export function POST(request: Request): Response {
  if (
    !revalidateAuthorized(
      request.headers.get('authorization'),
      process.env.GUIDES_REVALIDATE_SECRET,
    )
  ) {
    return new Response(null, { status: 401 });
  }
  // Pas de contenu périmé servi : Clément voit sa publication au rechargement.
  revalidateTag(GUIDES_CACHE_TAG, { expire: 0 });
  return new Response(null, { status: 204 });
}
