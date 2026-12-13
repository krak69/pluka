import { ArrowRightIcon } from '@phosphor-icons/react/ssr';
import type { Metadata } from 'next';
import Link from 'next/link';

import { ContactMessageForm } from '@/app/contact/contact-form';
import { RunnerHeader } from '@/components/page-headers';
import { SiteFooter } from '@/components/site-footer';
import { intro, otherDoors } from '@/content/contact';
import * as home from '@/content/homepage';
import { legalComplete } from '@/content/legal';

/**
 * Contact — 05_ROUTES_FLOWS §12.9.
 *
 * Décision du 2026-12-13 : un vrai formulaire, avec un sujet choisi dans une
 * liste fermée, qui part à la boîte PLUKA par le worker (0153). Les demandes
 * qui ont déjà leur porte (présentation organisateur, FAQ, information
 * officielle) sont rappelées à côté. L'adresse n'est pas affichée ici, pour
 * limiter le spam : seules les pages légales la citent, parce qu'elles le doivent.
 */
export function generateMetadata(): Metadata {
  return {
    title: 'Contact — PLUKA',
    description:
      'Une question, un problème, une information de course à corriger : écrivez à l’équipe PLUKA.',
    robots: legalComplete() ? undefined : { index: false, follow: false },
  };
}

export default function ContactPage() {
  return (
    <div className="lp-shell">
      <RunnerHeader />

      <main className="lp-main">
        <section className="lp-section lp-contact" aria-labelledby="contact-title">
          <div className="lp-wrap lp-contact-grid">
            <div className="lp-head lp-contact-intro">
              <p className="pk-label lp-label-forest">{intro.eyebrow}</p>
              <h1 id="contact-title" className="lp-h2">
                {intro.title}
              </h1>
              <p className="lp-lede">{intro.lede}</p>
            </div>

            <ContactMessageForm />

            <div className="lp-contact-side">
              <div className="lp-doors">
                <p className="pk-label lp-label-forest">{otherDoors.title}</p>
                <ul className="lp-door-list">
                  {otherDoors.items.map((item) => (
                    <li key={item.text} className="lp-door">
                      <p className="lp-p">{item.text}</p>
                      {'link' in item ? (
                        <Link href={item.link.href} className="lp-door-link">
                          {item.link.label}
                          <ArrowRightIcon size={16} aria-hidden="true" />
                        </Link>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter
        tagline={home.footerTagline}
        columns={home.footerColumns}
        domain="pluka.run"
        disclaimer={home.footerDisclaimer}
      />
    </div>
  );
}
