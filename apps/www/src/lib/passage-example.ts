/**
 * Calcul de l'exemple du guide « Calculer ses temps de passage en trail »
 * (brief SEO du 2026-12-22, §6, guide 1) : le même parcours à allure
 * constante puis selon le relief, avec l'écart à chaque point.
 *
 * Ce n'est pas le moteur Plan de PLUKA : c'est la méthode simple que le guide
 * enseigne, calculée ici pour que les chiffres publiés soient justes et testés.
 */

export type ExampleSection = {
  /** Point d'arrivée de la section. */
  readonly to: string;
  readonly km: number;
  readonly gainM: number;
  /** Arrêt prévu à ce point, en minutes ; 0 à l'arrivée. */
  readonly stopMinutes: number;
};

/** Distance + D+ / 100 : le « km-effort », convention de l'ITRA. */
export function kmEffort(section: Pick<ExampleSection, 'km' | 'gainM'>): number {
  return section.km + section.gainM / 100;
}

/**
 * Minutes écoulées depuis le départ à l'arrivée à chaque point. Le temps de
 * course (objectif moins les arrêts) est réparti au prorata du poids de
 * chaque section ; les arrêts des points précédents s'ajoutent.
 */
export function arrivalMinutes(
  sections: readonly ExampleSection[],
  targetMinutes: number,
  weight: (section: ExampleSection) => number,
): number[] {
  const stops = sections.reduce((sum, section) => sum + section.stopMinutes, 0);
  const moving = targetMinutes - stops;
  const total = sections.reduce((sum, section) => sum + weight(section), 0);

  let elapsed = 0;
  return sections.map((section) => {
    elapsed += (moving * weight(section)) / total;
    const arrival = elapsed;
    elapsed += section.stopMinutes;
    return arrival;
  });
}

export type ExampleRow = {
  readonly point: string;
  readonly km: number;
  readonly gainM: number;
  /** Minutes depuis le départ, arrondies à la minute. */
  readonly constant: number;
  readonly relief: number;
  /** Relief moins constante : négatif quand on passe plus tôt que prévu à allure constante. */
  readonly gap: number;
};

export function exampleRows(
  sections: readonly ExampleSection[],
  targetMinutes: number,
): ExampleRow[] {
  const constant = arrivalMinutes(sections, targetMinutes, (section) => section.km);
  const relief = arrivalMinutes(sections, targetMinutes, kmEffort);

  let km = 0;
  let gainM = 0;
  return sections.map((section, index) => {
    km += section.km;
    gainM += section.gainM;
    const c = Math.round(constant[index] ?? 0);
    const r = Math.round(relief[index] ?? 0);
    return { point: section.to, km, gainM, constant: c, relief: r, gap: r - c };
  });
}

/** « 07:00 » + 95 min → « 08:35 » ; au-delà de minuit, l'heure reprend à 00:00. */
export function clockAfter(start: string, minutes: number): string {
  const [h = 0, m = 0] = start.split(':').map(Number);
  const total = (((h * 60 + m + minutes) % 1440) + 1440) % 1440;
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/** « +11 min », « −16 min », « 0 ». */
export function formatGap(minutes: number): string {
  if (minutes === 0) return '0';
  return `${minutes > 0 ? '+' : '\u2212'}${String(Math.abs(minutes))}\u00a0min`;
}

/** La course fictive de l'exemple : 42 km, D+ 2 400 m, départ 07:00, objectif 7 h. */
export const PASSAGE_EXAMPLE = {
  start: '07:00',
  targetMinutes: 7 * 60,
  sections: [
    { to: 'Ravito du Moulin', km: 10, gainM: 300, stopMinutes: 5 },
    { to: 'Ravito de la Crête', km: 8, gainM: 900, stopMinutes: 10 },
    { to: 'Ravito du Lac', km: 12, gainM: 400, stopMinutes: 5 },
    { to: 'Arrivée', km: 12, gainM: 800, stopMinutes: 0 },
  ],
} as const satisfies {
  start: string;
  targetMinutes: number;
  sections: readonly ExampleSection[];
};
