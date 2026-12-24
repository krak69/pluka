/**
 * Contenu de la page Organisateurs.
 *
 * Réécrit le 2026-12-13 à partir de l'espace organisateur réellement livré
 * dans `apps/app` (/org) : Ma course (informations, sources, épreuves, édition
 * dupliquée), publication avec provenance, changements officiels signalés aux
 * participants, Participants (import, invitations), Analyse (bêta), Brief
 * partageable, questions agrégées, Conditions, site de l'événement, équipe.
 *
 * L'exemple est une course fictive (06_DESIGN_SYSTEM §117) et le reste
 * affiché comme tel : « données simulées ».
 *
 * Ton organisation (06 §149) : « PLUKA fait le travail », des conclusions, pas
 * de jargon analytique.
 */

import type { FaqEntry } from '@/components/faq-list';
import type { FooterColumn } from '@/components/site-footer';
import type { NavLink } from '@/components/site-header';
import { OFFERS } from '@/content/offers';
import { CGV_FOOTER_LINKS } from '@/content/legal';

const NB = ' ';

export const claim = 'Vos informations officielles, transformées en préparation';

/** 06 §77 : pourquoi PLUKA, fonctionnement, participants, FAQ. */
export const navLinks: readonly NavLink[] = [
  // Dans l'ordre des sections de la page.
  { label: 'Comment ça marche', href: '#fonctionnement' },
  { label: 'Pourquoi PLUKA', href: '#pourquoi' },
  { label: 'Vos participants', href: '#participants' },
  { label: 'Questions', href: '#questions' },
];

export const demoNote = 'Exemple de démonstration · course fictive · données simulées';

export const hero = {
  eyebrow: 'PLUKA pour les organisateurs de trail',
  title: 'Votre course, plus claire avant même le départ.',
  lede: 'Donnez à PLUKA les informations que vous avez déjà. PLUKA vérifie leur cohérence, prépare chaque participant individuellement et vous remonte ce qui mérite votre attention.',
  primary: 'Parler de mon événement',
  secondary: 'Voir comment ça marche',
  note: 'Bêta en janvier 2027 · premiers organisateurs accompagnés dès maintenant.',
  brief: {
    label: 'Brief avant-course',
    event: 'Grand Trail des Crêtes',
    when: 'J-7 · mis à jour aujourd’hui 14:20',
    pointsLabel: '3 points à retenir',
    points: [
      'La vague 3 est plus dispersée que les deux autres.',
      'Pic attendu aux Granges entre 10:40 et 11:20.',
      '38 participants cherchent le parking assistance.',
    ],
    conditionsLabel: 'Conditions · dès J-14',
    conditionsTitle: 'Froid et vent probables au col de Bise',
    conditionsText: 'Une majorité du peloton devrait y passer pendant cette période.',
  },
} as const;

export const observation = {
  eyebrow: 'Le constat',
  title: 'Vos informations existent déjà. Elles arrivent trop tard, ou pas au bon endroit.',
  pains: [
    { icon: 'FilePdf', label: 'Le règlement est lu une fois, puis oublié' },
    { icon: 'Envelope', label: 'Les mêmes questions reviennent chaque année' },
    { icon: 'ChatsCircle', label: 'Des réponses approximatives circulent sur les réseaux' },
    { icon: 'UsersThree', label: 'Les accompagnants arrivent au mauvais endroit' },
  ],
  text: `Un règlement de vingt-quatre pages est un document juridique, pas un outil de préparation. PLUKA ne le remplace pas${NB}: il en extrait ce qui concerne chaque coureur — sa barrière, son matériel, sa zone d’assistance — et le lui présente au bon moment, en citant toujours votre document.`,
} as const;

export const steps = {
  eyebrow: 'Comment ça marche',
  title: 'Vous fournissez ce que vous avez déjà. PLUKA fait le travail.',
  items: [
    {
      num: '01',
      title: 'Vous fournissez',
      text: 'Règlement, guide coureur, trace GPX, liste d’inscrits. Un lien vers votre site suffit pour démarrer.',
    },
    {
      num: '02',
      title: 'PLUKA analyse',
      text: 'Cohérence des documents, composition du peloton, principaux passages sur le parcours, questions de vos participants.',
    },
    {
      num: '03',
      title: 'Vous décidez',
      text: 'Vous ne vérifiez que ce qui mérite votre attention. Rien n’est publié comme officiel sans votre validation.',
    },
  ],
  note: `Aucune intégration technique pour commencer. Pas de double saisie, pas de PC course à remplacer, pas de nouvel outil le jour J.`,
} as const;

/** Les quatre verbes de la page : contrôle, analyse, anticipe, écoute. */
export const pillars = {
  eyebrow: 'Pourquoi PLUKA',
  title: 'Des conclusions, pas un tableau de bord de plus.',
  cards: [
    {
      label: 'PLUKA contrôle',
      title: 'Une course cohérente avant publication.',
      text: 'PLUKA compare votre site, votre règlement, votre guide et votre GPX. Vos contradictions remontent avant celles de vos participants.',
      kind: 'control',
    },
    {
      label: 'PLUKA analyse',
      title: 'Comprenez votre peloton sans devenir analyste.',
      text: 'Vagues, profils et plans agrégés : PLUKA ne restitue que les conclusions, jamais un coureur en particulier.',
      kind: 'analysis',
    },
    {
      label: 'PLUKA anticipe',
      title: 'Voyez les grands moments de votre course.',
      text: 'Les passages attendus point par point, à partir des plans de vos participants : des estimations agrégées, pas des certitudes.',
      kind: 'flow',
    },
    {
      label: 'PLUKA écoute',
      title: 'Découvrez ce que vos participants ne comprennent pas.',
      text: 'Les questions posées à PLUKA sont regroupées par thème. Vous répondez une fois : la réponse devient officielle pour tous.',
      kind: 'listen',
    },
  ],
  control: {
    label: 'Assistance · Les Granges',
    rows: [
      { k: 'Règlement', v: 'autorisée' },
      { k: 'Guide coureur', v: 'non mentionnée' },
    ],
    verdict: 'À vérifier avant publication',
  },
  analysis: {
    label: 'Ultra 72 · 1 091 participants',
    lines: ['Vagues 1 et 2 · plutôt homogènes', 'Vague 3 · plus dispersée'],
  },
  flow: {
    label: 'Passages attendus · Les Granges',
    /** Hauteur relative ; le pic à 100 passe en Aube. */
    /** Tranches de 20 minutes : le pic 10:40 → 11:20 du brief couvre les deux tranches marquées. */
    bars: [
      { t: '09:40', v: 22, peak: false },
      { t: '10:00', v: 44, peak: false },
      { t: '10:20', v: 72, peak: false },
      { t: '10:40', v: 100, peak: true },
      { t: '11:00', v: 94, peak: true },
      { t: '11:20', v: 58, peak: false },
      { t: '11:40', v: 30, peak: false },
    ],
    peak: 'Pic 10:40 → 11:20',
  },
  listen: {
    askedBy: '38 participants',
    question: `«${NB}Où peut se garer mon accompagnant aux Granges${NB}?${NB}»`,
    missing: 'Aucune réponse officielle assez précise',
  },
  betaNote:
    'L’analyse du peloton est en bêta : elle s’affiche dès qu’assez de participants ont préparé leur course, jamais sur un groupe de moins de dix.',
} as const;

export const backOffice = {
  eyebrow: 'Votre espace organisateur',
  title: 'Vous restez la source officielle.',
  text: 'Chaque information détectée dans vos documents vous est présentée avec sa provenance. Vous validez, corrigez ou refusez. Chaque règle affichée à un coureur renvoie vers votre document, page et article compris.',
  points: [
    'Une information, une source : document, page, article',
    'Statuts explicites : officielle, validée PLUKA, communauté',
    'Une nouvelle édition se prépare en dupliquant la précédente',
    'Votre équipe avec ses rôles : propriétaire, admin, éditeur, lecteur',
  ],
  tabs: ['Informations', 'Sources', 'Épreuves', 'Participants'],
  rows: [
    {
      label: 'Matériel obligatoire',
      status: 'Officielle',
      tone: 'official',
      src: 'Règlement 2027 · page 11 · art. 7.2',
    },
    {
      label: 'Barrière Refuge du Lac 16:31',
      status: 'Officielle',
      tone: 'official',
      src: 'Règlement 2027 · page 13 · art. 8.1',
    },
    {
      label: 'Dépôt du sac d’arrivée',
      status: 'À vérifier',
      tone: 'check',
      src: 'Guide coureur 2027 · page 18',
    },
    {
      label: 'Parking assistance Les Granges',
      status: 'Communauté',
      tone: 'community',
      src: 'Retour de 3 participants · 2026',
    },
  ],
} as const;

export const changes = {
  eyebrow: 'Changements officiels',
  title: 'Une correction publiée atteint chaque participant concerné.',
  text: `Vous modifiez une barrière, une distance ou le matériel${NB}: la nouvelle version est publiée avec sa source, l’ancienne reste dans l’historique. Les participants concernés sont prévenus par e-mail et voient l’avant et l’après dans leur préparation.`,
  note: 'Une fois la course partie, PLUKA n’envoie plus d’alerte : le jour J reste à vos outils et à vos équipes.',
  item: 'Barrière du Refuge du Lac',
  before: '16:31',
  after: '16:15',
  impact: '412 participants prévenus',
} as const;

export const brief = {
  eyebrow: 'Votre brief avant-course',
  title: 'Tout ce qui compte. Une seule page.',
  lede: 'PLUKA rédige votre brief et le fait évoluer jusqu’au départ. Vous ne le construisez pas.',
  note: `Partagez-le par lien privé avec votre équipe et vos bénévoles${NB}: pas besoin de compte PLUKA pour le lire. Il ne contient que des données agrégées, aucune information personnelle de coureur.`,
  cardTitle: 'Ultra 72 · J-7',
  example: { label: 'Voir un exemple de brief complet', href: '/organisateurs/exemple-brief' },
  cardUpdated: 'Mis à jour aujourd’hui · 14:20',
  sections: [
    {
      title: 'Course',
      lines: ['Informations principales validées.', '1 point à vérifier : parking assistance.'],
    },
    {
      title: 'Peloton',
      lines: ['1 091 participants.', 'Vague 3 plus dispersée que les deux autres.'],
    },
    {
      title: 'Parcours',
      lines: ['Les Granges : pic 10:40 → 11:20.', 'Refuge du Lac : barrière à surveiller.'],
    },
    { title: 'Participants', lines: ['Assistance : premier sujet de questions.'] },
    { title: 'Conditions', lines: ['Froid et vent probables au col de Bise.'] },
  ],
} as const;

export const conditions = {
  eyebrow: 'Conditions',
  title: 'À J-14, le terrain entre dans l’analyse.',
  lede: 'Avant J-14, PLUKA n’affiche aucune tendance météo — ni à vos participants, ni à vous. Ensuite, les conditions prévues sont croisées avec les passages attendus de votre peloton.',
  decision:
    'PLUKA éclaire la décision ; l’organisation reste seule à décider d’un kit froid, d’un parcours de repli ou d’une consigne. Une décision publiée est visible par tous vos participants, gratuitement, au-dessus de la prévision.',
  point: 'Col de Bise',
  risk: 'froid et vent probables',
  window: '15:30 → 19:00',
  figure: '68 %',
  figureText: 'du peloton devrait traverser la zone pendant cette période.',
} as const;

export const participant = {
  eyebrow: 'Vos participants',
  title: 'De votre invitation à son premier plan de course.',
  lede: `Importez votre liste d’inscrits : chaque participant reçoit une invitation de votre part et retrouve un espace déjà rempli avec vos informations. Avec le Pass Édition, vous lui offrez sa préparation complète${NB}: nutrition, assistance et conditions dès J-14, sans aucun prix affiché.`,
  flow: [
    {
      title: 'Import de vos inscrits',
      text: 'Un fichier CSV : nom, e-mail, épreuve, dossard. Rien de plus n’est nécessaire.',
    },
    {
      title: 'Invitation de votre organisation',
      text: `«${NB}Ton espace Ultra 72 est prêt${NB}» : épreuve et vague déjà renseignées.`,
    },
    {
      title: 'Il fixe son objectif',
      text: 'Un temps visé, une question sur son assistance. Rien d’autre.',
    },
    {
      title: 'Son plan est prêt',
      text: 'Passages, marges aux barrières, matériel, sacs, puis nutrition et assistance.',
    },
  ],
  cardTitle: 'Ultra 72',
  cardMeta: '72 km · D+ 4 600 m · départ 06:00',
  rows: [
    { icon: 'Path', label: 'Plan de course', v: '12 h 30' },
    { icon: 'ClockCountdown', label: 'Barrières suivies', v: '4' },
    { icon: 'ListChecks', label: 'Matériel identifié', v: '22' },
    { icon: 'UsersThree', label: 'Points d’assistance', v: '2' },
    { icon: 'Mountains', label: 'Conditions point par point', v: 'dès J-14' },
  ],
  officialText:
    'Assistance autorisée uniquement dans la zone prévue, à la sortie du ravitaillement.',
  officialSource: 'Votre règlement 2027 · page 14 · article 9.1',
} as const;

/** Section conservée : décision S5 du brief SEO, 2026-12-22. */
export const showEventSite = true;

export const site = {
  eyebrow: 'Site de l’événement',
  title: 'Votre site d’événement, nourri par les mêmes informations.',
  text: 'Présentation, infos pratiques avant, pendant et après la course, programme, galerie photo et formulaire de contact : vous publiez un site propre à vos couleurs, sans refaire la saisie. Les départs de vos épreuves s’y ajoutent d’eux-mêmes.',
  pages: ['Accueil', 'Infos pratiques', 'Programme', 'Galerie', 'Contact'],
} as const;

export const privacy = {
  eyebrow: 'Confidentialité',
  title: 'Le plan reste celui du participant.',
  neverLabel: `L’organisation ne voit jamais${NB}:`,
  never: [
    'Objectif individuel',
    'Horaires personnels',
    'Plan personnel',
    'Nutrition',
    'Assistance privée',
    'Sacs et notes',
  ],
  text: `Vos analyses reposent uniquement sur des données agrégées, avec un seuil${NB}: rien ne s’affiche sur un groupe de moins de dix participants. Aucun classement, aucun score individuel, aucun participant «${NB}à risque${NB}». C’est vrai même quand vous offrez la préparation.`,
} as const;

export const scope = {
  title: 'Ce que PLUKA fait — et ne fait pas.',
  doLabel: 'PLUKA prend en charge',
  /** `edition` : compris pour vos coureurs avec le Pass Édition, sinon s'ils l'achètent eux-mêmes. */
  doList: [
    { text: 'Structurer vos documents en informations sourcées', edition: false },
    { text: 'Construire le plan personnel de chaque participant', edition: false },
    { text: 'Traduire le matériel obligatoire en checklist', edition: false },
    { text: 'Prévenir les participants quand une information change', edition: false },
    { text: 'Montrer à chacun les conditions sur son horaire, dès J-14', edition: true },
    { text: 'Donner à chaque accompagnant ses consignes', edition: true },
  ],
  editionNote: 'avec le Pass Édition',
  dontLabel: 'PLUKA ne remplace pas',
  dontList: [
    'Votre inscription et votre chronométrage',
    'Le suivi live et le tracking GPS',
    'Votre PC course et vos décisions de sécurité',
    'Les plans d’entraînement de vos participants',
    'L’accès au plan personnel d’un participant',
  ],
} as const;

/** Pass Édition — §7 bis du brief SEO, grille du 2026-12-16 (paliers non publics). */
export const edition = {
  eyebrow: OFFERS.edition.name,
  title: 'Offrez la préparation complète à vos coureurs.',
  price: OFFERS.edition.from,
  text: 'Sur les formats que vous choisissez, chaque coureur prépare votre course jusqu’au bout, sans voir aucun prix : plan éditable, nutrition, préparation, assistance et conditions dès J-14. Un forfait par édition, sur devis, sans paiement en ligne.',
  without:
    'Sans Pass Édition, vos coureurs ont un plan gratuit et peuvent acheter eux-mêmes la préparation complète.',
  cta: 'Parler de mon événement',
  /** Ce que le texte annonce, repris en liste dans la carte de l'offre. */
  included: [
    'Plan éditable',
    'Nutrition',
    'Préparation',
    'Assistance',
    'Conditions dès J-14',
    'Sur devis, sans paiement en ligne',
  ],
} as const;

export const contact = {
  eyebrow: 'Parlons de votre événement',
  title: 'Montrez-nous votre course.',
  lede: `PLUKA ouvre en bêta en janvier 2027 avec un petit groupe d’organisateurs de trail. Décrivez votre épreuve${NB}: nous revenons vers vous avec une présentation construite sur vos propres documents.`,
  points: [
    'Une place dans la bêta de janvier 2027',
    'Présentation sur vos documents réels',
    'Aucune donnée de participant nécessaire à ce stade',
    'Réponse en général dans la journée',
  ],
  formLabel: 'Parler de mon événement',
  formTitle: 'Trois champs suffisent, le reste si vous voulez.',
  submit: 'Envoyer ma demande',
  privacyNote:
    'Vos informations servent uniquement à préparer cet échange : elles nous sont transmises par e-mail, sans être conservées sur PLUKA. Aucune donnée de vos participants ne nous est nécessaire.',
  sent: {
    label: 'Demande envoyée',
    title: 'Merci, votre demande est partie.',
    text: 'Elle nous arrive par e-mail. Nous vous répondons à l’adresse indiquée, en général dans la journée.',
  },
} as const;

export const faq: readonly FaqEntry[] = [
  {
    q: 'PLUKA est-il déjà ouvert ?',
    a: 'Pas encore au public : la bêta ouvre en janvier 2027, avec un petit groupe d’organisateurs. Décrivez votre épreuve dans le formulaire de cette page : nous préparons votre présentation dès maintenant, sur vos propres documents, sans engagement.',
  },
  {
    q: 'Faut-il une intégration technique pour démarrer ?',
    a: 'Non. Un règlement, un guide coureur, votre trace GPX et vos horaires suffisent pour construire un espace de préparation. Vos inscrits s’importent ensuite par un simple fichier CSV.',
  },
  {
    q: 'Qui reste responsable des informations affichées ?',
    a: 'Vous. Toute information issue de vos documents vous est soumise avant d’être publiée comme officielle, et chaque règle affichée à un coureur cite votre document avec sa page et son article. Ce qui n’est pas confirmé est signalé comme tel.',
  },
  {
    q: 'Que se passe-t-il si nous modifions une information après publication ?',
    a: 'Une nouvelle version est publiée, l’ancienne reste dans l’historique. Les participants concernés sont prévenus par e-mail et voient l’avant et l’après dans leur préparation ; leur plan le signale sans être modifié à leur place. Après le départ, aucune alerte n’est plus envoyée.',
  },
  {
    q: 'PLUKA remplace-t-il notre site ou notre application ?',
    a: 'Non. PLUKA est l’outil de préparation du coureur : il exploite vos informations et renvoie toujours vers vos documents. Si vous le souhaitez, vous pouvez aussi publier un site d’événement depuis votre espace, à partir des mêmes informations.',
  },
  {
    q: 'Nos participants doivent-ils payer ?',
    a: `Les informations officielles et vos alertes de sécurité sont toujours gratuites pour eux, comme leur premier plan. Avec le Pass Édition, vous leur offrez la préparation complète de votre course, à partir de ${OFFERS.edition.fromAmount} par édition selon le nombre d’inscrits. Sans lui, chacun peut l’acheter lui-même.`,
  },
  {
    q: 'Vos participants reçoivent-ils une météo de course ?',
    a: 'À partir de J-14, les participants qui ont la préparation complète voient les conditions prévues point par point, recalées sur leurs propres horaires. Rien n’est affiché avant J-14. Vos décisions — kit froid, parcours de repli, alerte sécurité — restent gratuites pour tous et s’affichent au-dessus de la prévision.',
  },
  {
    q: 'Quelles données de participants sont nécessaires ?',
    a: 'Aucune pour commencer : un espace se construit à partir de vos seuls documents. Les invitations demandent ensuite le strict nécessaire — nom, e-mail, épreuve, dossard — et vous ne voyez jamais la préparation personnelle de vos coureurs.',
  },
];

export const finalCta = {
  title: 'Vos participants arriveront mieux préparés au départ.',
  lede: 'Fournissez vos informations officielles une fois ; PLUKA en fait la préparation de chacun de vos coureurs.',
  primary: 'Demander une présentation',
  secondary: 'Voir PLUKA côté coureur',
} as const;

export const footerTagline =
  'La préparation opérationnelle de votre course, du règlement au plan de chaque participant.';

export const footerColumns: readonly FooterColumn[] = [
  {
    title: 'Organisateurs',
    links: [
      // Chemins complets : ce pied de page sert aussi à l'exemple de brief.
      { label: 'Comment ça marche', href: '/organisateurs#fonctionnement' },
      { label: 'Pourquoi PLUKA', href: '/organisateurs#pourquoi' },
      { label: 'Vos participants', href: '/organisateurs#participants' },
      { label: 'Exemple de brief', href: '/organisateurs/exemple-brief' },
      { label: 'Questions', href: '/organisateurs#questions' },
      { label: 'Demander une présentation', href: '/organisateurs#contact' },
    ],
  },
  {
    title: 'PLUKA',
    links: [
      { label: 'PLUKA côté coureur', href: '/' },
      { label: 'Contact', href: '/contact' },
      { label: 'Confidentialité', href: '/confidentialite' },
      { label: 'CGU', href: '/cgu' },
      ...CGV_FOOTER_LINKS,
      { label: 'Mentions légales', href: '/mentions-legales' },
    ],
  },
];
