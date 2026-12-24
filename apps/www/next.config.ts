import createMDX from '@next/mdx';
import type { NextConfig } from 'next';

import { SHORT_LINKS } from './src/lib/short-links';

/**
 * Site public — 01_ARCHITECTURE.md §4.1, §6.
 *
 * Indexable, SSR / SSG / ISR selon le besoin, aucune donnée privée. C'est la
 * seule des trois surfaces qui doit être trouvée par un moteur de recherche.
 */
const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,

  // Liens courts de l'ancienne page d'attente, avec leurs UTM (src/lib/short-links.ts).
  // /preparation-trail, page « Bientôt », est remplacée par le guide des sacs
  // (décision du 2026-12-24) : redirection permanente.
  async redirects() {
    return [
      ...SHORT_LINKS.map((link) => ({ ...link })),
      { source: '/preparation-trail', destination: '/guides/sacs-ultra-trail', permanent: true },
    ];
  },

  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          // §127 de 03_PRIVACY_RLS : les en-têtes de sécurité s'appliquent
          // aussi au site public. L'indexation, elle, reste ouverte.
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

/**
 * Guides en MDX (brief SEO du 2026-12-22, §6) : importés par
 * `app/guides/[slug]`, jamais servis comme routes. Pas de plugin remark ;
 * les tableaux d'un guide sont des composants, rendus depuis des données testées.
 */
const withMDX = createMDX({});

export default withMDX(nextConfig);
