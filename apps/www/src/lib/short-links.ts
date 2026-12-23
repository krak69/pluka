/**
 * Liens courts de l'ancienne page d'attente (pluka/landing, `vercel.json`) —
 * brief SEO du 2026-12-22, §5 « Ne rien casser en remplaçant la page
 * d'attente ».
 *
 * Ils sont imprimés dans des bios et des messages : quand `apps/www` prendra
 * `pluka.run`, ils doivent mener au même endroit avec les mêmes UTM. Les UTM
 * ne servent qu'ici, à l'entrée du site : jamais sur un lien interne.
 *
 * Redirections temporaires, comme sur la page d'attente : la destination
 * peut changer.
 */

export type ShortLink = {
  readonly source: string;
  readonly destination: string;
  readonly permanent: false;
};

export const SHORT_LINKS: readonly ShortLink[] = [
  {
    source: '/ig',
    destination:
      '/?utm_source=instagram&utm_medium=social&utm_campaign=prelancement&utm_content=bio',
    permanent: false,
  },
  {
    source: '/strava',
    destination: '/?utm_source=strava&utm_medium=social&utm_campaign=prelancement&utm_content=club',
    permanent: false,
  },
  {
    source: '/in',
    destination:
      '/?utm_source=linkedin&utm_medium=social&utm_campaign=prelancement&utm_content=profil',
    permanent: false,
  },
  {
    source: '/news',
    destination: '/?utm_source=newsletter&utm_medium=email&utm_campaign=prelancement',
    permanent: false,
  },
  {
    // Un code par organisation partenaire : lettres minuscules, chiffres, tirets.
    source: '/o/:code([a-z0-9-]{2,40})',
    destination: '/?utm_source=orga-:code&utm_medium=partenaire&utm_campaign=organisateurs',
    permanent: false,
  },
];
