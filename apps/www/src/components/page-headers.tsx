import { SiteHeader } from '@/components/site-header';
import * as home from '@/content/homepage';
import * as org from '@/content/organisateurs';
import { publicEnv } from '@/lib/env';

/**
 * Les deux en-têtes configurés du site.
 *
 * Sur sa propre page, une audience garde des ancres courtes (`#tarifs`) ;
 * ailleurs — pages légales, FAQ, Contact — les mêmes entrées ramènent à la
 * section de la page d'accueil (`/#tarifs`).
 */

function anchored(links: typeof home.navLinks, base: string) {
  return links.map((link) => ({ ...link, href: `${base}${link.href}` }));
}

export function RunnerHeader({ onHome = false }: { readonly onHome?: boolean }) {
  const app = publicEnv().NEXT_PUBLIC_APP_URL;

  return (
    <SiteHeader
      audience="coureur"
      claim={home.claim}
      links={onHome ? home.navLinks : anchored(home.navLinks, '/')}
      action={{ label: 'Préparer ma course', href: app }}
      login={{ label: 'Connexion', href: `${app}/connexion` }}
      cross={{
        href: '/organisateurs',
        title: 'Vous organisez une course ?',
        text: 'Voir PLUKA pour les organisateurs',
      }}
    />
  );
}

export function OrganizerHeader() {
  const app = publicEnv().NEXT_PUBLIC_APP_URL;

  return (
    <SiteHeader
      audience="organisateur"
      claim={org.claim}
      links={org.navLinks}
      action={{ label: 'Parler de mon événement', href: '#contact' }}
      login={{ label: 'Espace organisateur', href: `${app}/org` }}
      cross={{
        href: '/',
        title: 'Vous courez ?',
        text: 'Voir PLUKA côté coureur',
      }}
    />
  );
}
