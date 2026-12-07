import type { PublishedRaceFactRecord } from '@pluka/db';
import type {
  AssistanceOverview,
  BagsOverview,
  EquipmentChecklist,
  PlanOverview,
} from '@pluka/domain';

import { suppliedLines, type TimelineNutrition } from '@/lib/nutrition-format';
import { formatClock, formatDistance, formatElapsed, formatSigned } from '@/lib/plan-format';

/**
 * Race Pack imprimable — 00_PRODUCT_SPEC §40, 01_ARCHITECTURE §26.1, 06 §156,
 * §176 (décisions du 2026-12-07).
 *
 * Une page de la course, rendue par le serveur, que le coureur imprime ou
 * enregistre en PDF depuis son navigateur. Rien n'est stocké : pas de fichier,
 * pas de lien signé, pas de cache hors ligne (le flag `advanced_offline` reste
 * coupé). Le document dit l'heure à laquelle il a été produit, comme une donnée
 * hors ligne dit sa dernière synchronisation.
 *
 * Ces fonctions mettent en forme ce que les écrans lisent déjà ; elles ne
 * calculent rien que le Plan ou la Nutrition n'aient calculé.
 */

export interface RacePackPlanRow {
  readonly key: string;
  readonly name: string;
  readonly km: string;
  /** D+ cumulé depuis le départ ; nul sans mesure (jamais estimé). */
  readonly gain: string | null;
  /** Heure du terrain, et temps écoulé : un ultra de deux jours se lit aux deux. */
  readonly clock: string;
  readonly elapsed: string;
  /** « 5 min » ; nul sans arrêt prévu. */
  readonly stop: string | null;
  readonly cutoff: {
    readonly clock: string | null;
    readonly margin: string;
    readonly tight: boolean;
  } | null;
  /** Ce qu'on prend depuis le point précédent, puis au point : « km 12,4 · 1 × Gel ». */
  readonly nutrition: readonly string[];
  /** « Assistance : Claire » ; « Drop bag · Col » ; vides sinon. */
  readonly supplies: readonly string[];
}

const thousands = new Intl.NumberFormat('fr-FR');

function stopLabel(seconds: number): string | null {
  const minutes = Math.round(seconds / 60);
  return minutes <= 0 ? null : `${String(minutes)} min`;
}

/** Le Plan, point par point, avec sa Nutrition quand elle existe. */
export function racePackPlanRows(
  overview: PlanOverview,
  nutrition: TimelineNutrition | null,
): readonly RacePackPlanRow[] {
  const cutoffs = new Map(overview.cutoffs.map((cutoff) => [cutoff.raceWaypointId, cutoff]));

  return overview.points.map((point) => {
    const cutoff = cutoffs.get(point.raceWaypointId);
    const intakes = nutrition?.intakes[point.raceWaypointId] ?? [];
    const aid = nutrition?.aid[point.raceWaypointId];
    const supply = nutrition?.supplies[point.raceWaypointId];

    return {
      key: point.raceWaypointId,
      name: point.name,
      km: formatDistance(point.distanceKm),
      gain: point.gainFromStartM === null ? null : `${thousands.format(point.gainFromStartM)} m`,
      clock: formatClock(point.plannedArrivalAt, overview.timezone),
      elapsed: formatElapsed(point.plannedElapsedSeconds),
      stop: stopLabel(point.stopDurationSeconds),
      cutoff:
        cutoff === undefined
          ? null
          : {
              clock:
                cutoff.cutoffAt === null ? null : formatClock(cutoff.cutoffAt, overview.timezone),
              margin: formatSigned(cutoff.marginSeconds),
              tight: cutoff.status !== 'comfortable',
            },
      nutrition: [
        ...intakes
          .filter((line) => line.items.length > 0)
          .map((line) => `${line.km} · ${line.items.join(' + ')}`),
        ...(aid === undefined || aid.items.length === 0 ? [] : [`Ici · ${aid.items.join(' + ')}`]),
      ],
      supplies: [
        ...(supply === undefined || supply.assistants.length === 0
          ? []
          : [`Assistance : ${supply.assistants.join(', ')}`]),
        ...(supply?.bagName == null ? [] : [supply.bagName]),
      ],
    };
  });
}

/**
 * Les informations officielles reprises dans le Race Pack.
 *
 * Les barrières sont dans le tableau du Plan, le matériel dans sa liste : il
 * reste ce qu'on veut avoir sous la main le jour J — le départ, la sécurité,
 * l'abandon, les contacts de l'organisation.
 */
export const RACE_PACK_FACT_CATEGORIES = ['start', 'safety', 'withdrawal', 'contact'] as const;

const FACT_CATEGORY_TITLES: Readonly<Record<(typeof RACE_PACK_FACT_CATEGORIES)[number], string>> = {
  start: 'Départ',
  safety: 'Sécurité',
  withdrawal: 'Abandon',
  contact: 'Contacts de l’organisation',
};

export interface RacePackFactGroup {
  readonly key: string;
  readonly title: string;
  readonly lines: readonly string[];
}

/** Une valeur lisible telle que publiée ; une structure détaillée reste dans l'app. */
function factText(fact: PublishedRaceFactRecord): string | null {
  if (fact.valueText !== null) return fact.valueText;
  if (fact.valueNumber !== null) {
    return fact.unit === null
      ? String(fact.valueNumber)
      : `${String(fact.valueNumber)} ${fact.unit}`;
  }
  return null;
}

export function racePackFacts(
  facts: readonly PublishedRaceFactRecord[],
): readonly RacePackFactGroup[] {
  return RACE_PACK_FACT_CATEGORIES.flatMap((category) => {
    const lines = facts
      .filter((fact) => fact.category === category)
      .map(factText)
      .filter((text): text is string => text !== null && text.trim() !== '');
    return lines.length === 0
      ? []
      : [{ key: category, title: FACT_CATEGORY_TITLES[category], lines }];
  });
}

const REQUIREMENT_LABELS = {
  mandatory: 'Obligatoire',
  conditional: 'Conditionnel',
  recommended: 'Recommandé',
} as const;

export interface RacePackEquipmentLine {
  readonly key: string;
  readonly label: string;
  /** « Obligatoire », « Conditionnel — si pluie », « Exigence non précisée ». Nul : matériel personnel. */
  readonly requirement: string | null;
  readonly ready: boolean;
}

/**
 * Le matériel, l'officiel d'abord, chacun avec son exigence telle que la source
 * la dit (SOURCES_EXTRACTION §82) ; le personnel ensuite, sans exigence.
 */
export function racePackEquipment(checklist: EquipmentChecklist): readonly RacePackEquipmentLine[] {
  return [
    ...checklist.official.map((item) => ({
      key: item.raceFactId,
      label: item.label,
      requirement:
        item.requirement === null
          ? 'Exigence non précisée'
          : item.requirement === 'conditional' && item.condition !== null
            ? `${REQUIREMENT_LABELS.conditional} — ${item.condition}`
            : REQUIREMENT_LABELS[item.requirement],
      ready: item.ready,
    })),
    ...checklist.personal.map((item) => ({
      key: item.id,
      label: item.label,
      requirement: null,
      ready: item.ready,
    })),
  ];
}

export interface RacePackBag {
  readonly key: string;
  readonly name: string;
  readonly where: string | null;
  readonly items: readonly {
    readonly key: string;
    readonly label: string;
    readonly ready: boolean;
  }[];
}

/** Chaque sac, avec son contenu et ce que la Nutrition y range. */
export function racePackBags(overview: BagsOverview): readonly RacePackBag[] {
  return overview.bags.map((bag) => ({
    key: bag.id,
    name: bag.name,
    where:
      bag.point === null ? null : `km ${formatDistance(bag.point.distanceKm)} · ${bag.point.name}`,
    items: [
      ...bag.items.map((item) => ({
        key: item.id,
        label: item.quantity > 1 ? `${String(item.quantity)} × ${item.label}` : item.label,
        ready: item.checked,
      })),
      // Ce que la stratégie Nutrition y range, dit comme sur l'écran des sacs.
      ...suppliedLines(bag.nutrition).map((line, index) => ({
        key: `nutrition-${String(index)}`,
        label: line,
        ready: false,
      })),
    ],
  }));
}

/** « Race Pack produit le 7 décembre à 18:40 » — l'heure du terrain de la course. */
export function racePackGeneratedAt(now: Date, timeZone: string): string {
  const day = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone }).format(
    now,
  );
  return `Race Pack produit le ${day} à ${formatClock(now.toISOString(), timeZone)}`;
}

export interface RacePackAssistant {
  readonly key: string;
  readonly name: string;
  readonly phone: string | null;
  readonly meetings: readonly {
    readonly key: string;
    readonly where: string;
    /** « vers 14:20 (entre 13:50 et 14:50) » ; nul sans Plan qui passe par ce point. */
    readonly when: string | null;
    readonly instructions: string | null;
    readonly items: readonly string[];
  }[];
}

/** Qui attend le coureur, où et quand — la fenêtre de PLAN_ENGINE §42, telle que l'écran la donne. */
export function racePackAssistance(overview: AssistanceOverview): readonly RacePackAssistant[] {
  return overview.people.map((person) => ({
    key: person.id,
    name: person.lastName === null ? person.firstName : `${person.firstName} ${person.lastName}`,
    phone: person.phone,
    meetings: person.rendezvous.map((meeting) => ({
      key: meeting.id,
      where:
        meeting.point === null
          ? 'Point retiré du parcours'
          : `km ${formatDistance(meeting.point.distanceKm)} · ${meeting.point.name}`,
      when:
        meeting.passage === null
          ? null
          : `vers ${formatClock(meeting.passage.at, overview.timezone)} (entre ${formatClock(
              meeting.passage.windowStart,
              overview.timezone,
            )} et ${formatClock(meeting.passage.windowEnd, overview.timezone)})`,
      instructions: meeting.instructions,
      items: [...meeting.items.map((item) => item.label), ...meeting.nutritionSend.labels],
    })),
  }));
}
