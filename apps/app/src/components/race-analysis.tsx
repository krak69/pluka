import type { RaceIntelligenceWeatherWindow, ReadyRaceIntelligence } from '@pluka/domain';

import {
  BASIS_LABELS,
  COVERAGE_LABELS,
  DISPERSION_LABELS,
  MARGIN_LABELS,
  SENSITIVITY_LABELS,
  clockOf,
  coverageLines,
  exposureRange,
  opensOnOf,
  pelotonLine,
  percentOf,
  takeawaysOf,
  updatedOf,
  weatherFactsOf,
} from '@/lib/race-intelligence';

/**
 * Une course dans l'Analyse — 00_PRODUCT_SPEC §30 à §32 ; RACE_INTELLIGENCE
 * §103, §173, §174 ; 06_DESIGN_SYSTEM (bandes, hairlines).
 *
 * D'abord les conclusions, puis le détail. Chaque graphique a sa table : la
 * couleur ne porte jamais seule l'information, et tout se lit au clavier.
 */

type Flow = ReadyRaceIntelligence['flows'][number];
type SegmentExposure = ReadyRaceIntelligence['weatherSegments'][number];

/**
 * 05_ROUTES_FLOWS §12.2 : une vue de l'Analyse se partage par une ancre
 * stable de la page, pas par une route. Sans ancre, l'onglet rouvre sur les
 * conclusions ; avec, le lien mène à la section ou au point visé.
 */
export function analysisAnchor(
  kind: 'peloton' | 'passages' | 'barrieres' | 'conditions' | 'passage' | 'barriere',
  id: string,
): string {
  return `${kind}-${id}`;
}

function SectionTitle({ id, children }: { readonly id: string; readonly children: string }) {
  return (
    <h3 className="pk-label">
      <a href={`#${id}`} className="ri-anchor">
        {children}
      </a>
    </h3>
  );
}

export function RaceAnalysisBody({
  raceId,
  analysis,
  timezone,
  raceStart,
  weatherWindow,
  weatherSegments = false,
}: {
  /** Préfixe des ancres : plusieurs courses partagent la page. */
  readonly raceId: string;
  readonly analysis: ReadyRaceIntelligence;
  readonly timezone: string;
  readonly raceStart: string;
  /** Nul : flag `weather_b2b_exposure` coupé, la section n'existe pas. */
  readonly weatherWindow: RaceIntelligenceWeatherWindow | null;
  /** Flag `weather_b2b_segment_exposure` (§88) : la nuit par tronçon. */
  readonly weatherSegments?: boolean;
}) {
  const takeaways = takeawaysOf(analysis, timezone, raceStart);
  const peloton = pelotonLine(analysis);
  const run = analysis.run;

  return (
    <div className="ri-body">
      {takeaways.length === 0 ? null : (
        <section className="ri-section" aria-label="À retenir">
          <h3 className="pk-label">À retenir</h3>
          <ol className="ri-takeaways">
            {takeaways.map((line, index) => (
              <li key={line.key}>
                <span className="ri-index" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span>
                  {line.attention === 'verify' ? (
                    <strong className="ri-verify">À vérifier · </strong>
                  ) : null}
                  {line.text}
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="ri-section" aria-label="Peloton" id={analysisAnchor('peloton', raceId)}>
        <SectionTitle id={analysisAnchor('peloton', raceId)}>Peloton</SectionTitle>
        <dl className="ri-facts">
          <dt>Participants</dt>
          <dd>{String(run.participantCount ?? 0)}</dd>
          <dt>Couverture</dt>
          <dd>
            {run.coverageLabel === null ? 'Non calculée' : COVERAGE_LABELS[run.coverageLabel]}
            {run.coveragePct === null ? null : ` · ${percentOf(run.coveragePct)}`}
          </dd>
          <dt>Dispersion</dt>
          <dd>{peloton ?? 'Pas encore assez de données comparables.'}</dd>
        </dl>
        {analysis.waves.length === 0 ? null : (
          <ul className="ri-waves" aria-label="Vagues de départ">
            {analysis.waves.map((wave) => (
              <li key={wave.startWaveId}>
                <span className="ri-wave-name">{wave.name}</span>
                <span>{String(wave.participantCount)} participants</span>
                <span>
                  {wave.dispersionLabel === null
                    ? 'Dispersion non calculée'
                    : `${DISPERSION_LABELS[wave.dispersionLabel]}${wave.basis === null ? '' : ` (${BASIS_LABELS[wave.basis]})`}`}
                </span>
              </li>
            ))}
          </ul>
        )}
        <details className="ri-drawer">
          <summary>Couverture du modèle</summary>
          {coverageLines(analysis).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </details>
      </section>

      <section
        className="ri-section"
        aria-label="Passages prévus"
        id={analysisAnchor('passages', raceId)}
      >
        <SectionTitle id={analysisAnchor('passages', raceId)}>Passages prévus</SectionTitle>
        {analysis.flows.length === 0 ? (
          <p className="ri-empty">
            Les passages s’afficheront ici dès que l’estimation sera possible.
          </p>
        ) : (
          <ul className="ri-flows">
            {analysis.flows.map((flow) => (
              <FlowItem
                key={flow.raceWaypointId}
                flow={flow}
                timezone={timezone}
                raceStart={raceStart}
              />
            ))}
          </ul>
        )}
      </section>

      {analysis.cutoffs.length === 0 ? null : (
        <section
          className="ri-section"
          aria-label="Barrières horaires"
          id={analysisAnchor('barrieres', raceId)}
        >
          <SectionTitle id={analysisAnchor('barrieres', raceId)}>Barrières horaires</SectionTitle>
          <ul className="ri-cutoffs">
            {analysis.cutoffs.map((cutoff) => (
              <li
                key={cutoff.raceCutoffId}
                id={analysisAnchor('barriere', cutoff.raceCutoffId)}
                className="ri-target"
              >
                <p className="ri-cutoff-head">
                  <a
                    href={`#${analysisAnchor('barriere', cutoff.raceCutoffId)}`}
                    className="ri-point ri-anchor"
                  >
                    {cutoff.waypointName}
                  </a>
                  <span className="ri-mono">
                    {cutoff.basis === 'departure' ? 'Départ avant ' : 'Arrivée avant '}
                    {clockOf(cutoff.cutoffDatetime, timezone, raceStart)}
                  </span>
                  <span className={`ri-sensitivity ri-sensitivity-${cutoff.sensitivity}`}>
                    {SENSITIVITY_LABELS[cutoff.sensitivity]}
                  </span>
                </p>
                <table className="ri-table">
                  <caption>Marge estimée à la barrière, part du peloton</caption>
                  <tbody>
                    {MARGIN_LABELS.map(([key, label]) => (
                      <tr key={key}>
                        <th scope="row">{label}</th>
                        <td>{percentOf(cutoff.marginBuckets[key].expectedPct)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {cutoff.waves.length === 0 ? null : (
                  <p className="ri-note">
                    {cutoff.waves
                      .map(
                        (wave) =>
                          `${wave.name} : ${percentOf(wave.lowMarginPct)} sous 30 min de marge`,
                      )
                      .join(' · ')}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {weatherWindow === null ? null : (
        <WeatherSection
          id={analysisAnchor('conditions', raceId)}
          analysis={analysis}
          window={weatherWindow}
          segments={weatherSegments ? analysis.weatherSegments : []}
          timezone={timezone}
          raceStart={raceStart}
        />
      )}
    </div>
  );
}

/**
 * Conditions — 00_PRODUCT_SPEC §33 ; RACE_INTELLIGENCE §83 à §90 (RI15).
 * Une information pour décider, jamais une décision : aucun bouton, aucune
 * consigne. Les faits de la prévision, sans qualificatif non calibré.
 */
function WeatherSection({
  id,
  analysis,
  window,
  segments,
  timezone,
  raceStart,
}: {
  readonly id: string;
  readonly analysis: ReadyRaceIntelligence;
  readonly window: RaceIntelligenceWeatherWindow;
  readonly segments: readonly SegmentExposure[];
  readonly timezone: string;
  readonly raceStart: string;
}) {
  const at = (iso: string) => clockOf(iso, timezone, raceStart);
  const exposures = analysis.weather;
  const nothing = exposures.length === 0 && segments.length === 0;
  // Sans passages estimés, rien à croiser : la section des flux le dit déjà.
  if (nothing && (window.kind === 'past' || !analysis.run.readiness.flows)) {
    return null;
  }
  return (
    <section className="ri-section" aria-label="Conditions" id={id}>
      <SectionTitle id={id}>Conditions</SectionTitle>
      {nothing ? (
        <p className="ri-empty">
          {window.kind === 'not_yet'
            ? `Les Conditions croisées avec les passages s’afficheront à partir du ${opensOnOf(window.opensOn)}, à J-14. Aucune tendance avant.`
            : 'Dans la prévision actuelle, le peloton ne passe de nuit à aucun point estimé.'}
        </p>
      ) : exposures.length === 0 ? null : (
        <ul className="ri-weather">
          {exposures.map((exposure) => (
            <li key={`${exposure.raceWaypointId}:${exposure.startDatetime}`}>
              <p className="ri-cutoff-head">
                <span className="ri-point">Nuit à {exposure.name}</span>
                <span className="ri-mono">
                  {at(exposure.startDatetime)} – {at(exposure.endDatetime)}
                </span>
              </p>
              <p>
                Environ {percentOf(exposure.expectedExposedPct)} du peloton devrait y passer pendant
                la nuit, {exposureRange(exposure)}.
              </p>
              {exposure.waves.length === 0 ? null : (
                <p className="ri-note">
                  {exposure.waves
                    .map((wave) => `${wave.name} : ${percentOf(wave.expectedExposedPct)}`)
                    .join(' · ')}
                </p>
              )}
              {weatherFactsOf(exposure.summary).length === 0 ? null : (
                <ul className="ri-facts-inline" aria-label="Prévision sur la période">
                  {weatherFactsOf(exposure.summary).map((fact) => (
                    <li key={fact}>{fact}</li>
                  ))}
                </ul>
              )}
              {exposure.providerUpdatedAt === null ? null : (
                <p className="ri-note">
                  Prévision du {updatedOf(exposure.providerUpdatedAt, timezone)}.
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      {segments.length === 0 ? null : (
        <>
          <h4 className="pk-label ri-subhead">Entre deux points</h4>
          <ul className="ri-weather">
            {segments.map((exposure) => (
              <li key={`${exposure.raceSegmentId}:${exposure.startDatetime}`}>
                <p className="ri-cutoff-head">
                  <span className="ri-point">
                    Nuit entre {exposure.fromName} et {exposure.toName}
                  </span>
                  <span className="ri-mono">
                    {at(exposure.startDatetime)} – {at(exposure.endDatetime)}
                  </span>
                </p>
                <p>
                  Environ {percentOf(exposure.expectedExposedPct)} du peloton devrait être sur ce
                  tronçon à un moment de la nuit, {exposureRange(exposure)}.
                </p>
                {exposure.waves.length === 0 ? null : (
                  <p className="ri-note">
                    {exposure.waves
                      .map((wave) => `${wave.name} : ${percentOf(wave.expectedExposedPct)}`)
                      .join(' · ')}
                  </p>
                )}
                {weatherFactsOf(exposure.summary).length === 0 ? null : (
                  <ul className="ri-facts-inline" aria-label="Prévision aux deux points du tronçon">
                    {weatherFactsOf(exposure.summary).map((fact) => (
                      <li key={fact}>{fact}</li>
                    ))}
                  </ul>
                )}
                {exposure.providerUpdatedAt === null ? null : (
                  <p className="ri-note">
                    Prévision aux deux points du {updatedOf(exposure.providerUpdatedAt, timezone)}.
                  </p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="ri-note">
        PLUKA informe : la décision sur le matériel, le parcours ou les horaires reste celle de
        l’organisation.
      </p>
    </section>
  );
}

function FlowItem({
  flow,
  timezone,
  raceStart,
}: {
  readonly flow: Flow;
  readonly timezone: string;
  readonly raceStart: string;
}) {
  const at = (iso: string) => clockOf(iso, timezone, raceStart);
  const summary = flow.summary;
  return (
    <li className="ri-flow ri-target" id={analysisAnchor('passage', flow.raceWaypointId)}>
      <p className="ri-flow-head">
        <a
          href={`#${analysisAnchor('passage', flow.raceWaypointId)}`}
          className="ri-point ri-anchor"
        >
          {flow.name}
        </a>
        {flow.distanceKm === null ? null : (
          <span className="ri-mono">km {flow.distanceKm.toLocaleString('fr-FR')}</span>
        )}
      </p>
      {summary === null ? null : (
        <dl className="ri-facts ri-flow-facts">
          <dt>Premiers passages</dt>
          <dd>vers {at(summary.firstFlowAt)}</dd>
          <dt>Cœur du peloton</dt>
          <dd>
            {at(summary.coreStartAt)} – {at(summary.coreEndAt)}
          </dd>
          <dt>Pic attendu</dt>
          <dd>
            {at(summary.peakStart)} – {at(summary.peakEnd)}, {String(summary.peakLower)} à{' '}
            {String(summary.peakUpper)} passages
          </dd>
          <dt>Fin du flux principal</dt>
          <dd>vers {at(summary.mainEndAt)}</dd>
        </dl>
      )}
      <details className="ri-drawer">
        <summary>Détail par tranche de {String(flow.bucketMinutes)} min</summary>
        <FlowChart flow={flow} at={at} />
        <table className="ri-table">
          <caption>
            Passages attendus à {flow.name}, par tranche de {String(flow.bucketMinutes)} min
          </caption>
          <thead>
            <tr>
              <th scope="col">Tranche</th>
              <th scope="col">Attendus</th>
              <th scope="col">Intervalle estimé</th>
            </tr>
          </thead>
          <tbody>
            {flow.buckets.map((bucket) => (
              <tr key={bucket.start}>
                <th scope="row">{at(bucket.start)}</th>
                <td>{String(bucket.expectedCount)}</td>
                <td>
                  {String(bucket.lowerEstimate)} – {String(bucket.upperEstimate)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="ri-note">
          Estimé sur {String(flow.modeledCount)} participants, dont {percentOf(flow.coveragePct)}{' '}
          avec un signal exploitable.
        </p>
      </details>
    </li>
  );
}

/**
 * Une série : les passages attendus par tranche, avec leur intervalle. Barres
 * fines ancrées à la ligne de base, 2 px entre elles ; la table qui suit est
 * l'alternative accessible, le SVG est décoratif pour un lecteur d'écran.
 */
function FlowChart({ flow, at }: { readonly flow: Flow; readonly at: (iso: string) => string }) {
  const buckets = flow.buckets;
  if (buckets.length === 0) return null;
  const width = 640;
  const height = 140;
  const top = 12;
  const bottom = 2;
  const plot = height - top - bottom;
  const max = Math.max(1, ...buckets.map((bucket) => bucket.upperEstimate));
  const step = width / buckets.length;
  const bar = Math.max(2, step - 2);
  const y = (value: number) => top + plot - (value / max) * plot;
  const peak = buckets.reduce(
    (best, bucket, index) =>
      bucket.expectedCount > (buckets[best]?.expectedCount ?? -1) ? index : best,
    0,
  );

  return (
    <figure className="ri-figure">
      <svg
        className="ri-chart"
        viewBox={`0 0 ${String(width)} ${String(height)}`}
        role="img"
        aria-label={`Passages attendus à ${flow.name} : pic vers ${at(buckets[peak]?.start ?? buckets[0]!.start)}. Détail dans la table ci-dessous.`}
      >
        <line className="ri-chart-base" x1={0} x2={width} y1={top + plot} y2={top + plot} />
        {buckets.map((bucket, index) => {
          const x = index * step + 1;
          const center = x + bar / 2;
          return (
            <g key={bucket.start}>
              <title>
                {`${at(bucket.start)} : ${String(bucket.expectedCount)} attendus (${String(bucket.lowerEstimate)} à ${String(bucket.upperEstimate)})`}
              </title>
              <rect
                className="ri-chart-bar"
                x={x}
                y={y(bucket.expectedCount)}
                width={bar}
                height={top + plot - y(bucket.expectedCount)}
              />
              <line
                className="ri-chart-range"
                x1={center}
                x2={center}
                y1={y(bucket.upperEstimate)}
                y2={y(bucket.lowerEstimate)}
              />
            </g>
          );
        })}
      </svg>
      {/* L'axe en HTML : il garde sa taille quand le graphique se réduit sur mobile. */}
      <figcaption className="ri-chart-axis" aria-hidden="true">
        <span>{at(buckets[0]!.start)}</span>
        <span>{at(buckets[buckets.length - 1]!.start)}</span>
      </figcaption>
    </figure>
  );
}

/** §173 : la méthode, une fois par page, sans formule. */
export function RaceAnalysisMethod({ segments = false }: { readonly segments?: boolean } = {}) {
  return (
    <details className="ri-drawer ri-method">
      <summary>Comment PLUKA calcule ?</summary>
      <p>
        PLUKA combine les horaires préparés par les coureurs, les vagues de départ et, lorsqu’ils
        sont disponibles, des signaux de niveau utilisés uniquement de manière relative.
      </p>
      <p>Les participants sans signal précis sont intégrés dans une estimation agrégée.</p>
      <p>
        À partir de J-14, PLUKA croise ces passages avec la nuit à chaque point et avec la prévision
        du fournisseur météo, sans jamais utiliser la prévision personnelle d’un coureur.
      </p>
      {segments ? (
        <p>
          Entre deux points, un participant compte s’il est attendu sur le sentier pendant la nuit,
          de son départ d’un point à son arrivée au suivant.
        </p>
      ) : null}
      <p>
        Aucune préparation individuelle n’est visible par l’organisation, et aucun groupe de moins
        de 10 participants n’est affiché. C’est une prévision : les plages comptent plus que les
        chiffres exacts.
      </p>
    </details>
  );
}
