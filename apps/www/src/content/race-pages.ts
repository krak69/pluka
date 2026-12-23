/**
 * Pages de course du site public — gabarit provisoire (2026-12-22).
 *
 * 05_ROUTES_FLOWS §12.11 et 01_ARCHITECTURE §4.1 : le gabarit se construit sur
 * une course fictive, signalée comme telle, avec des données statiques, sans
 * aucune lecture de la base. Ces types ont la forme du futur DTO public : le
 * jour où le pont vers les courses publiées sera tranché, seule la source
 * changera. Le modèle de page suit le brief SEO du 2026-12-22, §3.
 *
 * Une information se publie avec son statut : « Officielle » quand
 * l'organisation l'a publiée ou validée dans PLUKA, « Validée PLUKA » quand
 * PLUKA l'a relevée dans un règlement public (SOURCES_EXTRACTION §4). Une
 * information absente dit pourquoi elle l'est (brief §3.3) : jamais de valeur
 * supposée.
 */

/** Qui garantit l'information affichée. */
export type FactStatus = 'official' | 'validated';

/**
 * Un bloc de la page : publié, ou absent pour une raison dite au coureur.
 *
 * - `unverified` : PLUKA n'a pas encore vérifié le règlement ;
 * - `not_published` : vérifié, l'organisation n'a encore rien publié ;
 * - `none` : vérifié, il n'y en a pas (pas de barrière intermédiaire…).
 *
 * `edition` porte l'année de la donnée : une donnée de l'édition précédente
 * reste affichée avec son année, jamais comme celle de cette année (S3).
 */
export type Block<T> =
  | { readonly state: 'unverified' }
  | { readonly state: 'not_published' }
  | { readonly state: 'none' }
  | {
      readonly state: 'published';
      readonly status: FactStatus;
      readonly edition: number;
      readonly content: T;
    };

/** Un point du parcours, dans l'ordre. L'heure d'une barrière est un instant réel. */
export type RacePoint = {
  readonly name: string;
  readonly km: number;
  readonly altitudeM: number;
  /** D+ cumulé depuis le départ. */
  readonly gainM: number;
  /** Instant ISO 8601 avec décalage : la barrière ne repart jamais de minuit. */
  readonly cutoffAt?: string;
  readonly aid?: {
    readonly kind: 'liquid' | 'full';
    /** Contenu annoncé ; absent s'il n'est pas connu. */
    readonly content?: string;
  };
  /** L'assistance personnelle y est autorisée. */
  readonly assistance?: boolean;
};

export type RaceWave = { readonly label: string; readonly startAt: string };

export type RaceNotice = {
  readonly title: string;
  readonly body: string;
  readonly publishedOn: string;
};

export type RaceSource = {
  readonly title: string;
  /** Jour du relevé par PLUKA. */
  readonly checkedOn: string;
  /** Lien vers le site officiel ; absent pour la course fictive. */
  readonly url?: string;
};

export type RacePage = {
  /** Course inventée pour valider le gabarit : jamais indexée, toujours signalée. */
  readonly fictional: boolean;
  readonly event: { readonly slug: string; readonly name: string };
  readonly race: { readonly slug: string; readonly name: string };
  /** Slug de l'édition dans l'app (`/epreuves/[event]/[edition]/[race]`). */
  readonly editionSlug: string;
  readonly year: number;
  /** Jour civil de la course, dans le fuseau de la course. */
  readonly date: string;
  readonly timeZone: string;
  readonly startPlace?: string;
  readonly finishPlace?: string;
  readonly distanceKm?: number;
  readonly gainM?: number;
  /** Temps limite pour finir, en minutes. */
  readonly timeLimitMinutes?: number;
  /** Une seule vague : le temps disponible se calcule ; plusieurs : il se calcule par vague. */
  readonly waves: readonly RaceWave[];
  readonly checkedOn?: string;
  readonly notices: readonly RaceNotice[];
  /** Points de passage : le profil, les barrières et les ravitaillements en découlent. */
  readonly course: Block<{ readonly points: readonly RacePoint[]; readonly summary: string }>;
  readonly cutoffs: Block<null>;
  readonly aidStations: Block<null>;
  readonly equipment: Block<{
    readonly mandatory: readonly string[];
    readonly conditional: readonly { readonly item: string; readonly when: string }[];
    readonly recommended: readonly string[];
  }>;
  readonly assistance: Block<{ readonly rules: readonly string[]; readonly access?: string }>;
  readonly logistics: Block<{
    readonly bibPickup?: string;
    readonly transport?: string;
  }>;
  readonly faq: readonly { readonly q: string; readonly a: string }[];
  readonly sources: readonly RaceSource[];
};

/**
 * Le bouton principal selon la période (brief §3.4) : un réglage, pas une
 * modification de chaque page. Jusqu'à l'ouverture publique (visée le 16 mars
 * 2027), la liste d'attente de pluka.run, avec la course préremplie ; ensuite,
 * l'app, directement sur la bonne course.
 */
export const RACE_PAGE_CTA_MODE: 'waitlist' | 'app' = 'waitlist';

export const WAITLIST_URL = 'https://pluka.run/';

const NB = '\u00a0';

export const racePageCopy = {
  ctaWaitlist: 'Être prévenu à l’ouverture',
  ctaApp: 'Voir mon plan gratuit',
  ctaBand: `Tu vises combien${NB}? Vois tes temps de passage et ta marge à chaque barrière.`,
  fictional: `Course fictive${NB}: cette page sert de modèle. Les lieux, les horaires et les règles sont inventés.`,
  disclaimer: `PLUKA n’est pas affilié à l’organisation de cette course. En cas d’écart, le règlement officiel fait foi.`,
  unverified: `Pas encore vérifié par PLUKA. Consulte le règlement officiel.`,
  notPublished: (year: number) =>
    `L’organisation n’a pas encore publié cette information pour ${String(year)}.`,
  previousEdition: (year: number) =>
    `Le règlement ${String(year)} n’est pas encore sorti pour tous les blocs${NB}: ceux qui portent une autre année reprennent l’édition précédente.`,
  none: {
    cutoffs: 'Pas de barrière intermédiaire annoncée.',
    aidStations: 'Pas de ravitaillement annoncé sur le parcours.',
    equipment: 'Pas de matériel obligatoire annoncé.',
    assistance: 'Pas d’assistance autorisée sur le parcours.',
  },
  report: 'Signaler une erreur',
  organizer: `Vous organisez cette course${NB}? Écrivez-nous.`,
} as const;

/** Course inventée pour le gabarit : aucun lieu, aucune organisation réels. */
const CIMES_FICTIVES_46K: RacePage = {
  fictional: true,
  event: { slug: 'cimes-fictives', name: 'Trail des Cimes Fictives' },
  race: { slug: 'grand-tour-46k', name: 'Grand Tour 46 km' },
  editionSlug: '2027',
  year: 2027,
  date: '2027-06-12',
  timeZone: 'Europe/Paris',
  startPlace: 'Valfroide',
  finishPlace: 'Valfroide',
  distanceKm: 46.2,
  gainM: 2850,
  timeLimitMinutes: 12 * 60,
  waves: [{ label: 'Départ unique', startAt: '2027-06-12T05:30:00+02:00' }],
  checkedOn: '2026-12-20',
  notices: [
    {
      title: 'Parcours de repli en cas de neige au Col du Vent',
      body: 'Si le Col du Vent est enneigé, le parcours passe par le Chalet de l’Ourse sans monter au col : 41,5 km et 2 300 m D+. L’organisation confirme le parcours la veille au soir.',
      publishedOn: '2026-12-18',
    },
  ],
  course: {
    state: 'published',
    status: 'official',
    edition: 2027,
    content: {
      summary:
        'Une boucle au départ de Valfroide, avec deux longues montées : 870 m jusqu’au Col de la Lauze dès le km 8, puis la Crête de l’Aiguillette au km 21, point haut à 2 310 m. Le Hameau des Prés, au km 27, coupe la course en deux ; la dernière montée, vers le Col du Vent, arrive après le km 30.',
      points: [
        { name: 'Départ — Valfroide', km: 0, altitudeM: 1050, gainM: 0 },
        { name: 'Col de la Lauze', km: 7.8, altitudeM: 1920, gainM: 900 },
        {
          name: 'Refuge du Lac',
          km: 13.5,
          altitudeM: 1610,
          gainM: 1080,
          cutoffAt: '2027-06-12T09:00:00+02:00',
          aid: { kind: 'liquid', content: 'eau, boisson énergétique' },
        },
        { name: 'Crête de l’Aiguillette', km: 21, altitudeM: 2310, gainM: 1900 },
        {
          name: 'Hameau des Prés',
          km: 27.4,
          altitudeM: 1380,
          gainM: 2050,
          cutoffAt: '2027-06-12T12:30:00+02:00',
          aid: { kind: 'full', content: 'eau, boisson, soupe, pâtes, fromage, fruits' },
          assistance: true,
        },
        { name: 'Col du Vent', km: 35, altitudeM: 2050, gainM: 2650 },
        {
          name: 'Chalet de l’Ourse',
          km: 40.6,
          altitudeM: 1500,
          gainM: 2750,
          cutoffAt: '2027-06-12T15:30:00+02:00',
          aid: { kind: 'liquid' },
        },
        {
          name: 'Arrivée — Valfroide',
          km: 46.2,
          altitudeM: 1050,
          gainM: 2850,
          cutoffAt: '2027-06-12T17:30:00+02:00',
          aid: { kind: 'full' },
        },
      ],
    },
  },
  cutoffs: { state: 'published', status: 'validated', edition: 2027, content: null },
  aidStations: { state: 'published', status: 'validated', edition: 2027, content: null },
  equipment: {
    state: 'published',
    status: 'validated',
    edition: 2027,
    content: {
      mandatory: [
        'Réserve d’eau d’au moins 1 litre',
        'Couverture de survie',
        'Sifflet',
        'Veste imperméable avec capuche',
        'Téléphone portable chargé',
        'Gobelet personnel',
      ],
      conditional: [
        {
          item: 'Gants, bonnet et collant long',
          when: 'si l’organisation annonce le kit froid la veille',
        },
      ],
      recommended: ['Bâtons', 'Crème solaire'],
    },
  },
  assistance: {
    state: 'published',
    status: 'validated',
    edition: 2027,
    content: {
      rules: [
        'Assistance autorisée uniquement au Hameau des Prés, dans la zone balisée.',
        'Une seule personne par coureur.',
        'Aucune assistance hors de cette zone, sous peine de disqualification.',
      ],
      access:
        'Par la route du col, 25 minutes en voiture depuis Valfroide. Parking au bas du hameau, puis 5 minutes à pied.',
    },
  },
  logistics: {
    state: 'published',
    status: 'validated',
    edition: 2027,
    content: {
      bibPickup:
        'Vendredi 11 juin, de 16 h à 20 h, salle des fêtes de Valfroide. Pièce d’identité demandée.',
    },
  },
  faq: [
    {
      q: 'Combien de barrières horaires sur le Grand Tour 46 km ?',
      a: 'Quatre : au Refuge du Lac (9 h), au Hameau des Prés (12 h 30), au Chalet de l’Ourse (15 h 30) et à l’arrivée (17 h 30), pour un départ à 5 h 30.',
    },
    {
      q: 'Où se trouvent les ravitaillements ?',
      a: 'Au Refuge du Lac (km 13,5, liquide), au Hameau des Prés (km 27,4, complet), au Chalet de l’Ourse (km 40,6, liquide) et à l’arrivée.',
    },
    {
      q: 'Où l’assistance est-elle autorisée ?',
      a: 'Uniquement au Hameau des Prés, dans la zone balisée, avec une seule personne par coureur.',
    },
    {
      q: 'Que se passe-t-il s’il neige au Col du Vent ?',
      a: 'L’organisation peut activer un parcours de repli de 41,5 km et 2 300 m D+, confirmé la veille au soir.',
    },
  ],
  sources: [
    {
      title: 'Règlement 2027 du Trail des Cimes Fictives (document inventé)',
      checkedOn: '2026-12-20',
    },
  ],
};

/** Toutes les pages de course du site, par `event/race`. */
/**
 * Deuxième format de la course fictive, volontairement incomplet : il montre
 * les absences du brief §3.3 (non vérifié, non publié, pas de barrière) et
 * donne à l'événement plusieurs formats.
 */
const CIMES_FICTIVES_18K: RacePage = {
  fictional: true,
  event: CIMES_FICTIVES_46K.event,
  race: { slug: 'petit-tour-18k', name: 'Petit Tour 18 km' },
  editionSlug: '2027',
  year: 2027,
  date: '2027-06-12',
  timeZone: 'Europe/Paris',
  startPlace: 'Valfroide',
  finishPlace: 'Valfroide',
  distanceKm: 18.4,
  gainM: 980,
  timeLimitMinutes: 5 * 60,
  waves: [{ label: 'Départ unique', startAt: '2027-06-12T09:00:00+02:00' }],
  checkedOn: '2026-12-20',
  notices: [],
  course: {
    state: 'published',
    status: 'official',
    edition: 2027,
    content: {
      summary:
        'Une boucle courte au départ de Valfroide : une seule montée, 870 m jusqu’au Col de la Lauze, puis une longue descente par le Refuge du Lac.',
      points: [
        { name: 'Départ — Valfroide', km: 0, altitudeM: 1050, gainM: 0 },
        { name: 'Col de la Lauze', km: 7.8, altitudeM: 1920, gainM: 900 },
        {
          name: 'Refuge du Lac',
          km: 12.1,
          altitudeM: 1610,
          gainM: 960,
          aid: { kind: 'liquid', content: 'eau, boisson énergétique' },
        },
        {
          name: 'Arrivée — Valfroide',
          km: 18.4,
          altitudeM: 1050,
          gainM: 980,
          aid: { kind: 'full' },
        },
      ],
    },
  },
  cutoffs: { state: 'none' },
  aidStations: { state: 'published', status: 'validated', edition: 2027, content: null },
  equipment: { state: 'unverified' },
  assistance: { state: 'not_published' },
  logistics: { state: 'unverified' },
  faq: [],
  sources: [
    {
      title: 'Règlement 2027 du Trail des Cimes Fictives (document inventé)',
      checkedOn: '2026-12-20',
    },
  ],
};

export const RACE_PAGES: readonly RacePage[] = [CIMES_FICTIVES_46K, CIMES_FICTIVES_18K];

export function findRacePage(eventSlug: string, raceSlug: string): RacePage | undefined {
  return RACE_PAGES.find((page) => page.event.slug === eventSlug && page.race.slug === raceSlug);
}

/** Les formats d'un événement, du plus long au plus court. */
export function racePagesOfEvent(eventSlug: string): readonly RacePage[] {
  return [...RACE_PAGES.filter((page) => page.event.slug === eventSlug)].sort(
    (a, b) => (b.distanceKm ?? 0) - (a.distanceKm ?? 0),
  );
}
