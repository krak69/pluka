import Link from 'next/link';

import { Icon } from '@/components/icon';
import { PaceNotesPrint } from '@/components/pace-notes-print';
import type { PaceNotesView } from '@/lib/pace-notes';

/**
 * PaceNotes — l'allure kilomètre par kilomètre, dans le Plan d'une sortie ou
 * d'une course (00_PRODUCT_SPEC §19.2 ; PLAN_ENGINE §64.1).
 *
 * Un tableau : le relief du kilomètre, l'allure en mouvement, le temps écoulé
 * à sa fin — arrêts compris —, l'heure quand le départ est fixé, et les points
 * qui y tombent. La barre rapporte chaque allure à la plus lente : elle se lit
 * d'un coup d'œil, le chiffre reste la référence. Le bracelet en est la
 * version à imprimer, à recopier dans sa montre au besoin.
 *
 * En aperçu (04_ENTITLEMENTS §42.2), le domaine n'a rendu que le premier
 * kilomètre : la carte le montre, dit ce qui suit et où le débloquer, sans
 * bracelet ni résumé — un kilomètre ne fait ni l'un ni l'autre.
 */
export function PaceNotesCard({
  view,
  title,
  meta,
  basis,
  locked = null,
}: {
  readonly view: PaceNotesView;
  readonly title: string;
  readonly meta: string;
  /** Ce sur quoi les allures sont calées : « ta durée visée », « ton Plan ». */
  readonly basis: string;
  readonly locked?: { readonly remainingKm: number; readonly href: string } | null;
}) {
  return (
    <section className="pn pn-card" aria-labelledby="pn-title">
      <header className="pn-head">
        <div className="pn-heading">
          <p className="pk-label">Allure km par km</p>
          <h2 id="pn-title" className="pn-title">
            PaceNotes
          </h2>
          <p className="pn-sub">
            Ton allure kilomètre par kilomètre, calée sur le relief et {basis}&nbsp;: le même calcul
            que tes heures de passage.
            {locked === null
              ? ' Imprime le bracelet, ou recopie tes allures dans ta montre.'
              : null}
          </p>
        </div>
        {locked === null ? (
          <PaceNotesPrint
            title={title}
            meta={meta}
            basis={basis}
            rows={view.rows}
            timed={view.timed}
          />
        ) : null}
      </header>

      {locked === null ? (
        <p className="pn-summary">
          Du km {view.fastest.km}, le plus rapide, à <strong>{view.fastest.pace}</strong>&nbsp;/km,
          au km {view.slowest.km}, le plus lent, à <strong>{view.slowest.pace}</strong>&nbsp;/km.
        </p>
      ) : null}

      <div className="pn-table-wrap">
        <table className={view.timed ? 'pn-table pn-table-timed' : 'pn-table'}>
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
                  {locked === null ? (
                    <span className="pn-bar" aria-hidden="true">
                      <span style={{ inlineSize: `${(row.share * 100).toFixed(1)}%` }} />
                    </span>
                  ) : null}
                </td>
                <td className="pn-elapsed">
                  {row.elapsed}
                  {row.stop === null ? null : <span className="pn-stop">dont {row.stop}</span>}
                </td>
                {view.timed ? <td className="pn-clock">{row.clock}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {locked === null ? null : (
        <div className="pn-locked">
          <p className="pn-locked-text">
            <Icon name="LockSimple" size={18} />
            {lockedText(locked.remainingKm)}
          </p>
          <Link href={locked.href} className="pk-btn pk-button-secondary">
            Débloquer avec le Race Pass
          </Link>
        </div>
      )}
    </section>
  );
}

function lockedText(remainingKm: number): string {
  if (remainingKm <= 0) return 'Le bracelet à imprimer est inclus dans le Race Pass.';
  const next =
    remainingKm === 1 ? 'Le kilomètre suivant' : `Les ${String(remainingKm)} kilomètres suivants`;
  return `${next}, et le bracelet à imprimer, sont inclus dans le Race Pass.`;
}

/**
 * Le parcours a changé depuis le calcul du Plan : les PaceNotes attendent sa
 * mise à jour, que l'alerte du haut de page propose (PLAN_ENGINE §39). Rien
 * n'est relu sur des sections qui ne sont plus celles du Plan.
 */
export function PaceNotesCourseChanged() {
  return (
    <section className="pn pn-card" aria-labelledby="pn-title">
      <div className="pn-heading">
        <p className="pk-label">Allure km par km</p>
        <h2 id="pn-title" className="pn-title">
          PaceNotes
        </h2>
        <p className="pn-sub">
          Le parcours a changé depuis le calcul de ton Plan. Mets ton Plan à jour, en haut de page,
          pour retrouver ton allure kilomètre par kilomètre.
        </p>
      </div>
    </section>
  );
}
