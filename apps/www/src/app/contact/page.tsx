import type { Metadata } from 'next';
import Link from 'next/link';

import { SiteFooter } from '@/components/site-footer';
import * as home from '@/content/homepage';
import { LEGAL, legalComplete } from '@/content/legal';

/**
 * Contact — 05_ROUTES_FLOWS §12.9 (tranché le 2026-12-08 : Contact et pages
 * légales maintenant ; Blog, FAQ, Courses, Préparation trail et À propos
 * attendent leur contenu).
 *
 * Une page d'orientation, pas un formulaire : chaque demande a déjà sa porte.
 * L'adresse vient de `content/legal.ts`, la seule source des informations
 * légales ; tant qu'elle manque, la page n'est pas indexée.
 */
export function generateMetadata(): Metadata {
  return {
    title: 'Contact — PLUKA',
    robots: legalComplete() ? undefined : { index: false, follow: false },
  };
}

const TODO = '[à compléter]';

export default function ContactPage() {
  const email = LEGAL.privacyEmail;
  const mail = email === null ? TODO : <a href={`mailto:${email}`}>{email}</a>;

  return (
    <div className="lp-shell">
      <main className="lp-main lp-legal">
        <p>
          <Link href="/">PLUKA</Link>
        </p>

        <h1>Contact</h1>
        <p>
          PLUKA est en bêta et une petite équipe vous répond, en français ou en anglais, en général
          sous quelques jours.
        </p>

        <h2>Coureurs</h2>
        <p>
          Une question sur PLUKA, un souci dans l’application, une idée : écrivez à {mail}. Pour une
          information officielle sur une course (horaires, matériel, barrières), c’est
          l’organisation de la course qui fait foi&nbsp;: PLUKA cite ses sources sur chaque
          information.
        </p>

        <h2>Organisateurs</h2>
        <p>
          Pour présenter PLUKA à votre course, utilisez le{' '}
          <Link href="/organisateurs#contact">formulaire de demande de présentation</Link>. Si vous
          avez déjà un espace organisateur, écrivez à {mail} en précisant votre course.
        </p>

        <h2>Données personnelles</h2>
        <p>
          Pour accéder à vos données, les corriger ou les supprimer, écrivez à {mail}. La{' '}
          <Link href="/confidentialite">politique de confidentialité</Link> détaille ce que PLUKA
          conserve et pourquoi.
        </p>

        <h2>Signaler un contenu</h2>
        <p>
          Dans l’application, utilisez «&nbsp;Signaler&nbsp;» sous le message. Sinon, écrivez à{' '}
          {mail} en suivant les <Link href="/cgu#contenu-illicite">conditions d’utilisation</Link>.
        </p>
      </main>

      <SiteFooter
        layout="grid"
        tagline={home.footerTagline}
        columns={home.footerColumns}
        domain="pluka.run"
        disclaimer={home.footerDisclaimer}
      />
    </div>
  );
}
