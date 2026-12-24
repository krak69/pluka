/**
 * Calcul de l'exemple du guide « Préparer ses sacs pour un ultra-trail »
 * (brief SEO du 2026-12-22, §6, guide 5) : combien de portions mettre dans
 * chaque sac, d'après l'heure de passage prévue à chaque point.
 *
 * Ce n'est pas le moteur Nutrition de PLUKA : c'est le calcul simple que le
 * guide enseigne, fait ici pour que les chiffres publiés soient justes et
 * testés. La cible de glucides est un exemple, pas une recommandation.
 */

export type BagStop = {
  /** Le sac qui attend le coureur à ce point (ou qu'il porte au départ). */
  readonly bag: string;
  /** Le point où le coureur le retrouve. */
  readonly place: string;
  /** Heure d'arrivée prévue au point (HH:MM). */
  readonly arrival: string;
  /** Arrêt prévu au point, en minutes. */
  readonly stopMinutes: number;
};

export const BAGS_EXAMPLE = {
  /** Course fictive : 80 km, 4 500 m D+, objectif 17 h arrêts compris. */
  course: 'course fictive de 80 km et 4 500 m D+',
  /** Cible d'exemple, en grammes de glucides par heure. */
  carbsPerHour: 60,
  /** Une portion : un gel, une barre ou une compote d'environ 25 g de glucides. */
  carbsPerPortion: 25,
  /** Portions ajoutées à chaque sac, pour un retard ou un produit qui ne passe pas. */
  reservePortions: 1,
  nightEnds: '07:30',
  nightStarts: '19:30',
  /** Chaque sac nourrit la section qui le suit, jusqu'au sac suivant. */
  stops: [
    { bag: 'Sac porté', place: 'Départ', arrival: '04:00', stopMinutes: 0 },
    { bag: 'Sac d’assistance', place: 'Les Granges, km 26', arrival: '08:30', stopMinutes: 10 },
    { bag: 'Drop bag', place: 'Base de vie du Refuge, km 52', arrival: '14:30', stopMinutes: 30 },
    { bag: 'Sac d’arrivée', place: 'Arrivée, km 80', arrival: '21:00', stopMinutes: 0 },
  ] satisfies readonly BagStop[],
} as const;

function minutesOf(clock: string): number {
  const [hours, minutes] = clock.split(':').map(Number);
  return (hours ?? 0) * 60 + (minutes ?? 0);
}

/** Durée de course entre la fin de l'arrêt à un point et l'arrivée au suivant. */
export function movingMinutes(from: BagStop, to: BagStop): number {
  const span = minutesOf(to.arrival) - (minutesOf(from.arrival) + from.stopMinutes);
  return span < 0 ? span + 24 * 60 : span;
}

/** Portions pour une durée : on arrondit au-dessus, puis on ajoute la réserve. */
export function portionsFor(
  minutes: number,
  carbsPerHour: number,
  carbsPerPortion: number,
  reserve: number,
): number {
  return Math.ceil((minutes / 60) * (carbsPerHour / carbsPerPortion)) + reserve;
}

export type BagRow = {
  readonly bag: string;
  readonly place: string;
  readonly arrival: string;
  readonly until: string;
  readonly minutes: number;
  readonly portions: number;
};

/** Une ligne par sac qui nourrit une section : tous sauf le sac d'arrivée. */
export function bagRows(example: typeof BAGS_EXAMPLE = BAGS_EXAMPLE): BagRow[] {
  const { stops } = example;
  return stops.slice(0, -1).map((stop, index) => {
    const next = stops[index + 1] as BagStop;
    const minutes = movingMinutes(stop, next);
    return {
      bag: stop.bag,
      place: stop.place,
      arrival: stop.arrival,
      until: next.place,
      minutes,
      portions: portionsFor(
        minutes,
        example.carbsPerHour,
        example.carbsPerPortion,
        example.reservePortions,
      ),
    };
  });
}

/** « 5 h 50 », « 6 h ». */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0
    ? `${String(hours)}\u00a0h`
    : `${String(hours)}\u00a0h\u00a0${String(rest).padStart(2, '0')}`;
}
