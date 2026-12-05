import {
  getRaceAdministration,
  getRaceIntelligenceBacktestInput,
  listRaceIntelligenceBacktests,
  type RaceIntelligenceBacktest,
  type RaceIntelligenceBacktestInput,
} from '@pluka/domain';
import { MicroLabel } from '@pluka/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { deleteRaceIntelligenceBacktestAction } from '@/app/console-actions';
import { ConsoleAction, ConsoleNotice } from '@/components/console-action';
import {
  raceIntelligenceContext,
  raceIntelligenceEnabled,
  redirectOnDomainError,
  requireAdminContext,
} from '@/lib/admin';
import { consoleNotice, type ConsoleNoticeParams } from '@/lib/console-notice';
import { dateTime } from '@/lib/format';
import { requireSession } from '@/lib/session';

import { BacktestForm } from './backtest-form';

/**
 * Backtest pilote de Race Intelligence — RACE_INTELLIGENCE §120 à §123,
 * §195.5 (RI17) ; migration 0137.
 *
 * Après la course, la dernière prévision calculée avant le départ face aux
 * passages réels. L'écran montre les mesures de §122 et §123 sans les juger :
 * les seuils d'acceptation sont une décision de calibration (RI18, §127.6).
 * Réservé à l'équipe PLUKA ; l'organisation n'en voit rien.
 */
export default async function BacktestPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly raceId: string }>;
  readonly searchParams: Promise<ConsoleNoticeParams>;
}) {
  if (!raceIntelligenceEnabled()) notFound();
  const [{ raceId }, query] = await Promise.all([params, searchParams]);
  const returnTo = `/courses/${raceId}/backtest`;

  const adminContext = await requireAdminContext(returnTo);
  const { race } = await getRaceAdministration(adminContext, { raceId }).catch(
    redirectOnDomainError,
  );
  const context = raceIntelligenceContext(await requireSession(returnTo));
  const [input, backtests] = await Promise.all([
    getRaceIntelligenceBacktestInput(context, { raceId }).catch(redirectOnDomainError),
    listRaceIntelligenceBacktests(context, { raceId }).catch(redirectOnDomainError),
  ]);
  const names = new Map(input.waypoints.map((waypoint) => [waypoint.id, waypoint.name]));
  const started = Date.parse(input.startDatetime) <= Date.now();

  return (
    <main className="ad-backtest">
      <Link href={`/courses/${raceId}`} className="pk-link">
        {race.name}
      </Link>
      <MicroLabel>Analyse bêta · backtest</MicroLabel>
      <h1 className="pk-h1">Prévision face aux passages réels</h1>
      <p className="pk-body ad-backtest-lede">
        La dernière analyse terminée avant le départ, comparée aux temps de passage que PLUKA a le
        droit d’utiliser. Les mesures servent la calibration ; leurs seuils d’acceptation restent à
        décider.
      </p>
      <ConsoleNotice notice={consoleNotice(query)} />

      <section className="ad-org-panel" aria-labelledby="forecast-title">
        <h2 id="forecast-title" className="ad-org-panel-title">
          Prévision comparée
        </h2>
        {input.run === null ? (
          <p className="ad-org-panel-lede">
            Aucune analyse n’a été terminée avant le départ : il n’y a rien à comparer.
          </p>
        ) : (
          <p className="ad-org-panel-lede">
            Analyse du {dateTime(input.run.completedAt)} · {input.run.algorithmVersion} ·{' '}
            {input.run.configVersion} · {input.run.flows.length} points prévus,{' '}
            {input.run.cutoffs.length} barrières.
          </p>
        )}
        {input.run === null ? null : started ? (
          <BacktestForm raceId={raceId} />
        ) : (
          <p className="ad-org-panel-lede">
            La course n’est pas encore partie : le backtest s’ouvre après le départ.
          </p>
        )}
      </section>

      {backtests.length === 0 ? null : (
        <section aria-labelledby="reports-title" className="ad-backtest-reports">
          <h2 id="reports-title" className="pk-h3">
            Rapports
          </h2>
          {backtests.map((backtest) => (
            <BacktestReport
              key={backtest.id}
              raceId={raceId}
              backtest={backtest}
              names={names}
              input={input}
            />
          ))}
        </section>
      )}
    </main>
  );
}

function signed(value: number, unit: string): string {
  return `${value > 0 ? '+' : ''}${value.toLocaleString('fr-FR')}${unit}`;
}

function measure(value: number | null, unit: string): string {
  return value === null ? '—' : `${value.toLocaleString('fr-FR')}${unit}`;
}

function BacktestReport({
  raceId,
  backtest,
  names,
  input,
}: {
  readonly raceId: string;
  readonly backtest: RaceIntelligenceBacktest;
  readonly names: ReadonlyMap<string, string>;
  readonly input: RaceIntelligenceBacktestInput;
}) {
  const { report } = backtest;
  const cutoffPoint = new Map(
    (input.run?.cutoffs ?? []).map((cutoff) => [cutoff.raceCutoffId, cutoff.raceWaypointId]),
  );
  return (
    <article className="ad-org-panel" aria-labelledby={`report-${backtest.id}`}>
      <h3 id={`report-${backtest.id}`} className="ad-org-panel-title">
        {backtest.sourceLabel}
      </h3>
      <p className="ad-org-panel-lede">
        Importé le {dateTime(backtest.createdAt)} · {backtest.rowCount} lignes ·{' '}
        {report.matchedWaypointCount} colonnes de points reconnues
        {report.skippedCellCount === 0
          ? ''
          : ` · ${String(report.skippedCellCount)} cellules sans temps ignorées`}{' '}
        · prévision du {dateTime(backtest.runCompletedAt)} ({backtest.configVersion}) ·{' '}
        {backtest.version}
      </p>

      <dl className="ad-backtest-summary">
        <dt>Écart moyen du pic</dt>
        <dd>{measure(report.summary.meanAbsolutePeakErrorMinutes, ' min')}</dd>
        <dt>Distance moyenne des formes</dt>
        <dd>{measure(report.summary.meanEmdMinutes, ' min')}</dd>
        <dt>Tranches dans la plage modèle</dt>
        <dd>{measure(report.summary.meanRangeCoveragePct, ' %')}</dd>
        <dt>Plus grand écart moyen aux barrières</dt>
        <dd>{measure(report.summary.meanMaxCutoffErrorPct, ' pts')}</dd>
      </dl>

      <table className="ad-grid-table">
        <caption>Passages, point par point (tranches de 30 min)</caption>
        <thead>
          <tr>
            <th scope="col">Point</th>
            <th scope="col">Prévus / réels</th>
            <th scope="col">Pic prévu − réel</th>
            <th scope="col">Volume du pic</th>
            <th scope="col">Distance des formes</th>
            <th scope="col">Écart moyen par tranche</th>
            <th scope="col">Dans la plage</th>
          </tr>
        </thead>
        <tbody>
          {report.flows.map((flow) => (
            <tr key={flow.raceWaypointId}>
              <th scope="row">{names.get(flow.raceWaypointId) ?? 'Point retiré'}</th>
              <td>
                {flow.forecastCount} / {flow.actualCount}
              </td>
              <td>{signed(flow.peakErrorMinutes, ' min')}</td>
              <td>{signed(flow.peakVolumeError, '')}</td>
              <td>{measure(flow.emdMinutes, ' min')}</td>
              <td>{measure(flow.maeCount, '')}</td>
              <td>{measure(flow.rangeCoveragePct, ' %')}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {report.cutoffs.length === 0 ? null : (
        <table className="ad-grid-table">
          <caption>Marges aux barrières, part des passages observés (prévu → réel)</caption>
          <thead>
            <tr>
              <th scope="col">Barrière</th>
              <th scope="col">Plus de 60 min</th>
              <th scope="col">30 à 60 min</th>
              <th scope="col">0 à 30 min</th>
              <th scope="col">Au-delà</th>
              <th scope="col">Plus grand écart</th>
            </tr>
          </thead>
          <tbody>
            {report.cutoffs.map((cutoff) => (
              <tr key={cutoff.raceCutoffId}>
                <th scope="row">
                  {names.get(cutoffPoint.get(cutoff.raceCutoffId) ?? '') ?? 'Barrière'} (
                  {cutoff.actualCount})
                </th>
                {(['comfortable', 'watch', 'critical', 'beyond'] as const).map((key) => (
                  <td key={key}>
                    {cutoff.forecastPct[key].toLocaleString('fr-FR')} →{' '}
                    {cutoff.actualPct[key].toLocaleString('fr-FR')} %
                  </td>
                ))}
                <td>{measure(cutoff.maxAbsoluteErrorPct, ' pts')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <ConsoleAction
        action={deleteRaceIntelligenceBacktestAction}
        fields={{ raceId, backtestId: backtest.id }}
        label="Retirer ce rapport"
        variant="secondary"
        confirm="Le rapport et ses passages agrégés seront supprimés. Le journal garde la trace du retrait."
      />
    </article>
  );
}
