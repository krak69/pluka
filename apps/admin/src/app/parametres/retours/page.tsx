import {
  getMyStaffRole,
  getRunnerFeedbackReport,
  type FeedbackCount,
  type RunnerFeedbackTotals,
} from '@pluka/domain';
import { DataValue } from '@pluka/ui';

import { AdminEmpty } from '@/components/admin-page';
import { redirectOnReadError, runnerFeedbackContext, staffTeamContext } from '@/lib/admin';
import { civilDay } from '@/lib/format';
import { requireSession } from '@/lib/session';

import { SettingsHeader } from '../tabs';

/**
 * Retours coureurs — 00_PRODUCT_SPEC §23 · migration 0130 · décisions du
 * 2026-12-05.
 *
 * Ce que les coureurs disent après leur course : « Qu'est-ce qui t'a le plus
 * aidé ? », posé dans le bilan, et « Et PLUKA ? », envoyé à part. Sans
 * identité : la base rend la course et la date, jamais le compte. Des
 * totaux, au global et par course, et les mots libres.
 */
export const metadata = { title: 'Retours coureurs' };

const HELPED: Record<string, string> = {
  plan: 'Plan de course',
  equipment: 'Matériel',
  nutrition: 'Nutrition',
  assistance: 'Assistance',
  course_info: 'Infos course',
  community: 'Communauté',
};

const AREAS: Record<string, string> = {
  plan: 'Plan de course',
  nutrition: 'Nutrition',
  assistance: 'Assistance',
  preparation: 'Préparation',
  course_info: 'Infos course',
  community: 'Communauté',
  mobile: 'Usage mobile',
};

function counts(entries: readonly FeedbackCount<string>[], labels: Record<string, string>): string {
  return entries.length === 0
    ? '—'
    : entries.map((entry) => `${labels[entry.value] ?? entry.value} (${entry.count})`).join(' · ');
}

function Totals({ totals }: { readonly totals: RunnerFeedbackTotals }) {
  return (
    <div className="ad-facts">
      <DataValue label="Bilans qui ont répondu" value={totals.responses} />
      <DataValue label="« Et PLUKA ? » envoyés" value={totals.plukaSent} />
      <DataValue label="Oui beaucoup" value={totals.help.a_lot} />
      <DataValue label="Oui un peu" value={totals.help.a_little} />
      <DataValue label="Pas vraiment" value={totals.help.not_really} />
    </div>
  );
}

export default async function RunnerFeedbackPage() {
  const session = await requireSession('/parametres/retours');
  const [report, staffRole] = await Promise.all([
    getRunnerFeedbackReport(runnerFeedbackContext(session)).catch(redirectOnReadError),
    getMyStaffRole(staffTeamContext(session)),
  ]);

  return (
    <main className="ad-page ad-org">
      <SettingsHeader current="/parametres/retours" staffRole={staffRole} />
      <p className="pk-body ad-measure">
        Ce que les coureurs disent de leur préparation après la course : ce qui les a le plus aidés,
        si PLUKA les a aidés et ce qu’il faudrait améliorer. Les réponses sont sans identité : la
        course et la date, jamais le compte.
      </p>

      {report.overall.responses === 0 ? (
        <AdminEmpty icon="FlagCheckered" title="Aucun retour pour l’instant.">
          <p>
            Les coureurs répondent dans leur bilan après-course, puis dans la carte « Et PLUKA ? »
            qui le suit.
          </p>
        </AdminEmpty>
      ) : (
        <>
          <Totals totals={report.overall} />
          <div className="ad-facts">
            <DataValue label="Le plus utile" value={counts(report.overall.helpedMost, HELPED)} />
            <DataValue
              label="À améliorer en priorité"
              value={counts(report.overall.improveAreas, AREAS)}
            />
          </div>

          <h2 className="pk-h2 ad-section-title">Par course</h2>
          <ul className="ad-activity" aria-label="Retours par course, la plus récente en premier">
            {report.races.map((race) => (
              <li
                key={`${race.eventName}-${race.raceName}-${race.raceDay}`}
                className="ad-activity-row"
              >
                <span className="ad-activity-when">{civilDay(race.raceDay)}</span>
                <span className="ad-activity-who">
                  {race.raceName}
                  <span className="ad-sub">
                    {race.eventName} · {race.editionYear}
                  </span>
                </span>
                <span className="ad-activity-what">
                  {race.responses} réponse{race.responses > 1 ? 's' : ''} · aidé : {race.help.a_lot}{' '}
                  beaucoup, {race.help.a_little} un peu, {race.help.not_really} pas vraiment
                  <span className="ad-sub">Le plus utile : {counts(race.helpedMost, HELPED)}</span>
                  <span className="ad-sub">À améliorer : {counts(race.improveAreas, AREAS)}</span>
                </span>
              </li>
            ))}
          </ul>

          <h2 className="pk-h2 ad-section-title">Mots libres</h2>
          {report.comments.length === 0 ? (
            <p className="pk-body ad-muted">Aucun mot libre pour l’instant.</p>
          ) : (
            <ul className="ad-activity" aria-label="Mots libres, le plus récent en premier">
              {report.comments.map((comment, index) => (
                <li key={index} className="ad-activity-row">
                  <span className="ad-activity-when">{civilDay(comment.sentOn)}</span>
                  <span className="ad-activity-who">
                    {comment.raceName}
                    <span className="ad-sub">
                      {comment.eventName} · {comment.editionYear}
                    </span>
                  </span>
                  <blockquote className="ad-quote">{comment.text}</blockquote>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </main>
  );
}
