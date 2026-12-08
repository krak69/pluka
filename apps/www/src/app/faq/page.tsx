import type { Metadata } from 'next';
import Link from 'next/link';

import { FaqList } from '@/components/faq-list';
import { NOINDEX, SimplePage } from '@/components/simple-page';
import * as home from '@/content/homepage';
import * as organisers from '@/content/organisateurs';

/**
 * FAQ — 05_ROUTES_FLOWS §12.9 (décision du 2026-12-08).
 *
 * Les questions vivent sur les landings, qui restent les pages référencées.
 * Cette page les réunit depuis les mêmes fichiers — aucun texte recopié — et
 * n'est pas indexée : le même contenu à deux adresses serait du contenu
 * dupliqué pour les moteurs de recherche.
 */
export const metadata: Metadata = { title: 'Questions fréquentes — PLUKA', robots: NOINDEX };

export default function FaqPage() {
  return (
    <SimplePage>
      <h1>Questions fréquentes</h1>

      <h2>Coureurs</h2>
      <FaqList entries={home.faq} />
      <p>
        <Link href="/">Découvrir PLUKA côté coureur</Link>
      </p>

      <h2>Organisateurs</h2>
      <FaqList entries={organisers.faq} compact />
      <p>
        <Link href="/organisateurs">Découvrir PLUKA pour les organisateurs</Link>
      </p>
    </SimplePage>
  );
}
