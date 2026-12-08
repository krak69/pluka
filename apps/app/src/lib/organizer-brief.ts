import { identityRepository, organizerBriefRepository } from '@pluka/db';
import { createServerClient } from '@pluka/db/server';
import type {
  OrganizerBriefContent,
  OrganizerBriefContext,
  OrganizerBriefIntelligence,
  SharedOrganizerBriefContext,
} from '@pluka/domain';

import { publicEnv } from '@/lib/env';
import { courseHref } from '@/lib/organizer-course';
import {
  BASIS_LABELS,
  COVERAGE_LABELS,
  DISPERSION_LABELS,
  clockOf,
  exposureRange,
  exposureShare,
  percentOf,
  sentenceOf,
  updatedOf,
  weatherFactsOf,
} from '@/lib/race-intelligence';
import type { Session } from '@/lib/session';
import { createDataClient } from '@/lib/supabase/data';

/**
 * Brief organisateur — 00_PRODUCT_SPEC §27 ; 06_DESIGN_SYSTEM §126 ;
 * ACCEPTANCE §36 ; migration 0131 ; décisions du 2026-12-05.
 *
 * Le contexte du domaine, et la mise en forme du Brief : l'échéance, ce qu'il
 * faut retenir d'abord (AC-BRIEF-02), puis une section par sujet. La même
 * mise en forme sert l'organisation et le lien partagé. Rien n'est calculé
 * ici qui ne soit déjà dans le contenu agrégé. Peloton, flux, barrières et
 * nuits (RI16, 0134) viennent de la dernière analyse Race Intelligence d'une
 * épreuve pilote, dits avec les phrases de l'Analyse.
 */

export function organizerBriefContext(session: Session): OrganizerBriefContext {
  const client = createDataClient(session.accessToken);
  return {
    repositories: {
      organizerBriefs: organizerBriefRepository({ client }),
      identity: identityRepository({ client }),
    },
    actor: { userId: session.userId },
  };
}

/** Le lien partagé : sans session, avec la clé publique seulement. */
export function sharedOrganizerBriefContext(): SharedOrganizerBriefContext {
  const env = publicEnv();
  return {
    repositories: {
      organizerBriefs: organizerBriefRepository({
        client: createServerClient({
          url: env.NEXT_PUBLIC_SUPABASE_URL,
          publishableKey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        }),
      }),
    },
  };
}

/** L'édition choisie suit le lien, comme dans Ma course (05_ROUTES §12.1). */
export function briefPath(organizationId: string, eventSlug?: string, year?: number): string {
  return courseHref(organizationId, 'brief', { event: eventSlug, year }, 'brief');
}

// ------------------------------------------------------------
// Mise en forme
// ------------------------------------------------------------

export type BriefSectionKey =
  'course' | 'participants' | 'questions' | 'intelligence' | 'conditions' | 'changes' | 'community';

export interface BriefSection {
  readonly key: BriefSectionKey;
  readonly title: string;
  readonly lines: readonly string[];
}

export interface BriefPresentation {
  /** « J-12 », « Jour J », « Course passée ». */
  readonly stage: string;
  /** Les derniers jours avant le départ : à lire avec attention. */
  readonly urgent: string | null;
  /** Les conclusions, avant les détails (AC-BRIEF-02) ; trois au plus. */
  readonly takeaways: readonly string[];
  readonly sections: readonly BriefSection[];
}

const FACT_LABELS: Readonly<Record<string, string>> = {
  general: 'Informations générales',
  start: 'Départ',
  bib: 'Dossards',
  course: 'Parcours',
  gpx: 'Trace GPX',
  aid: 'Ravitaillements',
  cutoff: 'Barrières horaires',
  equipment: 'Matériel obligatoire',
  assistance: 'Assistance',
  bag: 'Sacs',
  transport: 'Transport',
  safety: 'Sécurité',
  withdrawal: 'Abandon',
  rules: 'Règlement',
  contact: 'Contact',
  weather: 'Météo',
  other: 'Autres informations',
};

const COMMUNITY_LABELS: Readonly<Record<string, string>> = {
  other: 'Questions',
  preparation: 'Préparation',
  race: 'Parcours',
  logistics: 'Logistique',
  equipment_nutrition: 'Matériel & nutrition',
  assistance: 'Assistance',
  review: 'Retours de course',
};

const INFO_LABELS = {
  cutoffs: 'barrières horaires',
  aidStations: 'ravitaillements',
  equipment: 'matériel obligatoire',
} as const;

type InfoKey = keyof typeof INFO_LABELS;
const INFO_KEYS = Object.keys(INFO_LABELS) as InfoKey[];

function plural(count: number, one: string, many: string): string {
  return `${String(count)} ${count <= 1 ? one : many}`;
}

function list(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} et ${items[items.length - 1] ?? ''}`;
}

/** Le jour calendaire d'un instant, dans un fuseau : `YYYY-MM-DD`. */
function dayIn(instant: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(instant);
}

/** Jours calendaires jusqu'au premier départ, dans le fuseau de la course. */
export function daysToStart(content: OrganizerBriefContent, now: Date): number | null {
  if (content.firstStartAt === null) return null;
  const start = Date.parse(`${dayIn(new Date(content.firstStartAt), content.timezone)}T00:00:00Z`);
  const today = Date.parse(`${dayIn(now, content.timezone)}T00:00:00Z`);
  return Math.round((start - today) / 86_400_000);
}

function stageOf(days: number | null): string {
  if (days === null) return 'Sans date';
  if (days > 0) return `J-${String(days)}`;
  return days === 0 ? 'Jour J' : 'Course passée';
}

function shortDay(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone }).format(
    new Date(instant),
  );
}

/** « 2 octobre » : sans abréviation, pour finir une phrase. */
function longDay(instant: string, timeZone: string): string {
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', timeZone }).format(
    new Date(instant),
  );
}

function missingInfo(race: OrganizerBriefContent['races'][number]): InfoKey[] {
  return INFO_KEYS.filter((key) => !race.info[key]);
}

function courseLines(content: OrganizerBriefContent): string[] {
  return content.races.map((race) => {
    const missing = missingInfo(race);
    const pending = [
      race.conflicts === 0 ? null : plural(race.conflicts, 'contradiction', 'contradictions'),
      race.toCheck === 0
        ? null
        : plural(race.toCheck, 'information à vérifier', 'informations à vérifier'),
    ].filter((part) => part !== null);
    const state =
      missing.length === 0
        ? 'informations principales publiées'
        : `à compléter — ${list(missing.map((key) => INFO_LABELS[key]))}`;
    const notices =
      race.activeNotices === 0
        ? null
        : plural(race.activeNotices, 'avis officiel en cours', 'avis officiels en cours');
    return [`${race.name} : ${state}`, ...pending, ...(notices === null ? [] : [notices])].join(
      ' · ',
    );
  });
}

function participantLines(content: OrganizerBriefContent): string[] {
  return content.races.map((race) => {
    if (race.registered === 0) return `${race.name} : aucun inscrit importé.`;
    const waves = race.waves === 0 ? '' : `, ${plural(race.waves, 'vague', 'vagues')} de départ`;
    const activation =
      race.activated === 0
        ? 'aucun n’a encore activé PLUKA'
        : `${String(race.activated)} ${race.activated === 1 ? 'a activé' : 'ont activé'} PLUKA`;
    return `${race.name} : ${plural(race.registered, 'inscrit', 'inscrits')}, ${activation}${waves}.`;
  });
}

function changeLines(content: OrganizerBriefContent): string[] {
  return content.changes.map((change) => {
    const day = shortDay(change.at, content.timezone);
    return change.kind === 'fact'
      ? `${day} · ${change.raceName} · Mise à jour : ${FACT_LABELS[change.category] ?? 'Information'}`
      : `${day} · ${change.raceName} · Avis${change.severity === 'info' ? '' : ' important'} : ${change.title}`;
  });
}

function communityLines(community: NonNullable<OrganizerBriefContent['community']>): string[] {
  if (community.topics === 0) return ['Aucun sujet dans la Communauté pour l’instant.'];
  return [
    `${plural(community.topics, 'sujet', 'sujets')} dans la Communauté, dont ${String(community.topicsThisWeek)} cette semaine.`,
    ...(community.topCategory === null
      ? []
      : [`Catégorie la plus active : ${COMMUNITY_LABELS[community.topCategory] ?? 'Questions'}.`]),
  ];
}

export interface BriefOptions {
  readonly communityEnabled: boolean;
  /** Flag `race_intelligence` : peloton, flux et barrières des épreuves pilotes. */
  readonly intelligenceEnabled: boolean;
  /** Flag `weather_b2b_exposure` : les nuits, dans la fenêtre J-14. */
  readonly weatherEnabled: boolean;
  /** Flag `weather_b2b_segment_exposure` (§88) : les nuits entre deux points, en plus. */
  readonly weatherSegmentsEnabled?: boolean;
}

type Race = OrganizerBriefContent['races'][number];
type Night = OrganizerBriefIntelligence['weather'][number];

/** Les épreuves dont l'analyse se lit, flag allumé. */
function analysedRaces(
  content: OrganizerBriefContent,
  options: BriefOptions,
): { race: Race; intelligence: OrganizerBriefIntelligence }[] {
  if (!options.intelligenceEnabled) return [];
  return content.races.flatMap((race) =>
    race.intelligence === null || race.intelligence === undefined
      ? []
      : [{ race, intelligence: race.intelligence }],
  );
}

/** Le nom de l'épreuve en tête, quand l'édition en compte plusieurs. */
function prefixOf(content: OrganizerBriefContent, race: Race): string {
  return content.races.length > 1 ? `${race.name} — ` : '';
}

/** Les phrases de l'Analyse, dans l'ordre du moteur (§103). */
function observationLines(
  content: OrganizerBriefContent,
  options: BriefOptions,
  attention: 'know' | 'verify',
): string[] {
  return analysedRaces(content, options).flatMap(({ race, intelligence }) =>
    intelligence.observations
      .filter(
        (observation) =>
          observation.attention === attention &&
          (options.weatherEnabled || observation.code !== 'weather_exposure'),
      )
      .flatMap((observation) => {
        const text = sentenceOf(observation, intelligence, content.timezone, race.startAt);
        return text === null ? [] : [`${prefixOf(content, race)}${text}`];
      }),
  );
}

/** Les trois plus forts pics, dans l'ordre du parcours : les principaux flux (§27.1). */
const MAIN_FLOWS = 3;

function intelligenceLines(content: OrganizerBriefContent, options: BriefOptions): string[] {
  return analysedRaces(content, options).flatMap(({ race, intelligence }) => {
    const prefix = prefixOf(content, race);
    const at = (iso: string) => clockOf(iso, content.timezone, race.startAt);
    const lines: string[] = [];

    const coverage =
      intelligence.coveragePct === null || intelligence.participantCount === null
        ? ''
        : ` : ${percentOf(intelligence.coveragePct)} des ${String(intelligence.participantCount)} participants disposent d’un signal exploitable${intelligence.coverageLabel === null ? '' : ` (couverture ${COVERAGE_LABELS[intelligence.coverageLabel].toLowerCase()})`}`;
    lines.push(
      `${prefix}Prévision PLUKA${intelligence.mode === 'beta' ? ' · version bêta' : ''} du ${updatedOf(intelligence.completedAt, content.timezone)}${coverage}.`,
    );

    const peloton = intelligence.peloton;
    if (peloton !== null && peloton.dispersionLabel !== null && peloton.basis !== null) {
      lines.push(
        `${prefix}Peloton ${DISPERSION_LABELS[peloton.dispersionLabel].toLowerCase()}, d’après ${BASIS_LABELS[peloton.basis]} de ${String(peloton.usableCount)} participants.`,
      );
    }

    const main = new Set(
      [...intelligence.flows]
        .sort((left, right) => right.summary.peakExpectedCount - left.summary.peakExpectedCount)
        .slice(0, MAIN_FLOWS)
        .map((flow) => flow.raceWaypointId),
    );
    for (const flow of intelligence.flows.filter((item) => main.has(item.raceWaypointId))) {
      const { summary } = flow;
      lines.push(
        `${prefix}${flow.name} : cœur du peloton ${at(summary.coreStartAt)} – ${at(summary.coreEndAt)}, pic attendu ${at(summary.peakStart)} – ${at(summary.peakEnd)} (${String(summary.peakLower)} à ${String(summary.peakUpper)} passages).`,
      );
    }

    for (const observation of intelligence.observations) {
      if (observation.code === 'waypoint_peak' || observation.code === 'weather_exposure') continue;
      const text = sentenceOf(observation, intelligence, content.timezone, race.startAt);
      if (text !== null) lines.push(`${prefix}${text}`);
    }
    return lines;
  });
}

/** Les nuits (RI15), avec leurs faits et leur âge ; jamais une décision (RI30). */
function conditionLines(content: OrganizerBriefContent, options: BriefOptions): string[] {
  if (!options.weatherEnabled) return [];
  const lines = analysedRaces(content, options).flatMap(({ race, intelligence }) => {
    const at = (iso: string) => clockOf(iso, content.timezone, race.startAt);
    const prefix = prefixOf(content, race);
    const factsOf = (summary: Night['summary']) => {
      const facts = weatherFactsOf(summary);
      return facts.length === 0 ? '' : ` ${facts.join(' · ')}.`;
    };
    const points = intelligence.weather.map((exposure) => {
      const forecast =
        exposure.providerUpdatedAt === null
          ? ''
          : ` Prévision du ${longDay(exposure.providerUpdatedAt, content.timezone)}.`;
      return `${prefix}Nuit à ${exposure.name}, ${at(exposure.startDatetime)} – ${at(exposure.endDatetime)} : ${exposureShare(exposure)}, ${exposureRange(exposure)}.${factsOf(exposure.summary)}${forecast}`;
    });
    // §87, §88 : après les points, dans l'ordre du parcours ; les faits des deux bouts.
    const segments =
      options.weatherSegmentsEnabled === true
        ? intelligence.weatherSegments.map((exposure) => {
            const forecast =
              exposure.providerUpdatedAt === null
                ? ''
                : ` Prévision aux deux points du ${longDay(exposure.providerUpdatedAt, content.timezone)}.`;
            return `${prefix}Nuit entre ${exposure.fromName} et ${exposure.toName}, ${at(exposure.startDatetime)} – ${at(exposure.endDatetime)} : ${exposureShare(exposure)} sur ce tronçon à un moment de la nuit, ${exposureRange(exposure)}.${factsOf(exposure.summary)}${forecast}`;
          })
        : [];
    return [...points, ...segments];
  });
  return lines.length === 0
    ? []
    : [...lines, 'Une information : la décision reste celle de l’organisation.'];
}

/**
 * Sujets participants (0141) — §27.1, §34. Les thèmes les plus demandés, puis
 * ceux restés sans information publiée. Le ton de §34.3 : un constat.
 */
function questionLines(content: OrganizerBriefContent): string[] {
  const label = (theme: string) => FACT_LABELS[theme] ?? 'Autres informations';
  return content.races.flatMap((race) => {
    const questions = race.questions;
    if (questions === null || questions === undefined) return [];
    const prefix = prefixOf(content, race);
    return [
      ...(questions.themes.length === 0
        ? []
        : [
            `${prefix}Sujets les plus demandés à PLUKA ces 7 derniers jours : ${list(questions.themes.map((item) => `${label(item.theme)} (${plural(item.participantCount, 'participant', 'participants')})`))}.`,
          ]),
      ...questions.missing.map(
        (item) =>
          `${prefix}${label(item.theme)} : ${plural(item.participantCount, 'participant n’a', 'participants n’ont')} pas trouvé de réponse publiée.`,
      ),
    ];
  });
}

/** Les sujets participants critiques entrent dans « À retenir » à J-3 (§27.2). */
const CRITICAL_QUESTIONS_FROM_DAYS = 3;

/** Le peloton et les flux prennent le pas à partir de J-30 (§27.2). */
const INTELLIGENCE_FROM_DAYS = 30;

function takeawaysOf(
  content: OrganizerBriefContent,
  days: number | null,
  options: BriefOptions,
): string[] {
  const conflicts = content.races.reduce((sum, race) => sum + race.conflicts, 0);
  const registered = content.races.reduce((sum, race) => sum + race.registered, 0);
  const activated = content.races.reduce((sum, race) => sum + race.activated, 0);
  const missing = INFO_KEYS.map((key) => ({
    key,
    races: content.races.filter((race) => !race.info[key]).length,
  })).filter((entry) => entry.races > 0);
  const analysed = days !== null && days <= INTELLIGENCE_FROM_DAYS;
  const unanswered = [
    ...new Set(
      content.races.flatMap((race) => race.questions?.missing ?? []).map((item) => item.theme),
    ),
  ];
  const critical =
    days !== null && days >= 0 && days <= CRITICAL_QUESTIONS_FROM_DAYS && unanswered.length > 0;

  const lines = [
    conflicts === 0
      ? null
      : `${plural(conflicts, 'contradiction reste', 'contradictions restent')} à trancher dans les informations de course.`,
    critical
      ? `Des participants ne trouvent pas de réponse publiée sur : ${list(unanswered.map((theme) => (FACT_LABELS[theme] ?? 'Autres informations').toLowerCase()))}.`
      : null,
    ...(analysed ? observationLines(content, options, 'verify') : []),
    missing.length === 0
      ? null
      : `À compléter : ${list(missing.map((entry) => `${INFO_LABELS[entry.key]} (${plural(entry.races, 'épreuve', 'épreuves')})`))}.`,
    ...(analysed ? observationLines(content, options, 'know') : []),
    registered === 0
      ? null
      : `${String(activated)} ${activated <= 1 ? 'participant a' : 'participants ont'} activé PLUKA, sur ${plural(registered, 'inscrit', 'inscrits')}.`,
    content.changes.length === 0
      ? null
      : `${plural(content.changes.length, 'changement officiel', 'changements officiels')} ces 14 derniers jours.`,
  ];
  return lines.filter((line) => line !== null).slice(0, 3);
}

export function briefPresentation(
  content: OrganizerBriefContent,
  now: Date,
  options: BriefOptions,
): BriefPresentation {
  const days = daysToStart(content, now);
  const sections: BriefSection[] = [
    { key: 'course', title: 'Course', lines: courseLines(content) },
    { key: 'participants', title: 'Participants', lines: participantLines(content) },
  ];
  const questions = questionLines(content);
  if (questions.length > 0) {
    sections.push({ key: 'questions', title: 'Sujets participants', lines: questions });
  }
  const intelligence = intelligenceLines(content, options);
  if (intelligence.length > 0) {
    sections.push({ key: 'intelligence', title: 'Peloton et passages', lines: intelligence });
  }
  const conditions = conditionLines(content, options);
  if (conditions.length > 0) {
    sections.push({ key: 'conditions', title: 'Conditions', lines: conditions });
  }
  if (content.changes.length > 0) {
    sections.push({ key: 'changes', title: 'Changements récents', lines: changeLines(content) });
  }
  if (options.communityEnabled && content.community !== null) {
    sections.push({
      key: 'community',
      title: 'Communauté',
      lines: communityLines(content.community),
    });
  }

  return {
    stage: stageOf(days),
    urgent:
      days !== null && days >= 0 && days <= 3
        ? days === 0
          ? 'Jour de course : les changements récents méritent une lecture attentive.'
          : `À J-${String(days)}, les changements récents méritent une lecture attentive.`
        : null,
    takeaways: takeawaysOf(content, days, options),
    sections,
  };
}

/** « Mis à jour le 5 déc. à 11:29 », dans le fuseau de la course. */
export function updatedLine(generatedAt: string, timeZone: string): string {
  const instant = new Date(generatedAt);
  const day = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone }).format(
    instant,
  );
  const time = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }).format(instant);
  return `Mis à jour le ${day} à ${time}`;
}
