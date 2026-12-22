import type { MetadataRoute } from 'next';

import { publicEnv } from '@/lib/env';

/**
 * Tout est ouvert aux moteurs et le sitemap est annoncé — brief SEO §5.
 *
 * Rien n'est bloqué ici : une page `noindex` doit rester lisible pour que le
 * moteur voie son `noindex`. `app` et `admin` portent leur propre `noindex`
 * sur leurs domaines (03_PRIVACY_RLS §81).
 */
export default function robots(): MetadataRoute.Robots {
  const site = publicEnv().NEXT_PUBLIC_SITE_URL.replace(/\/$/, '');
  return {
    rules: { userAgent: '*', allow: '/' },
    sitemap: `${site}/sitemap.xml`,
  };
}
