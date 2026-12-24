/**
 * Guides coureur — brief SEO du 2026-12-22, §6 et lot 5.
 *
 * Le texte de chaque guide est un fichier MDX (`content/guides/<slug>.mdx`) ;
 * ses métadonnées sont ici, pour la liste, le sitemap et les balises.
 *
 * Règle du brief : « Chaque texte est relu par Clément. L'IA peut aider à
 * rédiger, pas publier. » Un guide non relu (`reviewedOn: null`) reste
 * accessible par son adresse pour la relecture, mais il est `noindex`, absent
 * de la liste, du sitemap et des liens du site. Le publier, c'est renseigner
 * la date de relecture, qui devient la date « Mis à jour le ».
 */

export type Guide = {
  readonly slug: string;
  /** Balise title, telle que le brief la donne. */
  readonly title: string;
  readonly h1: string;
  readonly description: string;
  /** Date de la relecture de Clément (AAAA-MM-JJ), ou `null` tant que le guide est un brouillon. */
  readonly reviewedOn: string | null;
  /** La page produit vers laquelle le guide renvoie (brief §6, colonne « Lien vers »). */
  readonly related: { readonly label: string; readonly href: string };
};

export const GUIDES: readonly Guide[] = [
  {
    slug: 'temps-de-passage-trail',
    title: 'Calculer ses temps de passage en trail : la méthode',
    h1: 'Calculer ses temps de passage en trail : la méthode',
    description:
      'Découper le parcours, tenir compte du dénivelé, répartir son objectif et ajouter ses arrêts : la méthode, avec un exemple complet calculé à allure constante puis selon le relief.',
    // Relu par Clément le 2026-12-23.
    reviewedOn: '2026-12-23',
    related: { label: 'Le plan de course PLUKA', href: '/plan-de-course' },
  },
  {
    // Guide 3 du brief, rédigé le 2026-12-24. Chaque chiffre vient de la
    // position de l'ISSN (Tiller et al. 2019), texte intégral lu le 2026-12-24.
    slug: 'nutrition-ultra-trail',
    title: 'Nutrition en ultra-trail : combien et quand',
    h1: 'Nutrition en ultra-trail : combien et quand',
    description:
      'Glucides, boisson, sodium et caféine : les repères par heure de l’ISSN, puis la méthode pour passer d’une cible par heure à une liste par ravitaillement, avec un exemple complet sur 80 km.',
    // Brouillon : à relire par Clément avant publication (brief §6).
    reviewedOn: '2026-12-24',
    related: { label: 'La nutrition avec PLUKA', href: '/nutrition' },
  },
  {
    // Guide 4 du brief, rédigé le 2026-12-24.
    slug: 'assistance-ultra-trail',
    title: 'Assistance en ultra-trail : bien briefer ses proches',
    h1: 'Assistance en ultra-trail : bien briefer ses proches',
    description:
      'Lieu et accès, heure de passage et fenêtre, ce qu’il faut t’apporter et quoi faire en cas de retard : un modèle de brief à recopier pour ton assistance, avec un exemple complet.',
    // Relu par Clément le 2026-12-24.
    reviewedOn: '2026-12-24',
    related: { label: 'L’assistance avec PLUKA', href: '/assistance' },
  },
  {
    // Guide 2 du brief, rédigé le 2026-12-24. Le brief prévoit aussi des liens
    // vers 3 pages de course : à ajouter quand des courses réelles seront publiées.
    slug: 'barrieres-horaires-trail',
    title: 'Barrières horaires en trail : calculer sa marge',
    h1: 'Barrières horaires en trail : calculer sa marge',
    description:
      'Arrivée ou départ du ravito, heure ou temps de course : lire une barrière dans le règlement, calculer sa marge à chaque point, avec un exemple complet où l’arrêt change tout.',
    // Relu par Clément le 2026-12-24.
    reviewedOn: '2026-12-24',
    related: { label: 'Le plan de course PLUKA', href: '/plan-de-course' },
  },
  {
    // Guide 5 du brief, rédigé le 2026-12-24 pour remplacer /preparation-trail.
    // Lien vers /preparation plutôt que /plan-de-course : la page n'existait pas
    // quand le brief a été écrit.
    slug: 'sacs-ultra-trail',
    title: 'Préparer ses sacs pour un ultra-trail',
    h1: 'Préparer ses sacs pour un ultra-trail',
    description:
      'Sac porté, assistance, drop bag, arrivée : une liste par sac et par moment, et le calcul des portions d’après tes heures de passage, avec un exemple complet sur 80 km.',
    // Relu par Clément le 2026-12-24.
    reviewedOn: '2026-12-24',
    related: { label: 'Matériel et sacs avec PLUKA', href: '/preparation' },
  },
];

export function findGuide(slug: string): Guide | undefined {
  return GUIDES.find((guide) => guide.slug === slug);
}

export function isPublished(guide: Guide): boolean {
  return guide.reviewedOn !== null;
}

/** Les guides relus, du plus récemment mis à jour au plus ancien. */
export function publishedGuides(): Guide[] {
  return GUIDES.filter(isPublished).sort((left, right) =>
    (right.reviewedOn ?? '').localeCompare(left.reviewedOn ?? ''),
  );
}

export function guidePath(guide: Pick<Guide, 'slug'>): string {
  return `/guides/${guide.slug}`;
}
