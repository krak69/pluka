import type { ContactTopic } from '@pluka/domain';

/**
 * Texte de /contact — décision du 2026-12-13 : un vrai formulaire, avec un
 * sujet choisi dans une liste fermée (0153). Chaque sujet peut porter une aide
 * courte, qui oriente sans empêcher d'écrire.
 */

const NB = '\u00a0';

export const intro = {
  eyebrow: 'Contact',
  title: 'Écrivez-nous.',
  lede: `PLUKA est en bêta et une petite équipe vous répond, en français ou en anglais, en général dans la journée. Choisissez un sujet${NB}: votre message nous arrive directement.`,
} as const;

/** Les demandes qui ont déjà une meilleure porte qu'un message. */
export const otherDoors = {
  title: 'Avant d’écrire',
  items: [
    {
      text: 'Vous organisez une course et découvrez PLUKA',
      link: { href: '/organisateurs#contact', label: 'Demander une présentation' },
    },
    {
      text: 'Une question fréquente sur PLUKA',
      link: { href: '/faq', label: 'Lire les questions fréquentes' },
    },
    {
      text: `Une information officielle de course (horaires, matériel, barrières)${NB}: l’organisation fait foi, et PLUKA cite ses sources sur chaque information`,
    },
  ],
} as const;

export interface TopicOption {
  readonly value: ContactTopic;
  readonly label: string;
  /** Une aide courte, affichée quand ce sujet est choisi. */
  readonly hint?: string;
  /** Un lien qui répond mieux qu'un message, affiché avec l'aide. */
  readonly link?: { readonly href: string; readonly text: string };
}

export const topics: readonly TopicOption[] = [
  { value: 'question', label: 'Une question sur PLUKA' },
  {
    value: 'app_issue',
    label: 'Un problème dans l’application',
    hint: `Dites-nous sur quel écran, ce que vous faisiez et ce que vous voyiez${NB}: nous irons plus vite.`,
  },
  {
    value: 'race_info',
    label: 'Une course ou une information',
    hint: `Une course qui manque, une information à corriger${NB}? Nommez la course et son édition. Pour une information officielle, c’est l’organisation de la course qui fait foi.`,
  },
  {
    value: 'organizer_space',
    label: 'Mon espace organisateur',
    hint: 'Précisez votre course et votre organisation.',
    link: {
      href: '/organisateurs#contact',
      text: `Pas encore sur PLUKA${NB}? Demandez une présentation`,
    },
  },
  {
    value: 'personal_data',
    label: 'Mes données personnelles',
    hint: `Accès, correction, suppression${NB}: écrivez depuis l’adresse de votre compte. Nous répondons sous un mois.`,
    link: { href: '/confidentialite', text: 'Lire la politique de confidentialité' },
  },
  {
    value: 'report',
    label: 'Signaler un contenu',
    hint: `Dans l’application, «${NB}Signaler${NB}» sous le message est plus rapide. Sinon, dites-nous où se trouve le contenu et pourquoi il pose problème.`,
    link: { href: '/cgu#contenu-illicite', text: 'Voir les conditions d’utilisation' },
  },
  { value: 'press', label: 'Presse ou partenariat' },
  { value: 'other', label: 'Autre chose' },
];

export const form = {
  label: 'Nous écrire',
  title: 'Un sujet, un message.',
  topicLegend: 'Sujet',
  submit: 'Envoyer mon message',
  privacyNote: `Votre message nous est transmis par e-mail, sans être conservé sur PLUKA. Nous ne l’utilisons que pour vous répondre.`,
  sent: {
    label: 'Message envoyé',
    title: 'Merci, votre message est parti.',
    text: 'Nous vous répondons à l’adresse indiquée, en général dans la journée.',
  },
} as const;
