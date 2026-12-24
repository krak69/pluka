/**
 * Calcul de l'exemple du guide « Nutrition en ultra-trail : combien et
 * quand » (brief SEO du 2026-12-22, §6, guide 3) : passer d'une cible par
 * heure à une liste par ravitaillement.
 *
 * Les cibles de l'exemple sont prises dans les fourchettes de la position de
 * l'ISSN (Tiller et al., J Int Soc Sports Nutr 2019, 16:50) : glucides
 * 30–50 g/h, boisson 450–750 mL/h, sodium > 575 mg/L, caféine 50 mg/h
 * surtout la nuit. Ce ne sont pas des recommandations : le coureur fixe ses
 * cibles. Ce n'est pas non plus le moteur Nutrition de PLUKA.
 */

export const NUTRITION_EXAMPLE = {
  start: '04:00',
  carbsPerHour: 50,
  fluidMlPerHour: 500,
  /** Sodium dans la boisson, en mg par litre. */
  sodiumMgPerLiter: 600,
  carbsPerPortion: 25,
  flaskMl: 500,
  caffeineMgPerNightHour: 50,
  nightStarts: '19:30',
  /** Points de la course fictive du guide « sacs » (80 km), avec les ravitaillements. */
  points: [
    { name: 'Départ', km: 0, arrival: '04:00', stopMinutes: 0 },
    { name: 'Ravito du Pont', km: 14, arrival: '06:30', stopMinutes: 2 },
    { name: 'Les Granges', km: 26, arrival: '08:30', stopMinutes: 10 },
    { name: 'Ravito du Col', km: 40, arrival: '11:40', stopMinutes: 5 },
    { name: 'Base de vie du Refuge', km: 52, arrival: '14:30', stopMinutes: 30 },
    { name: 'Ravito des Bois', km: 66, arrival: '17:45', stopMinutes: 5 },
    { name: 'Arrivée', km: 80, arrival: '21:00', stopMinutes: 0 },
  ],
} as const;

export type NutritionInput = {
  readonly carbsPerHour: number;
  readonly fluidMlPerHour: number;
  readonly sodiumMgPerLiter: number;
  readonly carbsPerPortion: number;
  readonly flaskMl: number;
  readonly caffeineMgPerNightHour: number;
  readonly nightStarts: string;
  readonly points: readonly {
    readonly name: string;
    readonly km: number;
    readonly arrival: string;
    readonly stopMinutes: number;
  }[];
};

function minutesOf(clock: string): number {
  const [hours = 0, minutes = 0] = clock.split(':').map(Number);
  return hours * 60 + minutes;
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

export type NutritionRow = {
  /** Point où l'on prépare la section (départ ou ravitaillement). */
  readonly from: string;
  readonly to: string;
  /** Heure à laquelle on repart du point, arrêt compris (HH:MM). */
  readonly leaveAt: string;
  readonly minutes: number;
  readonly carbsG: number;
  readonly portions: number;
  readonly fluidMl: number;
  readonly flasks: number;
  readonly sodiumMg: number;
  readonly caffeineMg: number;
};

/**
 * Une ligne par section : durée de course (arrêt déduit), puis chaque cible
 * multipliée par cette durée. Le sodium suit la boisson (mg/L × litres) ;
 * la caféine ne compte que les heures de nuit de la section.
 */
export function nutritionRows(example: NutritionInput = NUTRITION_EXAMPLE): NutritionRow[] {
  const { points } = example;
  const night = minutesOf(example.nightStarts);
  return points.slice(0, -1).map((point, index) => {
    const next = points[index + 1] as (typeof points)[number];
    const leave = minutesOf(point.arrival) + point.stopMinutes;
    const reach = minutesOf(next.arrival);
    const minutes = reach - leave;
    const hours = minutes / 60;
    const carbsG = Math.round(example.carbsPerHour * hours);
    const fluidMl = roundTo(example.fluidMlPerHour * hours, 50);
    const nightMinutes = Math.max(0, reach - Math.max(leave, night));
    return {
      from: point.name,
      to: next.name,
      leaveAt: `${String(Math.floor(leave / 60)).padStart(2, '0')}:${String(leave % 60).padStart(2, '0')}`,
      minutes,
      carbsG,
      portions: Math.ceil(carbsG / example.carbsPerPortion),
      fluidMl,
      flasks: Math.ceil(fluidMl / example.flaskMl),
      sodiumMg: roundTo((example.sodiumMgPerLiter * fluidMl) / 1000, 10),
      caffeineMg: Math.ceil(nightMinutes / 60) * example.caffeineMgPerNightHour,
    };
  });
}

/** « 2 h 30 », « 3 h ». */
export function formatHours(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0
    ? `${String(hours)}\u00a0h`
    : `${String(hours)}\u00a0h\u00a0${String(rest).padStart(2, '0')}`;
}

/** Les repères par heure de course de la position de l'ISSN, pour les tuiles du guide. */
export const ISSN_FIGURES = [
  {
    label: 'Glucides',
    value: '30–50',
    unit: 'g par heure',
    note: 'Jusqu’à 90 g : peu réaliste au-delà de 6\u00a0h',
  },
  {
    label: 'Boisson',
    value: '450–750',
    unit: 'ml par heure',
    note: 'Soit 150 à 250 ml toutes les 20 min',
  },
  {
    label: 'Sodium',
    value: '> 575',
    unit: 'mg par litre',
    note: '300 à 600 mg par heure au chaud',
  },
  {
    label: 'Énergie',
    value: '150–400',
    unit: 'kcal par heure',
    note: 'Plutôt 200 à 400 au-delà de 81 km',
  },
  {
    label: 'Protéines',
    value: '5–10',
    unit: 'g par heure',
    note: 'Souvent oubliées sur les longues courses',
  },
  {
    label: 'Caféine',
    value: '50',
    unit: 'mg par heure',
    note: 'En fin de course, surtout la nuit',
  },
] as const;

/**
 * Aliments du tableau 4 de la position de l'ISSN (portions typiques de
 * marques du commerce, relevées auprès de coureurs d'ultra), traduits.
 * Une sélection : sucré, salé, et de quoi boire.
 */
export const ISSN_FOODS = [
  { food: 'Boisson d’effort (50 g de poudre)', kcal: 186, carbsG: 46, proteinG: 0, sodiumMg: 255 },
  {
    food: 'La même, avec une pastille d’électrolytes',
    kcal: 186,
    carbsG: 46,
    proteinG: 0,
    sodiumMg: 505,
  },
  { food: 'Gel énergétique (40 g)', kcal: 91, carbsG: 23, proteinG: 0, sodiumMg: 50 },
  { food: 'Barre énergétique (55 g)', kcal: 180, carbsG: 36, proteinG: 2, sodiumMg: 100 },
  { food: 'Banane (150 g)', kcal: 135, carbsG: 30, proteinG: 2, sodiumMg: 10 },
  { food: 'Dattes (30 g)', kcal: 89, carbsG: 20, proteinG: 1, sodiumMg: 0 },
  {
    food: 'Pommes de terre cuites à l’eau (100 g)',
    kcal: 173,
    carbsG: 26,
    proteinG: 3,
    sodiumMg: 10,
  },
  { food: 'Sandwich à la confiture', kcal: 218, carbsG: 46, proteinG: 7, sodiumMg: 475 },
  { food: 'Sandwich au beurre de cacahuète', kcal: 342, carbsG: 38, proteinG: 12, sodiumMg: 568 },
  { food: 'Mélange de fruits secs (50 g)', kcal: 224, carbsG: 25, proteinG: 4, sodiumMg: 200 },
  { food: 'Chips salées (28 g)', kcal: 150, carbsG: 15, proteinG: 1, sodiumMg: 150 },
  { food: 'Fromage (42 g)', kcal: 140, carbsG: 0, proteinG: 10, sodiumMg: 320 },
  { food: 'Olives vertes (50 g)', kcal: 75, carbsG: 3, proteinG: 0, sodiumMg: 285 },
] as const;

/** Au-delà, la section demande plus que ce que porte un coureur avec deux flasques. */
export const CARRIED_FLASKS = 2;
