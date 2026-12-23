/**
 * Exemple de brief avant-course — brief SEO du 2026-12-22, §7 bis
 * (`/organisateurs/exemple-brief`).
 *
 * La démonstration à mettre en lien dans les mails : course fictive, signalée
 * comme telle, contenu statique, sans jeton ni donnée réelle. Les vrais briefs
 * partagés (`/b/[token]` dans l'app) restent en `noindex`.
 *
 * Même structure et mêmes tournures que le Brief de l'app
 * (`apps/app/src/lib/organizer-brief.ts`, 00_PRODUCT_SPEC §27.4) : « À
 * retenir », puis une bande par sujet. Mêmes chiffres que la landing
 * organisateurs (Grand Trail des Crêtes, Ultra 72, 1 091 inscrits, pic aux
 * Granges 10:40 → 11:20, 38 participants sur le parking, barrière du Refuge
 * du Lac 16:31 → 16:15, froid et vent au col de Bise).
 */

const NB = '\u00a0';

export const exampleBrief = {
  title: 'Exemple de brief avant-course pour un trail – PLUKA',
  description:
    'Le brief avant-course que PLUKA rédige pour une organisation de trail : état des informations, participants, questions, passages attendus, conditions et changements récents. Exemple sur une course fictive.',
  crumb: 'Exemple de brief',
  eyebrow: 'PLUKA pour les organisateurs de trail',
  h1: 'Exemple de brief avant-course',
  lede: `Voici le brief que PLUKA rédige pour votre équipe à une semaine du départ. Vous ne le construisez pas${NB}: il se met à jour tout seul jusqu’à la course.`,
  note: `Exemple${NB}: course fictive, données simulées.`,
  document: {
    label: `Brief avant-course · Grand Trail des Crêtes 2027 · J-7`,
    title: 'Brief organisation',
    updated: 'Mis à jour aujourd’hui à 14:20',
    text: 'Généré automatiquement par PLUKA. Données agrégées uniquement : aucune information personnelle de coureur.',
    takeaways: [
      'La vague 3 est plus dispersée que les deux autres.',
      'Pic attendu aux Granges entre 10:40 et 11:20.',
      '38 participants cherchent le parking assistance.',
    ],
    sections: [
      {
        title: 'Course',
        lines: [
          'Ultra 72 : informations principales publiées · 1 information à vérifier · 1 avis officiel en cours',
        ],
      },
      {
        title: 'Participants',
        lines: ['Ultra 72 : 1 091 inscrits, 842 ont activé PLUKA, 3 vagues de départ.'],
      },
      {
        title: 'Sujets participants',
        lines: [
          'Sujets les plus demandés à PLUKA ces 7 derniers jours : Assistance (38 participants), Transport (21 participants) et Sacs (14 participants).',
          'Assistance : 38 participants n’ont pas trouvé de réponse publiée.',
        ],
      },
      {
        title: 'Peloton et passages',
        lines: [
          'Prévision PLUKA · version bêta, calculée à partir des plans de 842 participants.',
          'Vagues 1 et 2 plutôt homogènes, vague 3 plus dispersée.',
          'Les Granges : pic attendu entre 10:40 et 11:20.',
          'Refuge du Lac : barrière à surveiller.',
        ],
      },
      {
        title: 'Conditions',
        lines: [
          'Col de Bise : froid et vent probables entre 15:30 et 19:00 ; 68 % du peloton devrait y passer pendant cette période.',
          'Une information : la décision reste celle de l’organisation.',
        ],
      },
      {
        title: 'Changements récents',
        lines: [
          'Il y a 3 jours · Ultra 72 · Mise à jour : Barrières horaires (Refuge du Lac, 16:31 → 16:15)',
        ],
      },
    ],
  },
  how: {
    title: 'Comment ce brief est construit',
    points: [
      'PLUKA le rédige à partir de vos informations publiées, de votre liste d’inscrits et des plans de vos participants. Vous n’avez rien à saisir.',
      'Il évolue avec la course : informations et participants d’abord, puis le peloton et les passages à un mois, les conditions à J-14, les changements récents à J-3.',
      'Il ne contient que des données agrégées : aucun plan individuel, aucun coureur nommé, jamais un groupe de moins de dix participants.',
      'L’analyse du peloton est en bêta : elle s’affiche quand assez de participants ont préparé leur course.',
      'Vous le partagez par lien privé avec votre équipe et vos bénévoles, sans compte PLUKA, et vous pouvez l’imprimer.',
    ],
  },
  cta: {
    text: 'Vous voulez ce brief pour votre course ?',
    label: 'Parler de mon événement',
    href: '/organisateurs#contact',
  },
} as const;
