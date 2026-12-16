import type { AdminAuditEntryRecord } from '@pluka/db';

import { AUDIT_FAMILIES, auditActionLabel, auditActor } from '@/lib/audit-label';

/**
 * L'activité récente de la Vue d'ensemble, lue dans le journal (§104).
 *
 * Trois règles de lecture, et rien d'inventé :
 * - les lignes se rangent par jour, heure de Paris ;
 * - un même geste répété d'affilée par la même personne tient en une ligne,
 *   avec son nombre (« a validé une fiche nutrition ×12 ») ;
 * - une ligne mène à l'objet quand l'admin a une fiche pour lui.
 */

const TIME_ZONE = 'Europe/Paris';

const DAY_KEY = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });
const DAY_LABEL = new Intl.DateTimeFormat('fr-FR', {
  timeZone: TIME_ZONE,
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});
const TIME = new Intl.DateTimeFormat('fr-FR', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});

/** Les fiches de l'admin, par table journalisée. Une table absente n'a pas de lien. */
const ENTITY_PAGES: Readonly<Record<string, string>> = {
  nutrition_products: '/produits',
  organizations: '/organisations',
  events: '/evenements',
  users: '/utilisateurs',
};

export interface ActivityRow {
  readonly key: string;
  /** « 17:38 » ; pour un groupe, l'heure du geste le plus récent. */
  readonly time: string;
  readonly actor: string;
  readonly label: string;
  /** Nombre de gestes identiques d'affilée ; 1 pour une ligne simple. */
  readonly count: number;
  readonly family: string | null;
  readonly context: string | null;
  readonly href: string | null;
}

export interface ActivityDay {
  readonly key: string;
  readonly label: string;
  readonly rows: readonly ActivityRow[];
}

export function familyLabel(action: string): string | null {
  const prefix = action.split('.')[0] ?? '';
  const family = AUDIT_FAMILIES.find((candidate) =>
    (candidate.prefixes as readonly string[]).includes(prefix),
  );
  return family?.label ?? null;
}

function hrefOf(entry: AdminAuditEntryRecord): string | null {
  const page = ENTITY_PAGES[entry.entityTable];
  return page === undefined || entry.entityId === null ? null : `${page}/${entry.entityId}`;
}

function dayLabel(dayKey: string, todayKey: string, yesterdayKey: string): string {
  if (dayKey === todayKey) return 'Aujourd’hui';
  if (dayKey === yesterdayKey) return 'Hier';
  const label = DAY_LABEL.format(new Date(`${dayKey}T12:00:00Z`));
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/**
 * Les entrées, la plus récente d'abord, rangées par jour puis regroupées.
 * `now` est passé : le rendu dit « Aujourd'hui » d'après l'heure du serveur.
 */
export function activityDays(
  entries: readonly AdminAuditEntryRecord[],
  now: Date,
  maxRows: number,
): readonly ActivityDay[] {
  const todayKey = DAY_KEY.format(now);
  const yesterdayKey = DAY_KEY.format(new Date(now.getTime() - 24 * 3600 * 1000));

  const days: { key: string; label: string; rows: ActivityRow[] }[] = [];
  let shown = 0;
  let last: { entry: AdminAuditEntryRecord; day: string } | null = null;

  for (const entry of entries) {
    const at = new Date(entry.createdAt);
    const dayKey = DAY_KEY.format(at);
    const day = days.at(-1);

    // Même jour, même auteur, même geste d'affilée : on compte au lieu de répéter.
    if (
      last !== null &&
      day !== undefined &&
      last.day === dayKey &&
      last.entry.action === entry.action &&
      last.entry.actorEmail === entry.actorEmail
    ) {
      const previous = day.rows.at(-1);
      if (previous !== undefined) {
        day.rows[day.rows.length - 1] = {
          ...previous,
          count: previous.count + 1,
          // Plusieurs objets : la ligne ne mène plus à un seul.
          href: previous.href === hrefOf(entry) ? previous.href : null,
        };
        last = { entry, day: dayKey };
        continue;
      }
    }

    if (shown >= maxRows) break;

    const row: ActivityRow = {
      key: String(entry.entryId),
      time: TIME.format(at),
      actor: auditActor(entry.actorEmail),
      label: auditActionLabel(entry.action),
      count: 1,
      family: familyLabel(entry.action),
      context: entry.organizationName,
      href: hrefOf(entry),
    };

    if (day?.key === dayKey) {
      day.rows.push(row);
    } else {
      days.push({ key: dayKey, label: dayLabel(dayKey, todayKey, yesterdayKey), rows: [row] });
    }
    shown += 1;
    last = { entry, day: dayKey };
  }

  return days;
}
