import { createServerClient } from '@pluka/db/server';

import { publicEnv } from '@/lib/env';

/**
 * Le client des deux seules fonctions que le site public appelle :
 * `submit_presentation_request` (0152) et `submit_contact_message` (0153).
 * Clé publiable, sans session ; elles écrivent et ne lisent rien
 * (01_ARCHITECTURE §4.1).
 */
export function publicWriteClient() {
  const env = publicEnv();
  return createServerClient({
    url: env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
}
