import type { Metadata } from 'next';
import Link from 'next/link';

import { NOINDEX, SimplePage } from '@/components/simple-page';
import * as home from '@/content/homepage';

/**
 * À propos — 05_ROUTES_FLOWS §12.9 (décision du 2026-12-08).
 *
 * Provisoire : la page ne dit que ce que les landings publient déjà, lu depuis
 * les mêmes fichiers, sans rien ajouter sur l'équipe. Elle n'est pas indexée
 * tant qu'elle n'a pas son propre texte (contenu dupliqué) ; Clément y
 * ajoutera le sien.
 */
export const metadata: Metadata = { title: 'À propos — PLUKA', robots: NOINDEX };

export default function AboutPage() {
  return (
    <SimplePage>
      <h1>À propos</h1>
      <p>{home.footerTagline}</p>
      <p>{home.hero.lede}</p>
      <p>{home.footerDisclaimer}</p>

      <h2>{home.earlyAccess.title}</h2>
      <p>{home.earlyAccess.lede}</p>

      <h2>{home.organisers.eyebrow}</h2>
      <p>{home.organisers.lede}</p>
      <p>
        <Link href="/organisateurs">PLUKA pour les organisateurs</Link> ·{' '}
        <Link href="/contact">Contact</Link>
      </p>
    </SimplePage>
  );
}
