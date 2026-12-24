/**
 * Calcul de l'exemple du guide « Assistance en ultra-trail : bien briefer
 * ses proches » (brief SEO du 2026-12-22, §6, guide 4). Il reprend la course
 * fictive du guide « sacs » : départ 04:00, assistance aux Granges vers 08:30.
 *
 * La fenêtre est la règle simple que le guide enseigne (10 % du temps écoulé
 * depuis le départ, de chaque côté), pas le calcul du Plan de PLUKA.
 */

export const ASSISTANCE_EXAMPLE = {
  start: '04:00',
  place: 'Les Granges, km 26',
  arrival: '08:30',
  /** Part du temps écoulé ajoutée de chaque côté de l'heure prévue. */
  windowShare: 0.1,
  /** Temps à prévoir pour se garer et marcher jusqu'à la zone d'assistance. */
  accessMinutes: 20,
  access: 'Parking du stade, puis 5 min à pied jusqu’à la zone d’assistance',
  bring: [
    'Le sac d’assistance bleu : 15 portions, chaussettes sèches',
    'Deux flasques remplies d’eau',
    'Casquette et lunettes de soleil',
  ],
  takeBack: 'Mes flasques vides et ce que je retire du sac, jamais le matériel obligatoire',
} as const;

function minutesOf(clock: string): number {
  const [hours = 0, minutes = 0] = clock.split(':').map(Number);
  return hours * 60 + minutes;
}

function clockOf(minutes: number): string {
  const total = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export type PassageWindow = {
  /** Minutes écoulées depuis le départ à l'heure prévue. */
  readonly elapsed: number;
  /** Demi-largeur de la fenêtre, arrondie à la minute. */
  readonly halfWidth: number;
  readonly earliest: string;
  readonly latest: string;
  /** Heure à laquelle l'accompagnant doit arriver au parking. */
  readonly beThereBy: string;
};

export type WindowInput = {
  readonly start: string;
  readonly arrival: string;
  readonly windowShare: number;
  readonly accessMinutes: number;
};

/** Fenêtre de passage : heure prévue ± une part du temps écoulé depuis le départ. */
export function passageWindow(example: WindowInput = ASSISTANCE_EXAMPLE): PassageWindow {
  const start = minutesOf(example.start);
  let arrival = minutesOf(example.arrival);
  if (arrival < start) arrival += 1440;
  const elapsed = arrival - start;
  const halfWidth = Math.round(elapsed * example.windowShare);
  return {
    elapsed,
    halfWidth,
    earliest: clockOf(arrival - halfWidth),
    latest: clockOf(arrival + halfWidth),
    beThereBy: clockOf(arrival - halfWidth - example.accessMinutes),
  };
}
