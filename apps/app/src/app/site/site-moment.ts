import type { PublicEventSite } from '@pluka/domain';

import { safeHttpUrl } from '@/app/site/format';
import { siteMoment, siteSteps, type SiteCalendar } from '@/app/site/moment';
import { appRaceUrl } from '@/lib/event-site';

/**
 * Le calendrier d'un site, lu dans sa charge publique, et le moment qui en
 * découle. Partagé par le layout (bouton de l'en-tête) et l'accueil (état des
 * inscriptions, frise des échéances) : ils disent la même chose.
 */
export function siteCalendar(site: PublicEventSite): SiteCalendar | null {
  if (site.edition === null) return null;

  const starts = [...site.races].sort(
    (left, right) => Date.parse(left.startDatetime) - Date.parse(right.startDatetime),
  );
  const first = starts[0] ?? null;

  return {
    year: site.edition.year,
    startDate: site.edition.startDate,
    endDate: site.edition.endDate,
    registrationUrl: safeHttpUrl(site.edition.registrationUrl),
    registrationOpensAt: site.edition.registrationOpensAt,
    registrationClosesAt: site.edition.registrationClosesAt,
    bibPickupStartsAt: site.edition.bibPickupStartsAt,
    firstStartAt: first?.startDatetime ?? null,
    timezone: first?.timezone ?? 'Europe/Paris',
  };
}

/** Où préparer sa course : la fiche dans l'app pour une épreuve seule, la liste sinon. */
export function prepareHref(site: PublicEventSite): string | null {
  if (site.races.length === 0) return null;
  const only = site.races.length === 1 ? site.races[0] : undefined;
  return only === undefined ? '/#epreuves' : appRaceUrl(site, only.slug);
}

export function momentOf(site: PublicEventSite, hasGuide: boolean, now: Date = new Date()) {
  const calendar = siteCalendar(site);
  if (calendar === null) return null;

  const links = {
    resultsUrl: safeHttpUrl(site.links.results),
    prepareHref: prepareHref(site),
    hasGuide,
  };
  return {
    calendar,
    moment: siteMoment(calendar, links, now.toISOString()),
    steps: siteSteps(calendar, now.toISOString()),
  };
}
