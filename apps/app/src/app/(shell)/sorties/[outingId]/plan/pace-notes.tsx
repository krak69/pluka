import { PaceNotesPrint } from '@/app/(shell)/sorties/[outingId]/plan/pace-notes-print';
import { Icon } from '@/components/icon';
import type { PaceNotesView } from '@/lib/pace-notes';

/**
 * PaceNotes — l'allure kilomètre par kilomètre, dans le Plan de la sortie
 * (00_PRODUCT_SPEC §19.2 ; PLAN_ENGINE §64.1).
 *
 * Un tableau : le relief du kilomètre, l'allure en mouvement, le temps écoulé
 * à sa fin, l'heure quand le départ est fixé, et les points du coureur qui y
 * tombent. La barre rapporte chaque allure à la plus lente : elle se lit d'un
 * coup d'œil, le chiffre reste la référence. Le bracelet en est la version à
 * imprimer, à recopier dans sa montre au besoin.
 */
export function PaceNotesCard({
  view,
  title,
  meta,
}: {
  readonly view: PaceNotesView;
  readonly title: string;
  readonly meta: string;
}) {
  return (
    <section className="so-card so-block pn" aria-labelledby="pn-title">
      <header className="pn-head">
        <div className="so-block-head">
          <p className="pk-label">Allure km par km</p>
          <h2 id="pn-title" className="so-card-title">
            PaceNotes
          </h2>
          <p className="so-card-sub">
            Ton allure kilomètre par kilomètre, calée sur le relief et ta durée visée&nbsp;: le même
            calcul que tes heures de passage. Imprime le bracelet, ou recopie tes allures dans ta
            montre.
          </p>
        </div>
        <PaceNotesPrint title={title} meta={meta} rows={view.rows} timed={view.timed} />
      </header>

      <p className="pn-summary">
        Du km {view.fastest.km}, le plus rapide, à <strong>{view.fastest.pace}</strong>&nbsp;/km, au
        km {view.slowest.km}, le plus lent, à <strong>{view.slowest.pace}</strong>&nbsp;/km.
      </p>

      <div className="pn-table-wrap">
        <table className="pn-table">
          <caption className="pk-visually-hidden">
            PaceNotes : allure, temps et relief de chaque kilomètre
          </caption>
          <thead>
            <tr>
              <th scope="col">Km</th>
              <th scope="col">Relief</th>
              <th scope="col">Allure /km</th>
              <th scope="col">Temps</th>
              {view.timed ? <th scope="col">Heure</th> : null}
            </tr>
          </thead>
          <tbody>
            {view.rows.map((row) => (
              <tr key={row.index}>
                <th scope="row" className="pn-km-cell">
                  <span className="pn-km">{row.km}</span>
                  {row.partial === null ? null : <span className="pn-partial">{row.partial}</span>}
                  {row.points.length === 0 ? null : (
                    <span className="pn-points">
                      <Icon name="MapPin" size={14} />
                      {row.points.join(' · ')}
                    </span>
                  )}
                </th>
                <td className="pn-relief">{row.relief}</td>
                <td className="pn-pace">
                  <span className="pn-pace-value">{row.pace}</span>
                  <span className="pn-bar" aria-hidden="true">
                    <span style={{ inlineSize: `${(row.share * 100).toFixed(1)}%` }} />
                  </span>
                </td>
                <td className="pn-elapsed">{row.elapsed}</td>
                {view.timed ? <td className="pn-clock">{row.clock}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
