/**
 * Pages produit coureur — brief SEO du 2026-12-22, lot 4 : `/plan-de-course`,
 * `/nutrition`, `/tarifs`.
 *
 * Chaque phrase décrit ce que l'app fait déjà, dans les termes des specs :
 * Plan (00 §6.1–6.2, AGENTS §15), Nutrition (NUTRITION_ENGINE §1, §4, §16,
 * §49, §52), offres (00 §6, CGV). Rien n'est promis que l'app ne fasse pas.
 * Aucun prix n'est écrit ici : les montants viennent de `offers.ts`.
 *
 * Les exemples reprennent la course fictive de la homepage (« Grand Trail des
 * Crêtes »), avec les mêmes horaires.
 */

import { OFFERS } from '@/content/offers';

const NB = '\u00a0';

/* ─── /plan-de-course ─────────────────────────────────────────────────────── */

export const planPage = {
  title: 'Plan de course trail et temps de passage – PLUKA',
  description:
    'Tes temps de passage à chaque point, tes arrêts et ta marge aux barrières horaires, calculés sur le relief de ta course à partir de l’objectif que tu choisis.',
  crumb: 'Plan de course',
  eyebrow: 'Plan de course',
  h1: 'Plan de course trail : tes temps de passage et tes marges aux barrières',
  lede: `Tu choisis ton objectif. PLUKA le répartit sur le parcours de ta course${NB}: relief, sections, ravitaillements, arrêts et barrières horaires. Tu sais à quelle heure tu passes à chaque point, et ce qu’il te reste de marge.`,
  contains: {
    eyebrow: 'Ton plan',
    title: 'Ce que contient ton plan',
    points: [
      {
        icon: 'Flag',
        text: 'L’heure de passage prévue à chaque point du parcours, arrêts compris',
      },
      { icon: 'Path', text: 'La durée de chaque section et de chaque arrêt' },
      {
        icon: 'ClockCountdown',
        text: 'La marge restante à chaque barrière horaire, sur la base exacte du règlement',
      },
      { icon: 'FlagCheckered', text: 'L’heure d’arrivée qui découle de tout cela' },
    ],
  },
  example: {
    eyebrow: 'Exemple',
    title: 'Un plan, point par point',
    note: `Exemple${NB}: course fictive, données simulées.`,
    caption: 'Plan du Grand Trail des Crêtes (72 km, D+ 4 600 m), objectif 12 h 30',
    summary: 'Départ 06:00, arrivée prévue 18:37 : 12 h 37 avec les arrêts.',
    rows: [
      { point: 'Saint-Aubin · départ', km: '0', eta: '06:00', cutoff: null, margin: null },
      {
        point: 'Les Granges · ravitaillement',
        km: '31,2',
        eta: '11:42',
        cutoff: null,
        margin: null,
      },
      {
        point: 'Col de Bise · passage verrouillé',
        km: '46,0',
        eta: '14:35',
        cutoff: null,
        margin: null,
      },
      {
        point: 'Refuge du Lac · barrière',
        km: '58,3',
        eta: '15:54',
        cutoff: '16:31',
        margin: '37 min',
      },
      { point: 'La Combe · arrivée', km: '72,0', eta: '18:37', cutoff: null, margin: null },
    ],
  },
  method: {
    eyebrow: 'Le calcul',
    title: 'Comment PLUKA calcule tes temps de passage',
    steps: [
      {
        title: 'Le parcours d’abord',
        text: 'PLUKA part du parcours plutôt que d’une vitesse moyenne : la distance et le dénivelé de chaque section, la durée de tes arrêts, puis la répartition de ton objectif sur ces sections. Une montée raide prend plus de temps qu’un faux plat de même longueur.',
      },
      {
        title: 'Les mêmes choix, le même plan',
        text: 'Le calcul est déterministe : les mêmes choix donnent le même plan. Il se refait dès que tu modifies une section ou un arrêt, ou que tu verrouilles un horaire que tu connais déjà.',
      },
      {
        title: 'Ton objectif, pas une prédiction',
        text: 'PLUKA ne prédit pas ta performance : c’est toi qui choisis l’objectif. Et la météo ne modifie jamais ton allure toute seule.',
      },
    ],
  },
  cutoffs: {
    eyebrow: 'Barrières horaires',
    title: 'Ta marge aux barrières horaires',
    example: {
      place: 'Refuge du Lac · km 58,3',
      facts: [
        { label: 'Passage prévu', value: '15:54' },
        { label: 'Barrière', value: '16:31' },
        { label: 'Marge', value: '37 min' },
      ],
    },
    text: `Un règlement fixe une heure limite d’arrivée ou de départ à certains points. PLUKA la lit telle qu’elle est écrite, la compare à ton heure de passage prévue et t’affiche la marge${NB}: tu vois avant le départ où ton plan est juste. Si l’organisation change une barrière, tu es prévenu et ton plan le signale en tête.`,
  },
  access: {
    eyebrow: 'Accès',
    title: 'Gratuit, puis complet si tu en as besoin',
    free: {
      label: OFFERS.free.name,
      points: [
        'Plan initial et temps de passage',
        'Barrières et marges',
        'Objectif et durée des arrêts modifiables',
        'Partage de tes temps de passage',
      ],
    },
    paid: {
      label: `${OFFERS.racePass.name} ou ${OFFERS.season.name}`,
      points: [
        'Plan éditable section par section, horaires verrouillés',
        'PaceNotes : ton allure kilomètre par kilomètre, relief compris',
        'Race Pack à imprimer : plan, matériel, sacs et assistance',
        'Nutrition, préparation, assistance et conditions calées sur ton plan',
      ],
    },
  },
  faqQuestions: [
    'Qu’est-ce qu’un plan de course en trail ?',
    'Comment PLUKA calcule-t-il mes temps de passage ?',
    'Que se passe-t-il si l’organisation modifie une information ?',
    'Et si je n’ai pas de réseau le jour de la course ?',
  ],
  cta: {
    text: 'Prépare ta prochaine course avec PLUKA.',
    label: 'Devenir bêta-testeur',
  },
} as const;

/* ─── /nutrition ──────────────────────────────────────────────────────────── */

export const nutritionPage = {
  title: 'Plan nutrition trail et ultra, ravito par ravito – PLUKA',
  description:
    'Tu fixes tes cibles en glucides, eau, sodium et caféine ; PLUKA les répartit sur ton plan de course, section par section, avec tes produits et les ravitaillements.',
  crumb: 'Nutrition',
  eyebrow: 'Nutrition',
  h1: 'Plan nutrition trail : ta stratégie, ravito par ravito',
  lede: `Tu fixes tes cibles. PLUKA les répartit sur ton plan de course, avec tes produits et les ravitaillements de l’organisation${NB}: quoi prendre, quand, et quoi récupérer au prochain ravito.`,
  targets: {
    eyebrow: 'Tes cibles',
    title: 'Tes cibles, pas celles de PLUKA',
    text: `Tu indiques ce que tu vises par heure — glucides, eau, sodium — et, si tu veux, une quantité totale de caféine. PLUKA ne choisit pas ces cibles à ta place et ne les change jamais sans toi.`,
    tiles: [
      { unit: 'g/h', label: 'Glucides' },
      { unit: 'ml/h', label: 'Eau' },
      { unit: 'mg/h', label: 'Sodium' },
      { unit: 'mg', label: 'Caféine, au total, facultative' },
    ],
  },
  sections: {
    eyebrow: 'Sur ton parcours',
    title: 'Section par section, avec tes produits',
    points: [
      'Tes besoins sont calculés sur le temps que tu passes réellement dans chaque section, d’après ton plan',
      'PLUKA place tes prises avec les produits que tu as choisis : ceux du catalogue PLUKA ou les tiens',
      'Une boisson compte à la fois pour l’eau, les glucides et le sodium, sans double comptage',
      'Les ravitaillements officiels sont pris en compte ; une portion de ravito reste affichée comme estimée',
      'Si une section manque de quelque chose, PLUKA te le montre et propose une autre répartition, sans toucher à tes cibles',
    ],
  },
  example: {
    label: 'Ravito par ravito',
    note: `Exemple${NB}: course fictive, cibles choisies par le coureur de l’exemple. Ce ne sont pas des recommandations.`,
    section: 'Les Granges → Col de Bise',
    targets: `75${NB}g/h · 550${NB}ml/h · 500${NB}mg/h`,
    plan: '2 gels, 1 barre salée, 1 flasque à remplir',
  },
  conditions: {
    eyebrow: 'Conditions',
    title: 'Chaud, froid, nuit',
    cards: [
      {
        title: 'Chaud',
        text: 'Ton profil chaud, proposé à partir de J-14 si la prévision l’annonce.',
      },
      {
        title: 'Froid',
        text: 'Ton profil froid, proposé de la même façon, sur la seule période concernée.',
      },
      {
        title: 'Nuit',
        text: 'Ta caféine répartie dans le temps, sans changer sa quantité totale.',
      },
    ],
    confirm: 'Rien ne change sans ta confirmation.',
    text: `Tu peux définir à l’avance ce qui change pour toi quand il fait chaud ou froid. À partir de J-14, si la prévision annonce du chaud ou du froid sur une partie de ton parcours, PLUKA te propose d’appliquer ton profil sur cette période${NB}: tu confirmes, ou pas. La nuit répartit ta caféine dans le temps, sans en changer la quantité totale.`,
  },
  prepare: {
    eyebrow: 'Avant le départ',
    title: 'Ce qu’il faut préparer',
    points: [
      'La liste de tes produits, avec ce qui part au départ, dans tes sacs et chez ton assistance',
      'Une réserve en plus si tu le souhaites (aucune, +10 %, +20 % ou un pourcentage libre) : préparée, pas comptée comme consommée',
      'La liste à envoyer à ton accompagnant, rendez-vous par rendez-vous : des quantités, jamais tes objectifs',
    ],
  },
  recalc: {
    eyebrow: 'Recalcul',
    title: 'Ton plan change, ta nutrition suit',
    text: 'Tu modifies un horaire ou un arrêt : les besoins de chaque section se recalculent. Les prises que tu as placées toi-même ne bougent pas sans toi.',
  },
  health:
    'PLUKA n’est pas un conseil médical ni une prescription nutritionnelle. Pour un cas particulier — santé, allergie, troubles digestifs — parles-en à un professionnel de santé.',
  access: `La nutrition fait partie de la préparation complète : ${OFFERS.racePass.name}, ${OFFERS.season.name}, ou offerte par l’organisation de ta course avec le ${OFFERS.edition.name}.`,
  faq: [
    {
      q: 'PLUKA me dit-il combien de glucides prendre ?',
      a: 'Non. Tu fixes tes cibles toi-même, seul ou avec un professionnel. PLUKA les met en œuvre sur ton parcours : quels produits, à quel moment, et ce qu’il faut préparer.',
    },
    {
      q: 'Puis-je utiliser mes propres produits ?',
      a: 'Oui. Tu choisis tes produits dans le catalogue de PLUKA ou tu crées les tiens avec leurs valeurs. PLUKA ne pioche jamais dans un produit que tu n’as pas choisi.',
    },
    {
      q: 'PLUKA adapte-t-il ma nutrition à la météo ?',
      a: 'Il te le propose, à partir de J-14, si tu as défini ce qui change pour toi quand il fait chaud ou froid. Rien ne change sans ta confirmation.',
    },
    {
      q: 'Et si mon plan change la veille ?',
      a: 'Les besoins de chaque section se recalculent avec ton nouveau plan. Ce que tu as placé toi-même reste en place, et PLUKA te dit si la liste de ton accompagnant doit lui être renvoyée.',
    },
  ],
  cta: {
    text: 'Prépare ta nutrition de course avec PLUKA.',
    label: 'Devenir bêta-testeur',
  },
} as const;

/* ─── /tarifs ─────────────────────────────────────────────────────────────── */

export const pricingPage = {
  title: 'Tarifs : Gratuit, Race Pass, Pass Saison – PLUKA',
  description: `PLUKA est gratuit pour commencer. ${OFFERS.racePass.name} : ${OFFERS.racePass.price} ${OFFERS.racePass.unit}. ${OFFERS.season.name} : ${OFFERS.season.annual.price} ${OFFERS.season.annual.unit} ou ${OFFERS.season.monthly.price} ${OFFERS.season.monthly.unit}.`,
  crumb: 'Tarifs',
  eyebrow: 'Tarifs',
  h1: 'Tarifs PLUKA',
  lede: 'Gratuit pour commencer. Complet quand tu en as besoin, pour une course ou pour toute ta saison.',
  alwaysFree: {
    title: 'Ce qui n’est jamais payant',
    text: 'PLUKA ne fait pas payer l’information de ta course. Il fait payer sa transformation en préparation complète.',
    points: [
      'Les informations officielles de la course et leurs sources',
      'Les alertes et les décisions de l’organisation',
      'Le matériel obligatoire',
      'Ton plan initial, tes temps de passage et tes marges aux barrières',
    ],
  },
  edition: {
    title: `${OFFERS.edition.name} : quand l’organisation offre la préparation`,
    text: `Si l’organisation de ta course a pris le ${OFFERS.edition.name}, la préparation complète de cette course t’est offerte : aucun prix ne s’affiche pour elle. Cela vaut pour cette course seulement, avec ses 2 sorties de préparation liées.`,
    link: { label: 'Vous organisez une course ?', href: '/organisateurs' },
  },
  terms: {
    title: 'Bon à savoir',
    points: [
      `Le ${OFFERS.racePass.name} vaut pour une participation. Il reste ouvert après la course, mais ne vaut pas pour l’édition suivante.`,
      `Le ${OFFERS.racePass.name} comprend 2 sorties de préparation liées à cette course. Le ${OFFERS.season.name} n’a pas de limite.`,
      `Les deux rythmes du ${OFFERS.season.name} donnent exactement les mêmes droits.`,
      `Un ${OFFERS.racePass.name} déjà payé est déduit d’un ${OFFERS.season.name} annuel acheté ensuite, une seule fois. Pas sur le mensuel, ni sur un renouvellement.`,
      `L’annuel se renouvelle tous les 12 mois, le mensuel chaque mois. Tu résilies à tout moment, en ligne, depuis ton profil.`,
      `À la fin d’un ${OFFERS.season.name}, rien n’est supprimé : tu relis toute ta préparation.`,
      'Les prix sont indiqués toutes taxes comprises.',
    ],
    cgv: { label: 'Conditions générales de vente', href: '/cgv' },
  },
  faq: [
    {
      q: 'Race Pass ou Pass Saison ?',
      a: `Le ${OFFERS.racePass.name} prépare une course jusqu’au bout. Le ${OFFERS.season.name} prépare toutes tes courses de l’année, avec tes sorties personnelles sans limite, tes stratégies et ta bibliothèque réutilisables.`,
    },
    {
      q: 'Puis-je commencer gratuitement et payer plus tard ?',
      a: 'Oui. Ton plan initial, tes temps de passage et tes marges restent gratuits. Tu ouvres la préparation complète quand tu en as besoin, sans rien perdre de ce que tu as déjà fait.',
    },
    {
      q: 'Que paient les bêta-testeurs ?',
      a: 'Rien : pendant la bêta, toutes les fonctionnalités sont gratuites pour les testeurs. Les prix s’appliqueront après cette période.',
    },
  ],
  cta: {
    text: 'La bêta ouvre en janvier 2027, gratuite pour les testeurs.',
    label: 'Devenir bêta-testeur',
  },
} as const;

/* ─── /preparation ────────────────────────────────────────────────────────── */

/**
 * Préparation : 00 §14 (matériel officiel, personnel, suggestions, sacs,
 * tâches), drop bags et suggestions décidés le 2026-11-16 et 2026-11-17.
 * Accès : grille §2 — matériel obligatoire en lecture pour tous ; matériel
 * personnel, sacs et tâches dans la préparation complète.
 */
export const preparationPage = {
  title: 'Matériel obligatoire et sacs de trail : ta préparation – PLUKA',
  description:
    'Le matériel obligatoire de ta course avec sa source, ton matériel personnel, tes sacs — départ, drop bags, assistance, arrivée — et ce qu’il reste à faire avant le départ.',
  crumb: 'Préparation',
  eyebrow: 'Préparation',
  h1: 'Matériel obligatoire, sacs et tâches : prépare ta course',
  lede: `Le matériel obligatoire vient du règlement, avec sa source. Tes sacs se remplissent depuis ton plan, et ce qu’il reste à faire avant le départ tient dans une liste.`,
  example: {
    label: 'Sac d’assistance',
    place: 'Les Granges',
    contents: 'Chaussettes sèches · 3 gels · veste',
    deadline: 'À déposer avant 05:30',
    note: `Exemple${NB}: course fictive.`,
  },
  mandatory: {
    eyebrow: 'Matériel obligatoire',
    title: 'Le règlement, avec sa source',
    text: 'Le matériel obligatoire vient du règlement de l’édition, page et article compris. Il reste distinct de tout ce que PLUKA suggère, et tu le coches dans ta checklist au fur et à mesure.',
    free: 'Gratuit pour tous, comme toutes les informations officielles de ta course.',
    source: 'Règlement 2027 · page 11 · art. 7.2',
    items: [
      'Réserve d’eau d’au moins 1 litre',
      'Couverture de survie',
      'Veste imperméable avec capuche',
    ],
    conditional: 'Gants, bonnet et collant long, si l’organisation annonce le kit froid',
  },
  personal: {
    eyebrow: 'Ton matériel',
    title: 'Ce que tu emportes en plus',
    points: [
      'Ton matériel personnel, tes accessoires et tout ce que tu veux ajouter à ta liste',
      'Des suggestions selon la nuit, le froid, la chaleur ou les conditions prévues : une suggestion ne devient jamais du matériel obligatoire',
      'Pas de doublon : une frontale déjà prévue couvre le besoin, PLUKA n’en suggère pas une deuxième',
    ],
  },
  bags: {
    eyebrow: 'Sacs',
    title: 'Un sac pour chaque moment',
    text: 'Ta nutrition et ton assistance alimentent leur contenu, et tes modèles de sacs se réutilisent d’une course à l’autre.',
    cards: [
      { title: 'Départ', text: 'Ce qui part avec toi sur la ligne.' },
      {
        title: 'Drop bags',
        text: 'Seulement aux points où l’organisation les accepte, jamais au départ ni à l’arrivée.',
      },
      {
        title: 'Assistance',
        text: 'Aux points où l’assistance est autorisée, pour ce que ton accompagnant te donne.',
      },
      { title: 'Arrivée', text: 'Ce qui t’attend une fois la ligne passée.' },
    ],
  },
  tasks: {
    eyebrow: 'Avant le départ',
    title: 'Ce qu’il reste à faire',
    text: 'PLUKA te suggère des tâches tirées de ta course, seulement quand l’information existe. Tu les ajoutes à « Mes tâches », avec une date si tu veux, à côté des tiennes.',
    suggestions: [
      'Construire ton plan',
      'Charger la trace sur ta montre',
      'Rassembler le matériel obligatoire',
      'Préparer et déposer : drop bag des Granges',
    ],
  },
  access: `Le matériel obligatoire est gratuit pour tous. Matériel personnel, sacs et tâches font partie de la préparation complète : ${OFFERS.racePass.name}, ${OFFERS.season.name}, ou offerte par l’organisation de ta course avec le ${OFFERS.edition.name}.`,
  faq: [
    {
      q: 'Le matériel obligatoire est-il payant ?',
      a: 'Non. Le matériel obligatoire, comme toutes les informations officielles de ta course, reste gratuit pour tous, avec sa source.',
    },
    {
      q: 'PLUKA peut-il ajouter du matériel obligatoire ?',
      a: 'Non. Seule l’organisation fixe le matériel obligatoire, dans son règlement. Ce que PLUKA suggère reste une suggestion, affichée à part.',
    },
    {
      q: 'Où puis-je déposer un drop bag ?',
      a: 'Seulement aux points où l’organisation les accepte, jamais au départ ni à l’arrivée. Tu les vois sur la liste des points de passage de ta course.',
    },
    {
      q: 'Et si l’organisation change le matériel obligatoire ?',
      a: 'PLUKA te prévient par e-mail et te montre l’avant et l’après dans ta course, avec la source de la nouvelle version.',
    },
  ],
  cta: {
    text: 'Prépare ton matériel et tes sacs avec PLUKA.',
    label: 'Devenir bêta-testeur',
  },
} as const;

/* ─── /assistance ─────────────────────────────────────────────────────────── */

/**
 * Assistance : 00 §15 (points autorisés, rendez-vous, lien privé 0100,
 * contact d'urgence 0101). Brief SEO §2 : « Page accompagnant ».
 * Accès : grille §2 et 00 §15.3 — le choix avec assistance / autonome et le
 * contact d'urgence sont gratuits ; personnes, rendez-vous et lien privé
 * demandent la préparation complète.
 */
export const assistancePage = {
  title: 'Assistance ultra-trail : où, quand, quoi apporter – PLUKA',
  description:
    'Ton accompagnant reçoit un lien privé, sans compte : le prochain rendez-vous, ton passage estimé et sa fenêtre, le lieu et ce qu’il doit te donner, aux points où l’assistance est autorisée.',
  crumb: 'Assistance',
  eyebrow: 'Assistance',
  h1: 'Assistance en trail : où, quand et quoi apporter',
  lede: `Ton accompagnant sait où être, à quelle heure et avec quoi. Un lien privé suffit${NB}: pas de compte à créer.`,
  example: {
    label: 'Lien d’Alice',
    place: 'Les Granges · km 31,2',
    eta: `11:42 ± 22${NB}min`,
    bring: 'Chaussettes sèches · 3 gels · veste',
    instructions: 'Parking du stade, 5 min à pied',
    note: `Exemple${NB}: course fictive.`,
  },
  points: {
    eyebrow: 'Points autorisés',
    title: 'Là où l’organisation l’autorise',
    text: 'L’organisation indique les points où l’assistance est autorisée, ravitaillements compris, jamais au départ ni à l’arrivée. Tu ne poses un rendez-vous qu’à l’un de ces points : pas de mauvaise surprise le jour J.',
  },
  meetings: {
    eyebrow: 'Rendez-vous',
    title: 'Chaque rendez-vous, préparé',
    points: [
      'Le passage estimé et sa fenêtre, lus dans ton plan',
      '« À me donner » : ce que ton accompagnant doit t’apporter',
      'Tes consignes, en texte libre : accès, parking, ce qui compte pour toi',
      'Plusieurs accompagnants si tu veux, chacun avec ses rendez-vous',
    ],
  },
  link: {
    eyebrow: 'Lien privé',
    title: 'Un lien, sans compte',
    text: 'Chaque accompagnant reçoit son lien. La page s’ouvre sur le prochain rendez-vous, puis les suivants, avec la date de mise à jour de ton plan.',
    points: [
      'Un lien par personne ; s’il est perdu, un nouveau lien remplace l’ancien',
      'Valable jusqu’à 3 jours après la course, et révocable à tout moment',
      'Ni ton objectif, ni ton plan complet, ni ta nutrition, ni le numéro de quiconque',
      'Pas de suivi en direct : la fenêtre vient de ton plan, pas de ta position',
    ],
  },
  emergency: {
    eyebrow: 'Contact d’urgence',
    title: 'Un contact d’urgence, même en autonomie',
    text: 'Un contact par course, gratuit, distinct de ton assistance. La personne doit être d’accord, et tu choisis si l’organisation de la course peut le consulter en cas d’urgence liée à la course.',
    points: [
      'Prénom, téléphone et lien avec toi',
      'Son accord, obligatoire',
      'Le partage avec l’organisation, facultatif ; chaque consultation est journalisée',
    ],
  },
  access: `Choisir « avec assistance » ou « autonome » et renseigner un contact d’urgence sont gratuits. Accompagnants, rendez-vous et lien privé font partie de la préparation complète : ${OFFERS.racePass.name}, ${OFFERS.season.name}, ou offerte par l’organisation de ta course avec le ${OFFERS.edition.name}.`,
  faq: [
    {
      q: 'Mon accompagnant doit-il créer un compte ?',
      a: 'Non. Il reçoit un lien privé qui s’ouvre sur son téléphone, sans compte ni application.',
    },
    {
      q: 'Voit-il où je suis pendant la course ?',
      a: 'Non. PLUKA ne suit pas ta position. Ton accompagnant voit ton passage estimé et sa fenêtre, calculés depuis ton plan.',
    },
    {
      q: 'Que voit-il de ma préparation ?',
      a: 'Ses rendez-vous, ce qu’il doit t’apporter et tes consignes. Ni ton objectif, ni ton plan complet, ni ta nutrition.',
    },
    {
      q: 'Je cours sans assistance : à quoi sert cette partie ?',
      a: 'Tu choisis « autonome », gratuitement, et tu peux quand même renseigner un contact d’urgence pour ta course.',
    },
  ],
  cta: {
    text: 'Prépare les rendez-vous de ton assistance avec PLUKA.',
    label: 'Devenir bêta-testeur',
  },
} as const;
