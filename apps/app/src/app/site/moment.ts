import type { IconName } from '@/components/icon';

/**
 * Le haut de l'accueil suit le moment — maquette « Site de course » du
 * 2026-12-14, décisions du même jour.
 *
 * Le gabarit ne bouge pas : seuls l'état des inscriptions, le bouton principal
 * et la prochaine échéance suivent le calendrier. Aucun seuil n'est inventé :
 * les moments se déduisent des dates que l'organisation a données, et une
 * date absente n'en suppose aucune autre.
 *
 *   avant      les inscriptions ouvrent plus tard : pas de bouton principal ;
 *   ouvertes   un lien d'inscription, pas de clôture passée : « S'inscrire » ;
 *   closes     clôture passée, ou plus de lien : « Préparer ma course » ;
 *   après      l'édition est passée : « Voir les résultats », s'il y en a.
 *
 * `now` est passé explicitement (AGENTS §35).
 */

export interface SiteCalendar {
  readonly year: number;
  /** Dates civiles de l'édition. */
  readonly startDate: string;
  readonly endDate: string | null;
  readonly registrationUrl: string | null;
  /** Instants donnés par l'organisation ; `null` quand elle ne les a pas donnés. */
  readonly registrationOpensAt: string | null;
  readonly registrationClosesAt: string | null;
  readonly bibPickupStartsAt: string | null;
  /** Le premier départ de l'édition, depuis les épreuves publiques. */
  readonly firstStartAt: string | null;
  /** Le fuseau des épreuves : celui dans lequel les heures se lisent. */
  readonly timezone: string;
}

export interface SiteLinks {
  readonly resultsUrl: string | null;
  /** Où préparer sa course : une fiche dans l'app, ou la liste des épreuves. */
  readonly prepareHref: string | null;
  readonly hasGuide: boolean;
}

export type SitePhase = 'avant' | 'ouvertes' | 'closes' | 'apres';

export interface SiteAction {
  readonly label: string;
  readonly href: string;
  readonly external: boolean;
  /** Ce que fait le lien, pour un lecteur d'écran. */
  readonly description: string | null;
}

export interface SiteMoment {
  readonly phase: SitePhase;
  readonly cta: SiteAction | null;
  readonly secondary: SiteAction | null;
  readonly state: {
    readonly icon: IconName;
    readonly title: string;
    readonly text: string | null;
  } | null;
}

const LEAVE =
  'L’inscription se fait sur la plateforme choisie par l’organisation : tu quittes ce site le temps de t’inscrire.';

function longDate(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone,
  }).format(new Date(instant));
}

function time(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(new Date(instant));
}

/** « lundi 11 janvier 2027 à 12:00 ». */
export function dateTimeLabel(instant: string, timeZone: string): string {
  return `${longDate(instant, timeZone)} à ${time(instant, timeZone)}`;
}

/** « lun. 11 janv. 2027 · 12:00 », pour la frise. */
export function shortDateTimeLabel(instant: string, timeZone: string): string {
  const day = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  }).format(new Date(instant));
  return `${day} · ${time(instant, timeZone)}`;
}

function civilDay(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone }).format(new Date(instant));
}

export function siteMoment(calendar: SiteCalendar, links: SiteLinks, now: string): SiteMoment {
  const zone = calendar.timezone;
  const today = civilDay(now, zone);
  const lastDay = calendar.endDate ?? calendar.startDate;
  const at = new Date(now).getTime();

  const prepare: SiteAction | null =
    links.prepareHref === null
      ? null
      : {
          label: 'Préparer ma course',
          href: links.prepareHref,
          external: false,
          description: null,
        };

  if (today > lastDay) {
    return {
      phase: 'apres',
      cta:
        links.resultsUrl === null
          ? null
          : {
              label: 'Voir les résultats',
              href: links.resultsUrl,
              external: true,
              description: 'site des résultats, nouvel onglet',
            },
      secondary: null,
      state: {
        icon: 'FlagCheckered',
        title: `L’édition ${String(calendar.year)} est terminée.`,
        text: links.resultsUrl === null ? null : 'Les résultats sont publiés par le chronométreur.',
      },
    };
  }

  const opens = calendar.registrationOpensAt;
  const closes = calendar.registrationClosesAt;
  const url = calendar.registrationUrl;

  if (opens !== null && at < new Date(opens).getTime()) {
    return {
      phase: 'avant',
      cta: null,
      secondary: {
        label: 'Voir les épreuves',
        href: '/#epreuves',
        external: false,
        description: null,
      },
      state: {
        icon: 'ClockCountdown',
        title: `Les inscriptions ouvrent le ${dateTimeLabel(opens, zone)}.`,
        text: null,
      },
    };
  }

  const closed = (closes !== null && at > new Date(closes).getTime()) || url === null;
  if (closed) {
    return {
      phase: 'closes',
      cta: prepare,
      secondary: links.hasGuide
        ? {
            label: 'Voir les infos pratiques',
            href: '/infos-pratiques',
            external: false,
            description: null,
          }
        : null,
      state:
        url === null && closes === null
          ? null
          : {
              icon: 'LockSimple',
              title: 'Inscriptions closes.',
              text:
                calendar.bibPickupStartsAt === null
                  ? null
                  : `Retrait des dossards dès le ${dateTimeLabel(calendar.bibPickupStartsAt, zone)}.`,
            },
    };
  }

  return {
    phase: 'ouvertes',
    cta: {
      label: 'S’inscrire',
      href: url,
      external: true,
      description: 'plateforme d’inscription, nouvel onglet',
    },
    secondary: prepare === null ? null : { ...prepare, label: 'Déjà inscrit ? Préparer ma course' },
    state: {
      icon: 'Ticket',
      title:
        closes === null
          ? 'Inscriptions ouvertes.'
          : `Inscriptions ouvertes jusqu’au ${dateTimeLabel(closes, zone)}.`,
      text: LEAVE,
    },
  };
}

export interface SiteStep {
  readonly key: string;
  readonly name: string;
  readonly date: string | null;
  readonly status: 'past' | 'next' | 'todo';
  readonly tag: string;
}

/**
 * La frise des échéances. Une échéance sans date s'écrit « À venir » ; sans
 * aucune date d'inscription ni de retrait, la frise se réduit au départ. Une
 * fois l'édition passée, elle n'a plus rien à annoncer.
 */
export function siteSteps(calendar: SiteCalendar, now: string): readonly SiteStep[] {
  const zone = calendar.timezone;
  const at = new Date(now).getTime();
  const known =
    calendar.registrationOpensAt !== null ||
    calendar.registrationClosesAt !== null ||
    calendar.bibPickupStartsAt !== null;

  const steps = [
    ...(known
      ? [
          { key: 'opens', name: 'Ouverture des inscriptions', at: calendar.registrationOpensAt },
          { key: 'closes', name: 'Clôture des inscriptions', at: calendar.registrationClosesAt },
          { key: 'bibs', name: 'Retrait des dossards', at: calendar.bibPickupStartsAt },
        ]
      : []),
    { key: 'start', name: 'Premier départ', at: calendar.firstStartAt },
  ];

  const past = (instant: string | null) => instant !== null && new Date(instant).getTime() < at;
  if (steps.every((step) => past(step.at))) return [];

  // La prochaine : la première datée qui n'est pas passée. Une étape sans date
  // n'est ni passée ni prochaine : elle reste à venir.
  const nextIndex = steps.findIndex((step) => step.at !== null && !past(step.at));

  return steps.map((step, index) => {
    const status = past(step.at) ? 'past' : index === nextIndex ? 'next' : 'todo';
    const days =
      step.at === null
        ? null
        : Math.round(
            (Date.parse(`${civilDay(step.at, zone)}T00:00:00Z`) -
              Date.parse(`${civilDay(now, zone)}T00:00:00Z`)) /
              86_400_000,
          );
    const countdown =
      days === null
        ? ''
        : days === 0
          ? ' · aujourd’hui'
          : days === 1
            ? ' · demain'
            : ` · J-${String(days)}`;

    return {
      key: step.key,
      name: step.name,
      date: step.at === null ? null : shortDateTimeLabel(step.at, zone),
      status,
      tag:
        status === 'past'
          ? 'Passé'
          : status === 'next'
            ? `Prochaine échéance${countdown}`
            : 'Ensuite',
    };
  });
}
