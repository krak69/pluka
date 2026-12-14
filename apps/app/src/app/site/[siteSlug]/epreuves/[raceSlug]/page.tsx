import { equipmentValueOf, listRaceInformation, registrationUrlOf } from '@pluka/domain';
import { Logo } from '@pluka/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import {
  CHART_HEIGHT,
  CHART_WIDTH,
  durationLabel,
  kmLabel,
  metersLabel,
  pointRows,
  pointsSummary,
  profileChart,
} from '@/app/site/course-view';
import { raceDayLabel, raceTimeLabel, safeHttpUrl } from '@/app/site/format';
import { Icon } from '@/components/icon';
import { RaceFacts } from '@/components/race-facts';
import { appRaceUrl, loadEventSite } from '@/lib/event-site';
import { loadRaceProfile } from '@/lib/event-site-course';
import { anonymousRaceContext } from '@/lib/race-information';

/**
 * La fiche d'une épreuve, sous l'habillage de l'événement — EVENT_SITE §3.2 ;
 * gabarit « Site de course » du 2026-12-14.
 *
 * Le contenu est celui de la fiche publique de l'app (`05_ROUTES_FLOWS.md`
 * §1.8), lu par le même use case : le profil, les points et le matériel le
 * mettent en page, et le détail sourcé reste disponible, chaque information
 * avec son niveau de confiance et sa provenance (§4 : la provenance reste
 * visible). L'appel « Préparer ma course » mène à la fiche dans l'app.
 *
 * L'épreuve doit figurer dans la charge du site : une épreuve `unlisted` ou
 * `private`, ou d'une autre édition, n'existe pas ici, même par son slug.
 */

type Params = { readonly siteSlug: string; readonly raceSlug: string };

async function load(params: Params) {
  const site = await loadEventSite(params.siteSlug);
  const race = site.races.find((candidate) => candidate.slug === params.raceSlug);
  if (race === undefined) notFound();

  return { site, race };
}

export async function generateMetadata({
  params,
}: {
  readonly params: Promise<Params>;
}): Promise<Metadata> {
  const { race } = await load(await params);

  return {
    title: race.name,
    description: `Parcours, barrières, ravitaillements et matériel du ${race.name}, ${race.distanceKm.toLocaleString('fr-FR')} km.`,
  };
}

const REQUIREMENT_LABELS = {
  mandatory: 'Obligatoire',
  conditional: 'Selon les conditions',
  recommended: 'Conseillé',
} as const;

export default async function SiteRacePage({ params }: { readonly params: Promise<Params> }) {
  const { site, race } = await load(await params);
  const [information, profile] = await Promise.all([
    listRaceInformation(anonymousRaceContext(), { raceId: race.id }),
    loadRaceProfile(race.id, 320),
  ]);
  const registration = safeHttpUrl(registrationUrlOf(race, site.edition));
  const prepare = appRaceUrl(site, race.slug);
  const record = information.race;
  const timezone = record.timezone;
  const rows = pointRows(information.waypoints, information.cutoffs, information.aidItems, record);
  const chart = profileChart(profile.samples, profile.anchored, rows, information.waypoints);

  const limitSeconds =
    record.cutoffDatetime === null
      ? null
      : (Date.parse(record.cutoffDatetime) - Date.parse(record.startDatetime)) / 1000;
  const facts = [
    { k: 'Distance', v: kmLabel(record.distanceKm), s: null },
    {
      k: 'D+',
      v: record.elevationGainM === null ? null : metersLabel(record.elevationGainM),
      s: null,
    },
    {
      k: 'D−',
      v: record.elevationLossM === null ? null : metersLabel(record.elevationLossM),
      s: null,
    },
    {
      k: 'Départ',
      v: raceTimeLabel(record.startDatetime, timezone),
      s: raceDayLabel(record.startDatetime, timezone),
    },
    {
      k: 'Temps limite',
      v: limitSeconds === null || limitSeconds <= 0 ? null : durationLabel(limitSeconds),
      s:
        record.cutoffDatetime === null
          ? null
          : `arrivée avant ${raceTimeLabel(record.cutoffDatetime, timezone)}`,
    },
    ...(race.bibCount === null
      ? []
      : [{ k: 'Dossards', v: race.bibCount.toLocaleString('fr-FR'), s: null }]),
    ...(race.priceLabel === null ? [] : [{ k: 'Tarif', v: race.priceLabel, s: null }]),
  ];

  const equipment = information.facts
    .filter((fact) => fact.category === 'equipment' && fact.valueText !== null)
    .map((fact) => ({ fact, value: equipmentValueOf(fact.valueJson) }));
  const mandatory = equipment.filter((entry) => entry.value.requirement !== 'recommended');
  const advised = equipment.filter((entry) => entry.value.requirement === 'recommended');
  const assistanceFacts = information.facts.filter(
    (fact) => fact.category === 'assistance' && fact.valueText !== null,
  );
  const assistancePoints = rows.filter((row) => row.assistance !== null);
  const cutoffRows = rows.filter((row) => row.cutoff !== null);
  const kicker =
    site.edition === null
      ? site.event.name
      : `${site.event.name} · édition ${String(site.edition.year)}`;
  const where = [
    `${raceDayLabel(record.startDatetime, timezone)} · départ ${raceTimeLabel(record.startDatetime, timezone)}`,
    ...(record.startLocationName === null ? [] : [record.startLocationName]),
  ].join(' · ');

  return (
    <>
      <section className="es-rp-hd">
        <div className="es-wrap">
          <Link href="/#epreuves" className="es-lnk">
            <Icon name="ArrowLeft" size={17} />
            {site.races.length > 1 ? 'Toutes les épreuves' : 'Accueil'}
          </Link>
          <p className="es-lbl es-rp-k">{kicker}</p>
          <h1 className="es-rp-t">{record.name}</h1>
          <p className="es-rp-w">{where}</p>
          <div className="es-rp-act">
            {registration === null ? null : (
              <a
                href={registration}
                className="es-btn es-btn-pri es-m-cta"
                rel="noopener"
                target="_blank"
              >
                S’inscrire
                <span className="es-visually-hidden">
                  {' '}
                  (plateforme d’inscription, nouvel onglet)
                </span>
                <Icon name="ArrowUpRight" size={18} />
              </a>
            )}
            {prepare === null ? null : (
              <a href={prepare} className="es-lnk">
                Déjà inscrit&nbsp;? Préparer ma course
                <Icon name="ArrowRight" size={17} />
              </a>
            )}
          </div>
          <dl className="es-fgrid">
            {facts.map((fact) => (
              <div key={fact.k} className="es-fact">
                <dt>{fact.k}</dt>
                <dd className={fact.v === null ? 'es-tbd' : undefined}>{fact.v ?? 'À venir'}</dd>
                {fact.s === null ? null : <dd className="es-fact-s">{fact.s}</dd>}
              </div>
            ))}
          </dl>
          <p className="es-upd">En cas d’écart, le règlement de l’épreuve fait foi.</p>
        </div>
      </section>

      <section className="es-pf es-on-dark" aria-labelledby="profil">
        <div className="es-wrap">
          {chart === null ? (
            <>
              <p className="es-lbl" id="profil">
                Profil du parcours
              </p>
              <p className="es-pf-nt">Profil : à venir</p>
              <p className="es-pf-cap">
                Il s’affichera ici dès que l’organisation aura publié la trace.
              </p>
            </>
          ) : (
            <>
              <div className="es-pf-hd">
                <div>
                  <p className="es-lbl">Profil du parcours</p>
                  <h2 className="es-pf-t" id="profil">
                    {kmLabel(record.distanceKm)}
                    {record.elevationGainM === null
                      ? ''
                      : ` · ${metersLabel(record.elevationGainM)} de dénivelé positif`}
                  </h2>
                  <p className="es-pf-rg">
                    {profile.anchored
                      ? `De ${metersLabel(chart.minAltitude)} à ${metersLabel(chart.maxAltitude)} d’altitude`
                      : 'Forme du relief, sans altitude officielle au départ'}
                  </p>
                </div>
              </div>
              <div
                className={`es-pf-ch${profile.anchored ? '' : ' is-relative'}`}
                role="img"
                aria-label={`Profil d’altitude : ${kmLabel(record.distanceKm)}${
                  profile.anchored
                    ? `, de ${metersLabel(chart.minAltitude)} à ${metersLabel(chart.maxAltitude)} d’altitude`
                    : ''
                }. ${String(rows.length)} points numérotés, détaillés dans le tableau des points du parcours qui suit.`}
              >
                <div className="es-pf-bars">
                  {chart.bars.map((bar) => (
                    <span
                      key={bar.key}
                      className={`es-pf-bt${bar.low ? ' is-low' : ''}`}
                      style={{ left: bar.left }}
                    >
                      <Icon name="Clock" size={13} />
                      {bar.time}
                    </span>
                  ))}
                </div>
                <div className="es-pf-plot">
                  <svg
                    viewBox={`0 0 ${String(CHART_WIDTH)} ${String(CHART_HEIGHT)}`}
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    {chart.grid.map((line) => (
                      <line
                        key={line.y}
                        x1="0"
                        x2={CHART_WIDTH}
                        y1={line.y}
                        y2={line.y}
                        className="es-pf-grid"
                        strokeWidth="1"
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                    <path d={chart.paths.fill} className="es-pf-area" />
                    {chart.marks.map((mark) => (
                      <line
                        key={mark.n}
                        x1={mark.x}
                        x2={mark.x}
                        y1={mark.y}
                        y2={CHART_HEIGHT}
                        className="es-pf-stem"
                        strokeWidth="1"
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                    <path
                      d={chart.paths.line}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                      vectorEffect="non-scaling-stroke"
                    />
                    {chart.bars.map((bar) => (
                      <line
                        key={bar.key}
                        x1={bar.x}
                        x2={bar.x}
                        y1="0"
                        y2={bar.y}
                        className="es-pf-cut"
                        strokeWidth="1"
                        strokeDasharray="3 4"
                        vectorEffect="non-scaling-stroke"
                      />
                    ))}
                  </svg>
                  {chart.grid.map((line) =>
                    line.label === null ? null : (
                      <span key={line.y} className="es-pf-y" style={{ top: line.top }}>
                        {line.label}
                      </span>
                    ),
                  )}
                  {chart.marks.map((mark) => (
                    <span
                      key={mark.n}
                      className={`es-pf-mk is-${mark.kind}`}
                      style={{ left: mark.left, top: mark.top }}
                    >
                      <span className="es-sh" />
                    </span>
                  ))}
                </div>
                <div className="es-pf-nums">
                  {chart.marks.map((mark) => (
                    <span key={mark.n} className="es-pf-n" style={{ left: mark.left }}>
                      {mark.n}
                    </span>
                  ))}
                </div>
                <div className="es-pf-x">
                  {chart.ticks.map((tick) => (
                    <span
                      key={tick.left}
                      className={`es-pf-xt${tick.first ? ' is-first' : ''}`}
                      style={{ left: tick.left }}
                    >
                      {tick.label}
                    </span>
                  ))}
                </div>
              </div>
              <ul className="es-pf-lg">
                <li className="is-end">
                  <span className="es-sh" aria-hidden="true" />
                  Départ, arrivée
                </li>
                <li className="is-pass">
                  <span className="es-sh" aria-hidden="true" />
                  Point de passage
                </li>
                <li className="is-rav">
                  <span className="es-sh" aria-hidden="true" />
                  Ravitaillement
                </li>
                {chart.bars.length === 0 ? null : (
                  <li>
                    <span className="es-lg-bar" aria-hidden="true" />
                    <Icon name="Clock" size={15} />
                    Barrière horaire
                  </li>
                )}
              </ul>
              <p className="es-pf-cap">
                Sous le profil, les numéros renvoient au tableau des points du parcours, puis
                viennent les kilomètres.
              </p>
            </>
          )}
        </div>
      </section>

      <section className="es-sec" aria-labelledby="points">
        <div className="es-wrap">
          <div className="es-sec-h">
            <h2 className="es-sec-t" id="points">
              Points du parcours
            </h2>
            {rows.length === 0 ? null : <span className="es-sec-m">{pointsSummary(rows)}</span>}
          </div>
          {rows.length === 0 ? (
            <p className="es-empty">
              Les points du parcours n’ont pas encore été publiés par l’organisation.
            </p>
          ) : (
            <div className="es-tb" role="table" aria-label={`Points du parcours : ${record.name}`}>
              <div className="es-tb-hd" role="row">
                <span role="columnheader">N°</span>
                <span role="columnheader">Point</span>
                <span role="columnheader">Km</span>
                <span role="columnheader">Altitude</span>
                <span role="columnheader">Ravitaillement</span>
                <span role="columnheader">Barrière horaire</span>
                <span role="columnheader">Assistance</span>
              </div>
              {rows.map((row) => (
                <div key={row.id} className="es-tb-r" role="row">
                  <span className={`es-tb-n is-${row.kind}`} role="cell">
                    <span className="es-sh" aria-hidden="true" />
                    {row.n}
                  </span>
                  <span className="es-tb-nm" role="cell">
                    <strong>{row.name}</strong>
                    {row.tag === null ? null : <span className="es-tb-tag">{row.tag}</span>}
                  </span>
                  <span className="es-tb-km" role="cell">
                    <span className="es-tb-l">Km</span>
                    {row.km}
                  </span>
                  <span
                    className={`es-tb-alt${row.altitude === null ? ' is-empty' : ''}`}
                    role="cell"
                  >
                    <span className="es-tb-l">Altitude</span>
                    {row.altitude ?? '—'}
                  </span>
                  <span className={`es-tb-rav${row.aid === null ? ' is-empty' : ''}`} role="cell">
                    <span className="es-tb-l">Ravitaillement</span>
                    {row.aid ?? '—'}
                  </span>
                  <span
                    className={`es-tb-bar${row.cutoff === null ? ' is-empty' : ''}`}
                    role="cell"
                  >
                    <span className="es-tb-l">Barrière horaire</span>
                    {row.cutoff ?? '—'}
                    {row.cutoffElapsed === null ? null : (
                      <span className="es-tb-s">{row.cutoffElapsed}</span>
                    )}
                  </span>
                  <span
                    className={`es-tb-as${row.assistance === null ? ' is-empty' : ''}`}
                    role="cell"
                  >
                    <span className="es-tb-l">Assistance</span>
                    {row.assistance ?? '—'}
                  </span>
                </div>
              ))}
            </div>
          )}
          {cutoffRows.length === 0 ? null : (
            <p className="es-ref">
              Les heures des barrières sont celles de la course, dans le fuseau du départ. Le
              règlement précise ce qui se passe une fois l’heure limite passée.
            </p>
          )}
        </div>
      </section>

      {equipment.length === 0 &&
      assistanceFacts.length === 0 &&
      assistancePoints.length === 0 ? null : (
        <section className="es-sec">
          <div className="es-wrap es-two">
            {equipment.length === 0 ? null : (
              <div>
                <h2 className="es-sec-t">Matériel obligatoire</h2>
                <p className="es-ref">
                  Le matériel peut être contrôlé au retrait des dossards, au départ et sur le
                  parcours.
                </p>
                {mandatory.length === 0 ? null : (
                  <ul className="es-ck">
                    {mandatory.map(({ fact, value }) => (
                      <li key={fact.factId}>
                        <span>
                          {fact.valueText}
                          {value.requirement === 'conditional' ? (
                            <span className="es-ck-s">
                              {REQUIREMENT_LABELS.conditional}
                              {value.condition === null ? '' : ` : ${value.condition}`}
                            </span>
                          ) : value.detail === null ? null : (
                            <span className="es-ck-s">{value.detail}</span>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                {advised.length === 0 ? null : (
                  <>
                    <h3 className="es-sub-t">Conseillé</h3>
                    <ul className="es-ck">
                      {advised.map(({ fact }) => (
                        <li key={fact.factId}>{fact.valueText}</li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
            {assistanceFacts.length === 0 && assistancePoints.length === 0 ? null : (
              <div>
                <h2 className="es-sec-t">Assistance</h2>
                <ul className="es-ck">
                  {assistancePoints.map((row) => (
                    <li key={row.id}>
                      Assistance autorisée à {row.name} ({row.km}).
                    </li>
                  ))}
                  {assistanceFacts.map((fact) => (
                    <li key={fact.factId}>{fact.valueText}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>
      )}

      <section className="es-sec" aria-label="Informations officielles et leurs sources">
        <div className="es-wrap">
          <details className="es-official">
            <summary>
              <Icon name="BookOpenText" size={20} />
              Toutes les informations officielles, avec leurs sources
            </summary>
            <RaceFacts
              facts={information.facts}
              cutoffs={information.cutoffs}
              waypoints={information.waypoints}
              timezone={timezone}
              aidItems={information.aidItems}
            />
          </details>
        </div>
      </section>

      {prepare === null ? null : (
        <section className="es-pk es-on-dark" aria-labelledby="pluka">
          <div className="es-wrap es-pk-in">
            <div>
              <Logo tone="inverse" height={26} />
              <h2 className="es-pk-t" id="pluka">
                Prépare cette course avec PLUKA
              </h2>
              <p className="es-pk-p">
                PLUKA part des informations de cette page, parcours, barrières, ravitaillements et
                matériel, pour construire ton plan : tes temps de passage, ta marge à chaque
                barrière et ta checklist.
              </p>
              <a href={prepare} className="es-btn es-btn-ghd es-pk-b">
                Préparer ma course
                <span className="es-visually-hidden"> : ouvre PLUKA sur {record.name}</span>
                <Icon name="ArrowRight" size={18} />
              </a>
              <p className="es-pk-nt">Tu ouvres PLUKA directement sur {record.name}.</p>
            </div>
            {cutoffRows.length === 0 && mandatory.length === 0 ? null : (
              <div
                className="es-pv"
                role="group"
                aria-label={`Aperçu de ce que PLUKA prépare sur ${record.name}`}
              >
                <div className="es-pv-hd">
                  <span className="es-lbl">Ton plan · {record.name}</span>
                  <span className="es-pv-ex">Aperçu</span>
                </div>
                <ul>
                  {cutoffRows.slice(0, 4).map((row) => (
                    <li key={row.id} className="es-pv-r">
                      <span className="es-pv-nm">{row.name}</span>
                      <span className="es-pv-km">
                        km {row.km.replace(/ km$/u, '')} · barrière {row.cutoff}
                      </span>
                      <span className="es-pv-you">
                        Ton passage et ta marge : <strong>calculés par PLUKA</strong>
                      </span>
                    </li>
                  ))}
                </ul>
                {mandatory.length === 0 ? null : (
                  <div className="es-pv-ft">
                    <span className="es-lbl">Matériel obligatoire</span>
                    <span>
                      {mandatory.length} élément{mandatory.length > 1 ? 's' : ''} à cocher
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}
