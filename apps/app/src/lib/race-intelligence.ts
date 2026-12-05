import { loadFeatureFlags } from '@pluka/config';
import { createRaceIntelligenceRepositories } from '@pluka/db';
import type {
  RaceIntelligenceContext,
  RaceIntelligenceObservationView,
  ReadyRaceIntelligence,
} from '@pluka/domain';

import type { Session } from '@/lib/session';
import { createDataClient } from '@/lib/supabase/data';

/**
 * Analyse organisateur — 00_PRODUCT_SPEC §30 à §32 ; RACE_INTELLIGENCE §101 à
 * §104, §171, §173, §174 ; décisions du 2026-12-05.
 *
 * Le moteur rend des observations structurées ; ce module les met en mots,
 * sans chiffre inventé ni « risque DNF » : une prévision, des plages, une
 * couverture lisible. Aucune fonction ici ne voit un participant.
 */

export function raceIntelligenceEnabled(): boolean {
  return loadFeatureFlags({ FLAG_RACE_INTELLIGENCE: process.env.FLAG_RACE_INTELLIGENCE })
    .race_intelligence;
}

/** Flag `weather_b2b_exposure` (RI15) : la nuit et sa prévision dans l'Analyse. */
export function raceIntelligenceWeatherEnabled(): boolean {
  return loadFeatureFlags({ FLAG_WEATHER_B2B_EXPOSURE: process.env.FLAG_WEATHER_B2B_EXPOSURE })
    .weather_b2b_exposure;
}

/** Flag `weather_b2b_segment_exposure` (§88) : la nuit par tronçon, en plus. */
export function raceIntelligenceWeatherSegmentsEnabled(): boolean {
  return loadFeatureFlags({
    FLAG_WEATHER_B2B_SEGMENT_EXPOSURE: process.env.FLAG_WEATHER_B2B_SEGMENT_EXPOSURE,
  }).weather_b2b_segment_exposure;
}

export function raceIntelligenceContext(session: Session): RaceIntelligenceContext {
  return {
    repositories: createRaceIntelligenceRepositories({
      client: createDataClient(session.accessToken),
    }),
    actor: { userId: session.userId },
  };
}

export const COVERAGE_LABELS = { good: 'Bonne', partial: 'Partielle', limited: 'Limitée' } as const;

export const DISPERSION_LABELS = {
  low: 'Relativement homogène',
  medium: 'Intermédiaire',
  high: 'Plus dispersée',
} as const;

export const BASIS_LABELS = {
  itra: 'indice ITRA',
  utmb: 'UTMB Index',
  plan: 'durées visées des Plans',
} as const;

export const SENSITIVITY_LABELS = {
  normal: 'Marges confortables',
  watch: 'À surveiller',
  high: 'À surveiller de près',
} as const;

/** Les tranches de marge, dans l'ordre de 00 §32 ; « au-delà » jamais dit DNF. */
export const MARGIN_LABELS = [
  ['comfortable', 'Plus de 60 min'],
  ['watch', '30 à 60 min'],
  ['critical', 'Moins de 30 min'],
  ['beyond', 'Au-delà dans le scénario actuel'],
] as const;

function dayKey(instant: Date, timezone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(instant);
}

/**
 * Une heure dans le fuseau de la course ; « J+1 » quand elle tombe un autre
 * jour que le départ — un ultra passe minuit (AGENTS §34).
 */
export function clockOf(iso: string, timezone: string, raceStart: string): string {
  const instant = new Date(iso);
  const time = new Intl.DateTimeFormat('fr-FR', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
  }).format(instant);
  const start = dayKey(new Date(raceStart), timezone);
  const day = dayKey(instant, timezone);
  if (day === start) return time;
  const offset = Math.round(
    (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000,
  );
  return `${time} (J${offset > 0 ? '+' : ''}${String(offset)})`;
}

export function percentOf(value: number): string {
  return `${String(Math.round(value))} %`;
}

export function updatedOf(iso: string, timezone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    timeZone: timezone,
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

export interface Takeaway {
  readonly key: string;
  readonly attention: 'know' | 'verify';
  readonly text: string;
}

/**
 * « À retenir » — §103 : trois au plus, dans l'ordre du moteur. Une
 * observation dont l'entité a été masquée (groupe sous 10) ne se dit pas.
 */
export function takeawaysOf(
  analysis: ReadyRaceIntelligence,
  timezone: string,
  raceStart: string,
): Takeaway[] {
  const lines: Takeaway[] = [];
  for (const observation of analysis.run.observations) {
    const text = sentenceOf(observation, analysis, timezone, raceStart);
    if (text !== null) {
      lines.push({
        key: `${observation.code}:${observation.entityId ?? ''}`,
        attention: observation.attention,
        text,
      });
    }
    if (lines.length === 3) break;
  }
  return lines;
}

function numberOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' ? value : null;
}

/**
 * Ce qu'une observation nomme : l'Analyse et le Brief (RI16) les portent,
 * masqués de la même façon. Une entité absente fait taire l'observation.
 */
export interface ObservationSubjects {
  readonly cutoffs: readonly { readonly raceCutoffId: string; readonly waypointName: string }[];
  readonly waves: readonly { readonly startWaveId: string; readonly name: string }[];
  readonly flows: readonly { readonly raceWaypointId: string; readonly name: string }[];
  readonly weather: readonly (ExposureShare & {
    readonly raceWaypointId: string;
    readonly name: string;
    readonly startDatetime: string;
    readonly endDatetime: string;
  })[];
}

export function sentenceOf(
  observation: RaceIntelligenceObservationView,
  analysis: ObservationSubjects,
  timezone: string,
  raceStart: string,
): string | null {
  const metrics = observation.metrics;
  switch (observation.code) {
    case 'flows_unavailable': {
      const plans = numberOf(metrics['planAnchorCount']);
      const needed = numberOf(metrics['minPlanAnchors']);
      const share = numberOf(metrics['minPlanAnchorCoveragePct']);
      if (plans === null || needed === null || share === null) return null;
      return `Pas encore assez de Plans PLUKA pour estimer les passages : ${String(plans)} pour ${String(needed)} nécessaires, et au moins ${percentOf(share)} des participants.`;
    }
    case 'cutoff_high':
    case 'cutoff_watch': {
      const cutoff = analysis.cutoffs.find((item) => item.raceCutoffId === observation.entityId);
      const low = numberOf(metrics['lowMarginPct']);
      if (cutoff === undefined || low === null) return null;
      const verb = observation.code === 'cutoff_high' ? 'à surveiller de près' : 'à surveiller';
      return `Barrière de ${cutoff.waypointName} ${verb} : dans le scénario actuel, environ ${percentOf(low)} du peloton y passerait avec moins de 30 min de marge, ou au-delà.`;
    }
    case 'wave_dispersion_high': {
      const wave = analysis.waves.find((item) => item.startWaveId === observation.entityId);
      if (wave === undefined) return null;
      return `${wave.name} est plus dispersée : les écarts de niveau y sont importants, ses passages s’étaleront davantage.`;
    }
    case 'waypoint_peak': {
      const flow = analysis.flows.find((item) => item.raceWaypointId === observation.entityId);
      const start = textOf(metrics['peakStart']);
      const end = textOf(metrics['peakEnd']);
      const lower = numberOf(metrics['peakLower']);
      const upper = numberOf(metrics['peakUpper']);
      if (flow === undefined || start === null || end === null) return null;
      const range =
        lower === null || upper === null
          ? ''
          : `, entre ${String(lower)} et ${String(upper)} passages attendus`;
      return `Principal pic de passage à ${flow.name} : de ${clockOf(start, timezone, raceStart)} à ${clockOf(end, timezone, raceStart)}${range}.`;
    }
    case 'weather_exposure': {
      const exposure = analysis.weather.find(
        (item) =>
          item.raceWaypointId === observation.entityId &&
          item.startDatetime === textOf(metrics['startDatetime']),
      );
      if (exposure === undefined) return null;
      return `Nuit à ${exposure.name} : ${exposureShare(exposure)} y passerait entre ${clockOf(exposure.startDatetime, timezone, raceStart)} et ${clockOf(exposure.endDatetime, timezone, raceStart)}.`;
    }
    case 'coverage_limited': {
      const coverage = numberOf(metrics['coveragePct']);
      if (coverage === null) return null;
      return `Couverture limitée : ${percentOf(coverage)} des participants disposent d’un signal exploitable. Les estimations restent larges.`;
    }
  }
}

/** Le peloton dit en une phrase, sans statistique brute (00 §30.3). */
export function pelotonLine(analysis: ReadyRaceIntelligence): string | null {
  const peloton = analysis.run.peloton;
  if (peloton === null || peloton.dispersionLabel === null || peloton.basis === null) return null;
  return `${DISPERSION_LABELS[peloton.dispersionLabel]}, d’après ${BASIS_LABELS[peloton.basis]} de ${String(peloton.usableCount)} participants.`;
}

/** La couverture, comme 174 la montre : sans note de fiabilité. */
export function coverageLines(analysis: ReadyRaceIntelligence): string[] {
  const run = analysis.run;
  const participants = run.participantCount ?? 0;
  const lines: string[] = [];
  if (run.coveragePct !== null) {
    lines.push(
      `${percentOf(run.coveragePct)} des ${String(participants)} participants disposent d’un signal exploitable.`,
    );
  }
  if (run.planCount !== null && participants > 0) {
    lines.push(
      `${percentOf((run.planCount / participants) * 100)} ont déjà préparé un Plan PLUKA.`,
    );
  }
  lines.push(
    'Le reste est intégré sous forme d’estimation agrégée, lorsque les Plans sont assez nombreux pour le permettre.',
  );
  return lines;
}

type Exposure = ReadyRaceIntelligence['weather'][number];
type ExposureShare = Pick<Exposure, 'expectedExposedPct'>;

/** « environ 68 % du peloton » — le dénominateur se dit à côté (§86). */
export function exposureShare(exposure: ExposureShare): string {
  return `environ ${percentOf(exposure.expectedExposedPct)} du peloton`;
}

/**
 * La plage et son dénominateur (§86) : « entre 74 et 89 des 120 participants ».
 * Sans bornes, le dénominateur seul.
 */
export function exposureRange(
  exposure: Pick<Exposure, 'lowerExposedCount' | 'upperExposedCount' | 'modeledParticipantCount'>,
): string {
  const total = String(exposure.modeledParticipantCount);
  if (exposure.lowerExposedCount === null || exposure.upperExposedCount === null) {
    return `sur ${total} participants`;
  }
  return `entre ${String(exposure.lowerExposedCount)} et ${String(exposure.upperExposedCount)} des ${total} participants`;
}

function measureOf(value: number): string {
  return value.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
}

/**
 * Les faits de la prévision sur la période (§89), sans qualificatif : PLUKA
 * ne dit ni « froid » ni « vent fort » tant qu'aucun seuil n'est calibré
 * (WEATHER_CONDITIONS §38). Une valeur absente n'est pas dite.
 */
export function weatherFactsOf(summary: Exposure['summary']): string[] {
  const facts: string[] = [];
  const { temperatureMinC: low, temperatureMaxC: high } = summary;
  if (low !== null && high !== null) {
    facts.push(
      low === high ? `${measureOf(low)} °C` : `De ${measureOf(low)} à ${measureOf(high)} °C`,
    );
  }
  if (summary.apparentTemperatureMinC !== null) {
    facts.push(`Ressenti jusqu’à ${measureOf(summary.apparentTemperatureMinC)} °C`);
  }
  if (summary.windMaxKmh !== null) {
    facts.push(
      `Vent jusqu’à ${measureOf(summary.windMaxKmh)} km/h${summary.gustMaxKmh === null ? '' : `, rafales ${measureOf(summary.gustMaxKmh)} km/h`}`,
    );
  }
  if (summary.precipitationMm !== null) {
    facts.push(
      `Pluie : ${measureOf(summary.precipitationMm)} mm${summary.precipitationProbabilityMaxPct === null ? '' : ` (probabilité jusqu’à ${percentOf(summary.precipitationProbabilityMaxPct)})`}`,
    );
  }
  return facts;
}

/** « samedi 29 mai » : le jour où les Conditions s'ouvrent. */
export function opensOnOf(date: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00.000Z`));
}
