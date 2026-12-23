import { SiteHeader } from '@/components/site-header';
import * as home from '@/content/homepage';
import * as org from '@/content/organisateurs';
import { umamiEvent } from '@/lib/umami';

/**
 * Les deux en-têtes configurés du site.
 *
 * Sur sa propre page, une audience garde des ancres courtes (`#tarifs`) ;
 * ailleurs — pages légales, FAQ, Contact — les mêmes entrées ramènent à la
 * section de la page d'accueil (`/#tarifs`).
 *
 * Décision du 2026-12-13 : l'app n'est pas ouverte au public avant la bêta de
 * janvier 2027. Pas de lien de connexion ; le coureur s'inscrit à la bêta sur
 * le formulaire Tally, l'organisateur nous écrit.
 */

/** Préfixe les ancres (`#tarifs`) ; une page (`/tarifs`) garde son chemin. */
function anchored(links: typeof home.navLinks, base: string) {
  return links.map((link) =>
    link.href.startsWith('#') ? { ...link, href: `${base}${link.href}` } : link,
  );
}

export function RunnerHeader({ onHome = false }: { readonly onHome?: boolean }) {
  return (
    <SiteHeader
      audience="coureur"
      claim={home.claim}
      links={onHome ? home.navLinks : anchored(home.navLinks, '/')}
      action={{
        label: 'Devenir bêta-testeur',
        href: home.betaSignupUrl(onHome ? 'entete' : 'entete_page'),
      }}
      cross={{
        href: '/organisateurs',
        title: 'Vous organisez une course ?',
        text: 'Voir PLUKA pour les organisateurs',
      }}
    />
  );
}

export function OrganizerHeader({ onLanding = true }: { readonly onLanding?: boolean }) {
  return (
    <SiteHeader
      audience="organisateur"
      claim={org.claim}
      links={onLanding ? org.navLinks : anchored(org.navLinks, '/organisateurs')}
      action={{
        label: 'Parler de mon événement',
        href: onLanding ? '#contact' : '/organisateurs#contact',
        tracking: umamiEvent('contact-organisateur', { position: 'entete' }),
      }}
      cross={{
        href: '/',
        title: 'Vous courez ?',
        text: 'Voir PLUKA côté coureur',
      }}
    />
  );
}
