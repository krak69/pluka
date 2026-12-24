import type { GuideBody } from '@pluka/contracts';

import {
  guideBlockText,
  guideImages,
  guideLinks,
  guideOutline,
  guideWordCount,
} from './content.js';

/**
 * Conseils de référencement d'un guide (0178) : des repères, pas une note.
 *
 * Aucun conseil n'empêche de publier : c'est Clément qui relit et décide
 * (brief SEO §6). Les seuils sont ceux de l'usage courant (titre et
 * description lisibles en entier dans une page de résultats, une première
 * phrase qui répond à la question posée) ; ils se lisent à l'écran avec leur
 * raison, jamais en pourcentage (AGENTS §49).
 */

export type GuideSeoLevel = 'ok' | 'advice';

export interface GuideSeoCheck {
  readonly key:
    | 'title_length'
    | 'description_length'
    | 'slug_length'
    | 'answer_first'
    | 'sections'
    | 'heading_order'
    | 'length'
    | 'internal_links'
    | 'related_page'
    | 'images_alt';
  readonly level: GuideSeoLevel;
  readonly message: string;
}

export interface GuideSeoInput {
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly body: GuideBody;
  readonly relatedHref: string | null;
}

function check(
  key: GuideSeoCheck['key'],
  ok: boolean,
  okMessage: string,
  advice: string,
): GuideSeoCheck {
  return { key, level: ok ? 'ok' : 'advice', message: ok ? okMessage : advice };
}

export function guideSeoChecks(input: GuideSeoInput): readonly GuideSeoCheck[] {
  const title = input.title.trim().length;
  const description = input.description.trim().length;
  const outline = guideOutline(input.body);
  const sections = outline.filter((entry) => entry.level === 2).length;
  const first = input.body.content.find((block) => block.type !== 'image');
  const firstText = first?.type === 'paragraph' ? guideBlockText(first) : '';
  const words = guideWordCount(input.body);
  const internal = guideLinks(input.body).filter((href) => href.startsWith('/')).length;
  const images = guideImages(input.body);

  return [
    check(
      'title_length',
      title >= 30 && title <= 65,
      `Titre de ${title} caractères : il s'affiche en entier dans les résultats.`,
      `Titre de ${title} caractères : visez 30 à 65 pour qu'il s'affiche en entier dans les résultats.`,
    ),
    check(
      'description_length',
      description >= 120 && description <= 160,
      `Description de ${description} caractères : bonne longueur.`,
      `Description de ${description} caractères : visez 120 à 160, au-delà elle est coupée.`,
    ),
    check(
      'slug_length',
      input.slug.length <= 60,
      'Adresse courte et lisible.',
      'Adresse longue : gardez les mots-clés, retirez le reste.',
    ),
    check(
      'answer_first',
      firstText.length >= 120,
      'Le guide s’ouvre sur un paragraphe qui répond à la question.',
      'Ouvrez sur un paragraphe d’au moins deux phrases qui répond directement à la question du titre.',
    ),
    check(
      'sections',
      sections >= 2,
      `${sections} sections (titres de niveau 2).`,
      'Découpez le guide en au moins deux sections, avec des titres de niveau 2.',
    ),
    check(
      'heading_order',
      outline[0]?.level !== 3,
      'Les titres se suivent dans l’ordre.',
      'Le premier titre est de niveau 3 : commencez par un titre de niveau 2.',
    ),
    check(
      'length',
      words >= 600,
      `${words} mots.`,
      `${words} mots : un guide complet en compte souvent au moins 600.`,
    ),
    check(
      'internal_links',
      internal >= 1,
      `${internal} lien${internal > 1 ? 's' : ''} vers d’autres pages du site.`,
      'Ajoutez au moins un lien vers une autre page du site (un guide, une page produit).',
    ),
    check(
      'related_page',
      input.relatedHref !== null,
      'Le guide est relié à une page produit, qui l’affichera.',
      'Reliez le guide à une page produit : elle le proposera à ses visiteurs.',
    ),
    check(
      'images_alt',
      images.every((image) => image.alt.trim().length >= 3),
      images.length === 0
        ? 'Aucune image.'
        : `${images.length} image${images.length > 1 ? 's' : ''}, toutes décrites.`,
      'Chaque image a besoin d’un texte alternatif qui la décrit.',
    ),
  ];
}
