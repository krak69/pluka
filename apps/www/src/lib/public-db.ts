import { createServerClient } from '@pluka/db/server';

import { publicEnv } from '@/lib/env';

/**
 * Le client des fonctions que le site public appelle (01_ARCHITECTURE §4.1) :
 * deux écritures, `submit_presentation_request` (0152) et
 * `submit_contact_message` (0153), et une lecture, les guides publiés
 * (`list_published_guides`, `get_published_guide`, 0178). Clé publiable,
 * sans session.
 */
export function publicWriteClient() {
  const env = publicEnv();
  return createServerClient({
    url: env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
}
