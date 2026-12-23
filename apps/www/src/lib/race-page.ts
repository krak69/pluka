import type { Block, RacePage, RacePoint } from '@/content/race-pages';
import { RACE_PAGE_CTA_MODE, WAITLIST_URL } from '@/content/race-pages';

/**
 * Calculs et règles de la page de course — brief SEO du 2026-12-22, §3.
 *
 * Fonctions pures : l'heure courante n'entre jamais ici (AGENTS §35). Aucun
 * calcul ne passe par le Plan Engine : le temps disponible à une barrière est
 * l'heure de la barrière moins l'heure de départ, rien de plus.
 */

/**
 * Temps disponible depuis le départ, en minutes. Les deux instants portent leur
 * décalage : une barrière après minuit, ou un départ dans un autre fuseau, se
 * calcule juste (AGENTS §34). Nul si un instant est illisible ou si la
 * barrière précède le départ — jamais une valeur supposée.
 */
export function availableMinutes(startAt: string, cutoffAt: string): number | null {
  const start = Date.parse(startAt);
  const cutoff = Date.parse(cutoffAt);
  if (Number.isNaN(start) || Number.isNaN(cutoff) || cutoff < start) return null;
  return Math.round((cutoff - start) / 60_000);
}

/**
 * Le temps disponible ne s'affiche que s'il est unique : avec plusieurs vagues,
 * il se calcule par vague ou ne s'affiche pas (brief §3.2). Le gabarit ne
 * montre qu'une colonne : il se tait au-delà d'une vague.
 */
export function availableForPage(page: RacePage, point: RacePoint): number | null {
  const [wave, ...others] = page.waves;
  if (wave === undefined || others.length > 0 || point.cutoffAt === undefined) return null;
  return availableMinutes(wave.startAt, point.cutoffAt);
}

/** « 6 h 30 », « 12 h », « 45 min ». */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${String(rest)}\u00a0min`;
  return rest === 0
    ? `${String(hours)}\u00a0h`
    : `${String(hours)}\u00a0h\u00a0${String(rest).padStart(2, '0')}`;
}

/** Heure locale de la course : « 9 h », « 12 h 30 ». */
export function formatClock(instant: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    hour: 'numeric',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).formatToParts(new Date(instant));
  const hour = parts.find((part) => part.type === 'hour')?.value ?? '';
  const minute = parts.find((part) => part.type === 'minute')?.value ?? '00';
  return minute === '00' ? `${hour}\u00a0h` : `${hour}\u00a0h\u00a0${minute}`;
}

/** « 12 juin 2027 » pour un jour civil, sans fuseau à appliquer. */
export function formatDay(day: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

/** « 46,2 km » ; « 2 850 m ». */
export function formatKm(km: number): string {
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }).format(km)}\u00a0km`;
}

export function formatMeters(meters: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(meters)}\u00a0m`;
}

/** Les points d'une page dont le parcours est publié ; vide sinon. */
export function pointsOf(page: RacePage): readonly RacePoint[] {
  return page.course.state === 'published' ? page.course.content.points : [];
}

/** Ravitaillements, avec la distance depuis le précédent (ou le départ). */
export function aidStationsOf(
  page: RacePage,
): readonly { readonly point: RacePoint; readonly fromPreviousKm: number }[] {
  let previousKm = 0;
  return pointsOf(page)
    .filter((point) => point.aid !== undefined)
    .map((point) => {
      const fromPreviousKm = Math.round((point.km - previousKm) * 10) / 10;
      previousKm = point.km;
      return { point, fromPreviousKm };
    });
}

export function cutoffPointsOf(page: RacePage): readonly RacePoint[] {
  return pointsOf(page).filter((point) => point.cutoffAt !== undefined);
}

function published<T>(block: Block<T>): boolean {
  return block.state === 'published';
}

/**
 * Règle d'indexation du brief §3.6 : une page n'entre dans un moteur et dans
 * le sitemap que si elle est complète. La course fictive ne l'est jamais. La
 * visibilité `public` de la course (condition 1) se vérifiera à la lecture de
 * la base : ce fichier statique n'en porte pas d'autre.
 */
export function isIndexable(page: RacePage): boolean {
  if (page.fictional) return false;

  const identity =
    page.distanceKm !== undefined && page.gainM !== undefined && page.startPlace !== undefined;
  const cutoffs =
    page.cutoffs.state === 'none' || (published(page.cutoffs) && cutoffPointsOf(page).length > 0);

  return (
    identity &&
    published(page.course) &&
    pointsOf(page).length > 0 &&
    cutoffs &&
    (published(page.aidStations) || published(page.equipment)) &&
    page.sources.length > 0
  );
}

/** Le bloc vient-il d'une autre édition que celle de la page (S3) ? */
export function fromAnotherEdition<T>(page: RacePage, block: Block<T>): boolean {
  return block.state === 'published' && block.edition !== page.year;
}

export function usesPreviousEdition(page: RacePage): boolean {
  const blocks: readonly Block<unknown>[] = [
    page.course,
    page.cutoffs,
    page.aidStations,
    page.equipment,
    page.assistance,
    page.logistics,
  ];
  return blocks.some((block) => fromAnotherEdition(page, block));
}

/** Chemin canonique, sans paramètre. */
export function racePath(page: RacePage): string {
  return `/courses/${page.event.slug}/${page.race.slug}`;
}

/**
 * Destination du bouton principal (brief §3.4). La liste d'attente de
 * pluka.run reçoit le nom lisible de la course dans `course` et en préremplit
 * le champ « Ta prochaine course » ; le slug reste dans l'événement Umami.
 * Aucune UTM sur un lien interne (brief §5).
 */
export function ctaHref(page: RacePage, appUrl: string): string {
  if (RACE_PAGE_CTA_MODE === 'app') {
    return `${appUrl.replace(/\/$/, '')}/epreuves/${page.event.slug}/${page.editionSlug}/${page.race.slug}`;
  }

  const url = new URL(WAITLIST_URL);
  url.searchParams.set('course', `${page.race.name} — ${page.event.name}`);
  url.hash = 'inscription';
  return url.toString();
}

/** Description de la page : rien de ce que la page n'affiche (brief §3.1). */
export function metaDescription(page: RacePage): string {
  const figures = [
    page.distanceKm === undefined ? null : formatKm(page.distanceKm),
    page.gainM === undefined ? null : `${formatMeters(page.gainM)} D+`,
  ].filter((value) => value !== null);

  const topics = [
    published(page.cutoffs) ? 'barrières horaires' : null,
    published(page.aidStations) ? 'ravitaillements' : null,
    published(page.equipment) ? 'matériel obligatoire' : null,
    published(page.assistance) ? 'assistance' : null,
  ].filter((value) => value !== null);

  const head = `${page.race.name} ${String(page.year)}`;
  const intro = figures.length === 0 ? `${head}.` : `${head} : ${figures.join(', ')}.`;
  if (topics.length === 0) return intro;

  const list =
    topics.length === 1
      ? (topics[0] as string)
      : `${topics.slice(0, -1).join(', ')} et ${topics[topics.length - 1] as string}`;
  return `${intro} ${list.charAt(0).toUpperCase()}${list.slice(1)}, avec la source de chaque info.`;
}

/** Chemin de la page d'un événement. */
export function eventPath(eventSlug: string): string {
  return `/courses/${eventSlug}`;
}

/** Un événement s'indexe si au moins un de ses formats s'indexe (brief §3.6). */
export function isEventIndexable(pages: readonly RacePage[]): boolean {
  return pages.some(isIndexable);
}

/** « 46,2 km · 2 850 m D+ » : ce qui est connu, rien d'autre. */
export function figuresOf(page: RacePage): string {
  return [
    page.distanceKm === undefined ? null : formatKm(page.distanceKm),
    page.gainM === undefined ? null : `${formatMeters(page.gainM)} D+`,
  ]
    .filter((value) => value !== null)
    .join(' · ');
}

/**
 * Tracé du profil dans une boîte donnée, depuis les points publiés : une ligne
 * droite entre deux points, sans altitude supposée entre eux. Sert à l'image
 * de partage, qui ne peut pas lire le CSS du profil de la page.
 */
export function profileGeometry(
  points: readonly RacePoint[],
  box: { readonly width: number; readonly height: number },
): {
  readonly line: string;
  readonly area: string;
  readonly cutoffs: readonly { readonly x: number; readonly y: number }[];
} | null {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined || last.km <= first.km) return null;

  const altitudes = points.map((point) => point.altitudeM);
  const low = Math.min(...altitudes);
  const span = Math.max(Math.max(...altitudes) - low, 1);
  const x = (km: number) => ((km - first.km) / (last.km - first.km)) * box.width;
  const y = (altitude: number) => box.height - ((altitude - low) / span) * box.height;

  const line = points
    .map(
      (point, index) =>
        `${index === 0 ? 'M' : 'L'}${x(point.km).toFixed(1)} ${y(point.altitudeM).toFixed(1)}`,
    )
    .join(' ');

  return {
    line,
    area: `${line} L${box.width} ${box.height} L0 ${box.height} Z`,
    cutoffs: points
      .filter((point) => point.cutoffAt !== undefined)
      .map((point) => ({ x: x(point.km), y: y(point.altitudeM) })),
  };
}
