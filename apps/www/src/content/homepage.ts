/**
 * Contenu de la homepage coureur.
 *
 * Réécrit le 2026-12-13 à partir du produit réellement livré : chaque phrase
 * décrit une fonction qui existe dans `apps/app` (Plan, PaceNotes, Race Pack,
 * Nutrition, Préparation, Assistance, Conditions, sources et changements
 * officiels, Demander à PLUKA, sorties, bibliothèque, Ma saison, après-course).
 * Rien n'est promis que l'app ne fasse pas.
 *
 * La course de démonstration est fictive (« Grand Trail des Crêtes ») : une
 * course réelle laisserait croire à un partenariat (06_DESIGN_SYSTEM §117).
 *
 * Les espaces insécables (`NB`) précèdent `?`, `:`, `!` et entourent les
 * guillemets français : la typographie française évite qu'une ponctuation
 * tombe seule en début de ligne.
 */

import type { FaqEntry } from '@/components/faq-list';
import type { FooterColumn } from '@/components/site-footer';
import type { NavLink } from '@/components/site-header';
import { CGV_FOOTER_LINKS } from '@/content/legal';
import { publishedGuides } from '@/content/guides';
import { OFFERS } from '@/content/offers';

const NB = ' ';

export const claim = 'La préparation opérationnelle de ta course de trail';

/**
 * Peu d'entrées (06 §77) : le fonctionnement, le produit, les tarifs, les
 * questions. Tarifs mène à sa page depuis le lot 4 du brief SEO ; les autres
 * restent des sections de la homepage. Plan de course, Nutrition et Guides
 * sont dans le pied de page.
 */
export const navLinks: readonly NavLink[] = [
  // Dans l'ordre des sections de la page.
  { label: 'Comment ça marche', href: '#comment' },
  { label: 'Le produit', href: '#produit' },
  { label: 'Tarifs', href: '/tarifs' },
  // Décision de Clément du 2026-12-23 (06 §77) : les guides, dès qu'un guide est relu.
  ...(publishedGuides().length === 0 ? [] : [{ label: 'Guides', href: '/guides' }]),
  { label: 'Questions', href: '#questions' },
];

export const demoNote = `Exemple${NB}: course fictive, données simulées`;

export const hero = {
  eyebrow: 'Trail et ultra-trail',
  titleTop: 'Prépare ta course.',
  titleBottom: 'PLUKA organise le reste.',
  lede: `Une fois inscrit, PLUKA transforme les informations officielles de ta course en un plan concret${NB}: temps de passage, marges aux barrières, nutrition, matériel, assistance et conditions sur le parcours.`,
  primary: 'Devenir bêta-testeur',
  secondary: 'Voir comment ça marche',
  note: `Bêta en janvier 2027${NB}: inscris-toi pour faire partie des premiers testeurs, gratuitement.`,
} as const;

/** Panneau du hero : le Plan d'une course fictive. */
export const heroPlan = {
  label: 'Mon plan',
  race: 'Grand Trail des Crêtes',
  // 06:00 → 18:37 : le plan affiche sa durée réelle, l'objectif à côté.
  meta: '72 km · D+ 4 600 m · objectif 12 h 30',
  target: '12 h 37',
  facts: [
    { label: 'Départ', value: '06:00', tone: 'plain' },
    { label: 'Arrivée', value: '18:37', tone: 'lichen' },
    { label: 'Marge mini', value: '37 min', tone: 'dawn' },
  ],
  rows: [
    { mark: 'dot', label: 'Les Granges', meta: 'ravito · assistance', eta: '11:42', alert: false },
    { mark: 'lock', label: 'Col de Bise', meta: 'passage verrouillé', eta: '14:35', alert: false },
    {
      mark: 'cutoff',
      label: 'Refuge du Lac',
      meta: 'barrière 16:31 · marge 37 min',
      eta: '15:54',
      alert: true,
    },
  ],
} as const;

export const problem = {
  title: 'Préparer un ultra ne devrait pas demander douze onglets ouverts.',
  scatter: [
    { icon: 'FilePdf', label: 'Le règlement dans un PDF de 24 pages' },
    { icon: 'MapTrifold', label: 'Le GPX sur un autre site' },
    { icon: 'Note', label: 'Les horaires dans une note du téléphone' },
    { icon: 'Table', label: 'La nutrition dans un tableur' },
    { icon: 'ChatCircle', label: 'Les consignes de l’assistance sur WhatsApp' },
  ],
  answer: 'PLUKA réunit tout au même endroit, à partir des documents officiels de ta course.',
} as const;

export const steps = {
  eyebrow: 'Comment ça marche',
  title: 'Trois étapes, et ta course est organisée.',
  items: [
    {
      num: '01',
      title: 'Trouve ta course',
      text: 'Parcours, ravitaillements, barrières horaires, matériel obligatoire et logistique sont déjà réunis, à partir des documents officiels de l’épreuve.',
    },
    {
      num: '02',
      title: 'Fixe ton objectif',
      text: 'Indique le temps que tu vises. PLUKA construit un premier plan adapté au relief du parcours, que tu ajustes tout de suite.',
    },
    {
      num: '03',
      title: 'Prépare le reste',
      text: 'Nutrition, matériel, sacs, assistance et conditions s’organisent autour de ton plan, et se recalent quand il change.',
    },
  ],
  cta: 'Rejoindre la bêta',
} as const;

export const plan = {
  eyebrow: 'Le cœur de PLUKA',
  title: 'Un vrai plan de course. Pas une règle de trois.',
  lede: 'PLUKA répartit ton objectif sur le relief, les sections, les ravitaillements, tes arrêts et les barrières horaires. Tu ajustes une section ou tu verrouilles un horaire : tout le reste se recalcule.',
  points: [
    'Temps de passage par point, arrêts compris',
    'Marge restante à chaque barrière horaire',
    'Horaires verrouillés quand tu connais déjà ton rythme',
    'PaceNotes : ton allure kilomètre par kilomètre, relief compris',
    'Race Pack à imprimer : plan, matériel, sacs et assistance sur papier',
  ],
  cta: 'Devenir bêta-testeur',
  more: 'Voir le plan de course en détail',
  timelineTitle: '12 h 37',
  timelineMeta: 'objectif 12 h 30 · stratégie régulière',
  timeline: [
    {
      name: 'Saint-Aubin · départ',
      meta: 'km 0 · vague 2',
      eta: '06:00',
      icon: 'Flag',
      tone: 'plain',
    },
    {
      name: 'Les Granges',
      meta: 'km 31,2 · ravitaillement · assistance',
      eta: '11:42',
      icon: 'UsersThree',
      tone: 'glacier',
    },
    {
      name: 'Col de Bise',
      meta: 'km 46,0 · passage verrouillé',
      eta: '14:35',
      icon: 'LockSimple',
      tone: 'plain',
    },
    {
      name: 'Refuge du Lac',
      meta: 'barrière 16:31 · marge 37 min',
      eta: '15:54',
      icon: 'ClockCountdown',
      tone: 'warning',
    },
    {
      name: 'La Combe · arrivée',
      meta: 'km 72 · D+ 4 600 m',
      eta: '18:37',
      icon: 'FlagCheckered',
      tone: 'plain',
    },
  ],
  chips: ['Arrêts cumulés 26 min', 'Marge mini 37 min', 'Passage verrouillé au col'],
} as const;

/** Les trois modules qui découlent du plan. */
export const around = {
  eyebrow: 'Autour du plan',
  title: 'Ton plan organise le reste.',
  lede: 'Nutrition, matériel et assistance ne sont pas trois outils séparés : ce sont des conséquences de ton plan. Change un horaire, et tout se recale.',
  cards: [
    {
      label: 'Nutrition',
      icon: 'Flask',
      title: 'Quoi prendre, quand, et quoi récupérer au prochain ravito.',
      text: 'Tu fixes tes cibles horaires ; PLUKA les répartit section par section avec tes produits, et te dit ce qu’il faut préparer avant le départ.',
      insetLabel: 'Les Granges → Col de Bise',
      insetValue: '75 g/h · 550 ml/h · 500 mg/h',
      insetNote: '2 gels, 1 barre salée, 1 flasque à remplir',
      more: { label: 'La nutrition en détail', href: '/nutrition' },
    },
    {
      label: 'Préparation',
      icon: 'Backpack',
      title: 'Matériel obligatoire, sacs et choses à ne pas oublier.',
      text: 'Le matériel obligatoire vient du règlement, avec sa source. Tes sacs se remplissent depuis ton plan, et tes modèles se réutilisent d’une course à l’autre.',
      insetLabel: 'Sac d’assistance · Les Granges',
      insetValue: 'Chaussettes sèches · 3 gels · veste',
      insetNote: 'À déposer avant 05:30',
      more: { label: 'Le matériel et les sacs en détail', href: '/preparation' },
    },
    {
      label: 'Assistance',
      icon: 'UsersThree',
      title: 'Où ton accompagnant doit être, à quelle heure et avec quoi.',
      text: `Un lien privé suffit${NB}: pas de compte à créer. Il voit ta fenêtre de passage, l’accès, ce qu’il doit te donner, et ton contact d’urgence.`,
      insetLabel: 'Alice · Les Granges',
      insetValue: 'passage prévu 11:42 ± 22 min',
      insetNote: 'Parking du stade, 5 min à pied',
      more: { label: 'L’assistance en détail', href: '/assistance' },
    },
  ],
} as const;

export const conditions = {
  eyebrow: 'Conditions de course',
  title: 'Même la météo suit ton plan.',
  lede: 'À partir de J-14, PLUKA croise les prévisions avec ton parcours, l’altitude et tes horaires de passage : les conditions que tu devrais rencontrer, là où tu seras, au moment où tu devrais y passer.',
  note: `Tu changes d’objectif ou d’heure de départ${NB}? Les conditions se recalent. Aucune prévision avant J-14${NB}: à cette échéance, personne ne peut rien promettre sur un col précis.`,
  official:
    'Les décisions de l’organisation — kit froid, parcours de repli — restent visibles par tous, gratuitement, au-dessus de la prévision.',
  point: 'Col de Bise',
  pointMeta: 'km 46,0 · 2 429 m',
  pointEta: 'passage prévu par ton plan · 14:35',
  rows: [
    { alert: true, label: 'Froid et vent', value: '4° · ressenti 1°' },
    { alert: false, label: 'Rafales', value: '38 km/h' },
  ],
  prep: '2 éléments à vérifier dans ta préparation',
} as const;

export const trust = {
  eyebrow: 'Informations officielles',
  title: `Une information importante${NB}? Elle a toujours sa source.`,
  lede: 'Chaque règle affichée dans PLUKA dit d’où elle vient : le règlement de l’édition en cours, page et article compris — pas un post oublié ni un commentaire de l’an dernier.',
  statuses: [
    {
      label: 'Officielle',
      icon: 'SealCheck',
      tone: 'official',
      text: 'Fournie ou validée par l’organisation, avec sa référence exacte dans le règlement ou le guide coureur.',
    },
    {
      label: 'Validée PLUKA',
      icon: 'ShieldCheck',
      tone: 'validated',
      text: 'Contrôlée par PLUKA à partir des sources disponibles, en attendant la confirmation de l’organisation.',
    },
    {
      label: 'Communauté',
      icon: 'ChatsCircle',
      tone: 'community',
      text: 'Retour d’un participant : utile sur le terrain, jamais présenté comme une règle.',
    },
  ],
  change: {
    eyebrow: 'Changement officiel',
    title: 'L’organisation corrige une information ? Tu le sais.',
    text: `Distance, barrière, matériel${NB}: PLUKA te prévient par e-mail, te montre l’avant et l’après dans ta course, et le signale en tête de ton plan — sans jamais le modifier à ta place.`,
    item: 'Barrière du Refuge du Lac',
    before: '16:31',
    after: '16:15',
    source: 'Règlement 2027 · article 8.1',
  },
  ask: {
    eyebrow: 'Demander à PLUKA',
    title: 'Pose ta question. PLUKA cherche dans ta course.',
    text: 'Pas une IA qui sait tout : une façon simple d’interroger les informations officielles de ton épreuve, avec la source de chaque réponse.',
    question: `«${NB}Est-ce qu’Alice peut m’assister aux Granges${NB}?${NB}»`,
    answer:
      'Oui. L’assistance est autorisée dans la zone prévue, à la sortie du ravitaillement des Granges.',
    answerSource: 'Officielle · Règlement 2027, page 14 · article 9.1',
  },
} as const;

export const season = {
  eyebrow: OFFERS.season.name,
  title: 'Toute ta saison, pas seulement la semaine avant ton ultra.',
  lede: 'Entre deux courses, PLUKA reste utile : tes sorties longues se préparent comme des courses, tes stratégies se testent avant le jour J, et ce qui fonctionne pour toi reste d’une saison à l’autre.',
  cards: [
    {
      icon: 'Mountains',
      title: 'Tes sorties longues aussi',
      text: 'Importe une trace GPX : profil, durée estimée, jalons nutrition, matériel et conditions, comme pour une course.',
    },
    {
      icon: 'Flask',
      title: 'Teste ta stratégie',
      text: 'Rejoue la nutrition de ta prochaine course sur une sortie longue, note ce qui a marché, puis ajuste-la.',
    },
    {
      icon: 'Books',
      title: 'Garde ce qui fonctionne',
      text: 'Stratégies, produits, modèles de matériel et de sacs : ta préparation ne repart jamais de zéro.',
    },
    {
      icon: 'ChartLine',
      title: 'Après la course',
      text: 'Un bilan privé de ta course, ta saison d’un coup d’œil, et un retour à partager avec les coureurs de l’édition suivante.',
    },
  ],
} as const;

export const pricing = {
  eyebrow: 'Tarifs',
  title: 'Gratuit pour commencer. Complet quand tu en as besoin.',
  more: 'Comparer les offres en détail',
  beta: `La bêta ouvre en janvier 2027${NB}: toutes les fonctionnalités y sont gratuites pour les testeurs. Les prix ci-dessous s’appliqueront après cette période.`,
  plans: [
    {
      name: OFFERS.free.name,
      price: OFFERS.free.price,
      unit: '',
      alt: null,
      aside: null,
      sub: 'Voir si ça passe et commencer à préparer',
      cta: 'Rejoindre la bêta',
      featured: false,
      tag: null,
      lines: [
        'Informations officielles et sources',
        'Alertes et décisions de l’organisation',
        'Matériel obligatoire',
        'Plan initial et marges aux barrières',
      ],
    },
    {
      name: OFFERS.racePass.name,
      price: OFFERS.racePass.price,
      unit: OFFERS.racePass.unit,
      alt: null,
      aside: null,
      sub: 'Prépare cette course jusqu’au bout',
      cta: 'Rejoindre la bêta',
      featured: false,
      tag: null,
      lines: [
        'Plan complet, éditable, et PaceNotes',
        'Nutrition, préparation et sacs',
        'Assistance avec lien privé',
        'Conditions point par point dès J-14',
        'Race Pack et après-course',
        '2 sorties de préparation liées',
      ],
    },
    {
      name: OFFERS.season.name,
      price: OFFERS.season.annual.price,
      unit: OFFERS.season.annual.unit,
      alt: `ou ${OFFERS.season.monthly.price} ${OFFERS.season.monthly.unit}`,
      aside: 'L’année pour le prix de 5 mois',
      sub: 'Prépare toutes tes courses et tes sorties toute l’année',
      cta: 'Rejoindre la bêta',
      featured: true,
      tag: 'Recommandé',
      lines: [
        'Toutes tes courses, tout Race Pass inclus',
        'Sorties personnelles illimitées',
        'Conditions sur tes courses et sorties',
        'Stratégies et bibliothèque réutilisables',
        'Mémoire de saison',
      ],
    },
  ],
  footnote: `Si l’organisation de ta course a pris le ${OFFERS.edition.name}, la préparation complète de cette course t’est offerte${NB}: aucun prix ne s’affiche pour elle. Les informations officielles et les alertes de sécurité ne sont jamais payantes.`,
} as const;

export const organisers = {
  eyebrow: 'Organisateurs',
  title: `Et si vos participants arrivaient mieux préparés au départ${NB}?`,
  lede: 'Vous fournissez vos informations officielles une fois. PLUKA les vérifie, les transforme en préparation pour chaque participant, et vous remonte ce qui mérite votre attention.',
  points: [
    'Vos documents vérifiés et publiés avec leur source',
    'Un brief avant-course généré pour votre équipe',
    'Les questions de vos coureurs, agrégées',
    'Aucun plan individuel visible : la préparation reste au coureur',
  ],
  primary: 'PLUKA pour les organisateurs',
} as const;

/** Bloc des guides (`#ressources`, 05 §3), affiché dès qu'un guide est relu. */
export const guides = {
  eyebrow: 'Guides',
  title: 'Les méthodes, expliquées.',
  lede: 'Chaque guide répond à une question précise, avec un exemple chiffré complet.',
  more: 'Tous les guides',
} as const;

/** Repris par la page À propos, en attendant le texte de Clément. */
export const earlyAccess = {
  title: 'PLUKA se construit avec ceux qui courent.',
  lede: 'Nous ouvrons progressivement PLUKA à de premiers trailers et organisateurs, pour construire un outil réellement utile sur le terrain. Vos retours orientent directement le produit.',
} as const;

export const faq: readonly FaqEntry[] = [
  {
    q: 'Qu’est-ce qu’un plan de course en trail ?',
    a: 'C’est la projection de ta course : les temps de passage estimés à chaque ravitaillement et point clé, la durée de tes arrêts, la marge qu’il te reste avant chaque barrière horaire et l’heure d’arrivée qui en découle. Il sert à décider avant le départ, puis à savoir en course si tu es dans ton rythme.',
  },
  {
    q: 'Comment PLUKA calcule-t-il mes temps de passage ?',
    a: 'À partir du parcours plutôt que d’une vitesse moyenne : distance et dénivelé de chaque section, durée de tes arrêts, puis répartition de ton objectif sur ces sections. Le calcul est déterministe et se refait dès que tu modifies une section, un arrêt ou que tu verrouilles un horaire. PLUKA ne prédit pas ta performance : c’est toi qui choisis l’objectif.',
  },
  {
    q: 'PLUKA est-il un plan d’entraînement ?',
    a: 'Non. PLUKA n’écrit pas tes séances et ne remplace pas un coach. Il intervient une fois ta course choisie, pour préparer cette course précise : plan, nutrition, matériel, sacs, logistique et assistance.',
  },
  {
    q: 'Peut-on préparer sa nutrition avec PLUKA ?',
    a: 'Oui. Tu fixes tes cibles horaires — glucides, hydratation, sodium, caféine — et PLUKA les répartit le long de ton plan avec tes produits et les ravitaillements. PLUKA ne change jamais tes cibles à ta place : s’il fait chaud ou froid, il te le propose, tu décides.',
  },
  {
    q: 'Que se passe-t-il si l’organisation modifie une information ?',
    a: 'Tu es prévenu par e-mail, et ta course affiche ce qui a changé, avant et après, avec la source. Ton plan le signale en tête, mais rien n’y est modifié sans toi. Après le départ, PLUKA n’envoie plus d’alerte.',
  },
  {
    q: 'Comment partager mon plan avec mon assistance ?',
    a: 'Tu choisis tes points d’assistance et tu envoies un lien privé à ton accompagnant. Il y trouve le lieu, ta fenêtre de passage, ce qu’il doit apporter, l’accès et ton contact d’urgence — sans créer de compte, et sans voir le reste de ta préparation.',
  },
  {
    q: 'Et si je n’ai pas de réseau le jour de la course ?',
    a: 'Le Race Pack rassemble ton plan point par point, ton matériel, tes sacs et tes rendez-vous d’assistance sur un document à imprimer ou à enregistrer en PDF avant le départ.',
  },
  {
    q: 'D’où viennent les informations sur les courses ?',
    a: 'Des documents officiels de l’épreuve : règlement, guide coureur, site de l’organisation, trace GPX. Chaque information indique son statut — officielle, validée PLUKA ou communauté — et renvoie vers sa source, page et article compris.',
  },
  {
    q: 'Quand PLUKA ouvre-t-il ?',
    a: 'La bêta ouvre en janvier 2027, d’abord pour un premier groupe de traileurs. Inscris-toi avec le bouton « Devenir bêta-testeur » : tu reçois ton invitation dès l’ouverture, et toutes les fonctionnalités sont gratuites pendant la bêta.',
  },
  {
    q: 'Ma course n’est pas dans PLUKA : que faire ?',
    a: 'Les courses sont ajoutées par PLUKA ou par leur organisation, à partir des documents officiels. Si la tienne manque, dis-le nous depuis la page Contact : c’est ce qui nous aide à choisir les prochaines.',
  },
];

/**
 * Bêta — décision du 2026-12-13 : l'app n'ouvre qu'en janvier 2027. Les
 * bêta-testeurs s'inscrivent sur le formulaire Tally de PLUKA ; chaque bouton
 * y mène avec ses paramètres UTM, `utm_content` disant lequel a été cliqué.
 */
const BETA_FORM_URL = 'https://tally.so/r/OQXroa';

export function betaSignupUrl(placement: string): string {
  const params = new URLSearchParams({
    utm_source: 'pluka.run',
    utm_medium: 'website',
    utm_campaign: 'beta_janvier_2027',
    utm_content: placement,
  });
  return `${BETA_FORM_URL}?${params.toString()}`;
}

export const beta = {
  eyebrow: 'Bêta · janvier 2027',
  title: 'Ta prochaine course mérite mieux qu’un tableur.',
  lede: `PLUKA ouvre en janvier 2027 à un premier groupe de traileurs. Inscris-toi en deux minutes${NB}: on t’écrit dès l’ouverture.`,
  points: [
    'Toutes les fonctionnalités, gratuites pendant la bêta',
    'Ton invitation dès l’ouverture',
    'Tes retours orientent le produit',
  ],
  primary: 'Devenir bêta-testeur',
  secondary: 'Je suis organisateur',
} as const;

export const footerTagline =
  'La préparation opérationnelle de ta course de trail et d’ultra-trail.';

export const footerColumns: readonly FooterColumn[] = [
  {
    title: 'Produit',
    links: [
      { label: 'Plan de course', href: '/plan-de-course' },
      { label: 'Nutrition', href: '/nutrition' },
      { label: 'Matériel et sacs', href: '/preparation' },
      { label: 'Assistance', href: '/assistance' },
      { label: 'Conditions', href: '/#conditions' },
      { label: 'Tarifs', href: '/tarifs' },
      // Guides : dès qu'un guide est relu (brief §7.3, aucun lien vers une page vide).
      // Courses : quand une page de course sera indexable.
      ...(publishedGuides().length === 0 ? [] : [{ label: 'Guides', href: '/guides' }]),
      { label: 'Questions fréquentes', href: '/#questions' },
    ],
  },
  {
    title: 'Organisateurs',
    links: [
      { label: 'PLUKA pour les organisateurs', href: '/organisateurs' },
      { label: 'Parler de mon événement', href: '/organisateurs#contact' },
    ],
  },
  {
    title: 'PLUKA',
    links: [
      { label: 'À propos', href: '/a-propos' },
      { label: 'Contact', href: '/contact' },
      { label: 'Confidentialité', href: '/confidentialite' },
      { label: 'CGU', href: '/cgu' },
      ...CGV_FOOTER_LINKS,
      { label: 'Mentions légales', href: '/mentions-legales' },
    ],
  },
];

export const footerDisclaimer = `PLUKA n’est pas un plan d’entraînement${NB}: PLUKA prépare la course que tu vas courir.`;
