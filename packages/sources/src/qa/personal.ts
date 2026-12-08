import type { AIEvidence } from '@pluka/contracts';

/**
 * Demander à PLUKA, contexte personnel premium — 00_PRODUCT_SPEC §22.1 ;
 * 04_ENTITLEMENTS §84 à §86 ; ACCEPTANCE AC-ASK-04, AC-ASK-05 ; migration
 * 0144 ; décisions du 2026-12-08.
 *
 * Pur. Le worker a déjà décidé, dans le domaine, ce que le coureur a le droit
 * de faire lire : ce module ne reçoit que ce qui est autorisé et le met en
 * mots pour le modèle. Aucun nom ni coordonnée n'y entre ; les heures sont
 * dites dans le fuseau de la course, telles que le Plan les a calculées — le
 * modèle ne recalcule rien (00 §22.4).
 */

export type AskPersonalSource = 'plan' | 'nutrition' | 'bags' | 'assistance' | 'conditions';

export interface AskPlanWaypoint {
  readonly name: string;
  readonly type: string;
  readonly distanceKm: number | null;
  readonly elevationGainM: number | null;
  readonly plannedArrivalAt: string | null;
  readonly elapsedSeconds: number | null;
  readonly stopSeconds: number | null;
  readonly cutoffAt: string | null;
  readonly cutoffBasis: string | null;
  readonly marginSeconds: number | null;
  readonly marginStatus: string | null;
}

export interface AskQuantityItem {
  readonly label: string;
  readonly quantity: number | null;
  readonly unit: string | null;
}

export interface AskNutritionPoint {
  readonly label: string;
  readonly plannedAt: string | null;
  readonly distanceKm: number | null;
  readonly items: readonly (AskQuantityItem & { readonly action: string })[];
}

export interface AskBag {
  readonly name: string;
  readonly type: string;
  readonly waypoint: string | null;
  readonly items: readonly AskQuantityItem[];
}

export interface AskAssistancePoint {
  readonly waypoint: string;
  readonly plannedAt: string | null;
  readonly windowBeforeMinutes: number | null;
  readonly windowAfterMinutes: number | null;
  readonly items: readonly AskQuantityItem[];
}

export interface AskForecastPoint {
  readonly name: string | null;
  readonly distanceKm: number | null;
  readonly altitudeM: number | null;
  readonly plannedAt: string | null;
  readonly temperatureC: number | null;
  readonly apparentTemperatureC: number | null;
  readonly precipitationProbabilityPct: number | null;
  readonly precipitationMm: number | null;
  readonly windKmh: number | null;
  readonly gustKmh: number | null;
}

/**
 * Les Conditions telles que le worker les a jugées. `not_yet` : le coureur y
 * a droit, mais la fenêtre J-14 n'est pas ouverte — PLUKA dit quand elle
 * ouvre, sans tendance (AGENTS §17). Sans droit, ou flag éteint, la clé est
 * absente : rien n'est dit.
 */
export type AskConditions =
  | {
      readonly status: 'available';
      readonly weatherRunId: string;
      readonly fetchedAt: string;
      readonly points: readonly AskForecastPoint[];
    }
  | { readonly status: 'not_yet'; readonly opensOn: string }
  | { readonly status: 'unavailable' };

export interface AskPersonalContext {
  readonly racePlanId: string;
  readonly planVersion: number;
  readonly timezone: string;
  readonly targetDurationSeconds: number | null;
  readonly plannedFinishAt: string | null;
  readonly waypoints: readonly AskPlanWaypoint[];
  readonly nutrition: readonly AskNutritionPoint[];
  readonly bags: readonly AskBag[];
  readonly assistance: readonly AskAssistancePoint[];
  readonly conditions?: AskConditions;
}

export type AskPersonalCitation =
  | {
      readonly personal: 'plan' | 'nutrition' | 'bags' | 'assistance';
      readonly racePlanId: string;
    }
  | {
      readonly personal: 'conditions';
      readonly racePlanId: string;
      readonly weatherRunId: string | null;
    };

// --- Mise en mots --------------------------------------------------------------

/** « samedi 10 octobre 08:29 », dans le fuseau de la course. */
export function clockOf(instant: string | null, timezone: string): string {
  if (instant === null) return '—';
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: timezone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

/** « 2 h 05 » ; « 45 min » sous l'heure. */
export function durationOf(seconds: number | null): string {
  if (seconds === null) return '—';
  const negative = seconds < 0;
  const total = Math.round(Math.abs(seconds) / 60);
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  const text =
    hours === 0
      ? `${String(minutes)} min`
      : `${String(hours)} h ${String(minutes).padStart(2, '0')}`;
  return negative ? `-${text}` : text;
}

function km(value: number | null): string {
  return value === null ? '' : `km ${String(value)}`;
}

function quantityOf(item: AskQuantityItem): string {
  if (item.quantity === null) return item.label;
  return `${String(Number(item.quantity))}${item.unit === null ? ' ×' : ` ${item.unit}`} ${item.label}`;
}

const MARGIN_WORDS: Readonly<Record<string, string>> = {
  comfortable: 'confortable',
  watch: 'à surveiller',
  critical: 'serrée',
  beyond: 'au-delà de la barrière',
};

const ACTION_WORDS: Readonly<Record<string, string>> = {
  consume: 'à consommer',
  refill: 'à remplir',
  carry: 'à emporter',
};

function planText(context: AskPersonalContext): string {
  const tz = context.timezone;
  const head = [
    `Ton Plan (version ${String(context.planVersion)}) :`,
    `durée visée ${durationOf(context.targetDurationSeconds)}, arrivée prévue ${clockOf(context.plannedFinishAt, tz)}.`,
  ].join(' ');
  const lines = context.waypoints.map((point) => {
    const parts = [
      `- ${point.name}`,
      km(point.distanceKm),
      point.elevationGainM === null ? '' : `D+ ${String(point.elevationGainM)} m`,
      `passage ${clockOf(point.plannedArrivalAt, tz)}`,
      `temps écoulé ${durationOf(point.elapsedSeconds)}`,
      point.stopSeconds === null || point.stopSeconds === 0
        ? ''
        : `arrêt ${durationOf(point.stopSeconds)}`,
      point.cutoffAt === null
        ? ''
        : `barrière ${clockOf(point.cutoffAt, tz)}${point.cutoffBasis === 'departure' ? ' (au départ du point)' : ''}, marge ${durationOf(point.marginSeconds)}${point.marginStatus === null ? '' : ` (${MARGIN_WORDS[point.marginStatus] ?? point.marginStatus})`}`,
    ];
    return parts.filter((part) => part !== '').join(' · ');
  });
  return [head, ...lines].join('\n');
}

function nutritionText(context: AskPersonalContext): string {
  const lines = context.nutrition.map((point) => {
    const items = point.items
      .map((item) => `${quantityOf(item)} (${ACTION_WORDS[item.action] ?? item.action})`)
      .join(', ');
    return `- ${point.label}${point.distanceKm === null ? '' : `, ${km(point.distanceKm)}`}, ${clockOf(point.plannedAt, context.timezone)} : ${items === '' ? 'rien de prévu' : items}`;
  });
  return ['Ta nutrition prévue, point par point :', ...lines].join('\n');
}

function bagsText(context: AskPersonalContext): string {
  const lines = context.bags.map((bag) => {
    const items = bag.items.map(quantityOf).join(', ');
    return `- ${bag.name}${bag.waypoint === null ? '' : ` (à ${bag.waypoint})`} : ${items === '' ? 'vide' : items}`;
  });
  return ['Tes sacs :', ...lines].join('\n');
}

function assistanceText(context: AskPersonalContext): string {
  const lines = context.assistance.map((point) => {
    const items = point.items.map(quantityOf).join(', ');
    const window =
      point.windowBeforeMinutes === null && point.windowAfterMinutes === null
        ? ''
        : `, présence de ${String(point.windowBeforeMinutes ?? 0)} min avant à ${String(point.windowAfterMinutes ?? 0)} min après`;
    return `- ${point.waypoint}, ${clockOf(point.plannedAt, context.timezone)}${window}${items === '' ? '' : ` : ${items}`}`;
  });
  return ['Ton assistance prévue :', ...lines].join('\n');
}

function forecastPointText(point: AskForecastPoint, timezone: string): string {
  const values = [
    point.temperatureC === null ? '' : `${String(point.temperatureC)} °C`,
    point.apparentTemperatureC === null ? '' : `ressenti ${String(point.apparentTemperatureC)} °C`,
    point.precipitationProbabilityPct === null
      ? ''
      : `pluie ${String(point.precipitationProbabilityPct)} %`,
    point.precipitationMm === null ? '' : `${String(point.precipitationMm)} mm`,
    point.windKmh === null ? '' : `vent ${String(point.windKmh)} km/h`,
    point.gustKmh === null ? '' : `rafales ${String(point.gustKmh)} km/h`,
  ].filter((value) => value !== '');
  // Une valeur absente reste absente : rien n'est complété (AGENTS §38).
  return `- ${point.name ?? 'Point du parcours'}${point.altitudeM === null ? '' : `, ${String(point.altitudeM)} m`}, ${clockOf(point.plannedAt, timezone)} : ${values.length === 0 ? 'données indisponibles' : values.join(', ')}`;
}

function conditionsText(context: AskPersonalContext, conditions: AskConditions): string {
  if (conditions.status === 'not_yet') {
    return `Tes Conditions : la prévision personnalisée n’est pas encore disponible. Elle ouvre le ${conditions.opensOn}, à J-14 du départ. Avant, il n’existe ni prévision ni tendance.`;
  }
  if (conditions.status === 'unavailable') {
    return 'Tes Conditions : aucune prévision n’est disponible pour le moment.';
  }
  return [
    `Tes Conditions, prévision récupérée ${clockOf(conditions.fetchedAt, context.timezone)}, à tes heures de passage :`,
    ...conditions.points.map((point) => forecastPointText(point, context.timezone)),
  ].join('\n');
}

/** Les preuves personnelles, dans l'ordre : Plan, nutrition, sacs, assistance, Conditions. */
export function personalEvidenceOf(context: AskPersonalContext): AIEvidence[] {
  const id = context.racePlanId;
  const evidence: AIEvidence[] = [];
  if (context.waypoints.length > 0)
    evidence.push({ evidenceId: `plan:${id}`, content: planText(context) });
  if (context.nutrition.length > 0) {
    evidence.push({ evidenceId: `nutrition:${id}`, content: nutritionText(context) });
  }
  if (context.bags.length > 0)
    evidence.push({ evidenceId: `bags:${id}`, content: bagsText(context) });
  if (context.assistance.length > 0) {
    evidence.push({ evidenceId: `assistance:${id}`, content: assistanceText(context) });
  }
  const conditions = context.conditions;
  if (conditions !== undefined) {
    const runId = conditions.status === 'available' ? conditions.weatherRunId : 'none';
    evidence.push({
      evidenceId: `conditions:${id}:${runId}`,
      content: conditionsText(context, conditions),
    });
  }
  return evidence;
}

/** Une preuve personnelle citée, redite en citation ; nul si l'identifiant n'en est pas une. */
export function personalCitationOf(evidenceId: string): AskPersonalCitation | null {
  const [kind, racePlanId, runId] = evidenceId.split(':');
  if (racePlanId === undefined || racePlanId === '') return null;
  if (kind === 'plan' || kind === 'nutrition' || kind === 'bags' || kind === 'assistance') {
    return { personal: kind, racePlanId };
  }
  if (kind === 'conditions') {
    return {
      personal: 'conditions',
      racePlanId,
      weatherRunId: runId === undefined || runId === 'none' ? null : runId,
    };
  }
  return null;
}
