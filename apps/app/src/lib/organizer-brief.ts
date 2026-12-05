import { identityRepository, organizerBriefRepository } from '@pluka/db';
import { createServerClient } from '@pluka/db/server';
import type {
  OrganizerBriefContent,
  OrganizerBriefContext,
  SharedOrganizerBriefContext,
} from '@pluka/domain';

import { publicEnv } from '@/lib/env';
import type { Session } from '@/lib/session';
import { createDataClient } from '@/lib/supabase/data';

/**
 * Brief organisateur — 00_PRODUCT_SPEC §27 ; 06_DESIGN_SYSTEM §126 ;
 * ACCEPTANCE §36 ; migration 0131 ; décisions du 2026-12-05.
 *
 * Le contexte du domaine, et la mise en forme du Brief : l'échéance, ce qu'il
 * faut retenir d'abord (AC-BRIEF-02), puis une section par sujet. La même
 * mise en forme sert l'organisation et le lien partagé. Rien n'est calculé
 * ici qui ne soit déjà dans le contenu agrégé : ni peloton, ni flux, ni
 * Conditions tant que le moteur n'existe pas.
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

export function briefPath(organizationId: string, eventSlug?: string): string {
  const base = `/org/${organizationId}/brief`;
  return eventSlug === undefined ? base : `${base}?evenement=${encodeURIComponent(eventSlug)}`;
}

// ------------------------------------------------------------
// Mise en forme
// ------------------------------------------------------------

export type BriefSectionKey = 'course' | 'participants' | 'changes' | 'community';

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

function takeawaysOf(content: OrganizerBriefContent): string[] {
  const conflicts = content.races.reduce((sum, race) => sum + race.conflicts, 0);
  const registered = content.races.reduce((sum, race) => sum + race.registered, 0);
  const activated = content.races.reduce((sum, race) => sum + race.activated, 0);
  const missing = INFO_KEYS.map((key) => ({
    key,
    races: content.races.filter((race) => !race.info[key]).length,
  })).filter((entry) => entry.races > 0);

  const lines = [
    conflicts === 0
      ? null
      : `${plural(conflicts, 'contradiction reste', 'contradictions restent')} à trancher dans les informations de course.`,
    missing.length === 0
      ? null
      : `À compléter : ${list(missing.map((entry) => `${INFO_LABELS[entry.key]} (${plural(entry.races, 'épreuve', 'épreuves')})`))}.`,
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
  options: { readonly communityEnabled: boolean },
): BriefPresentation {
  const days = daysToStart(content, now);
  const sections: BriefSection[] = [
    { key: 'course', title: 'Course', lines: courseLines(content) },
    { key: 'participants', title: 'Participants', lines: participantLines(content) },
  ];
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
    takeaways: takeawaysOf(content),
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
