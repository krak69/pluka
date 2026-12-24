import type { ReactNode } from 'react';

import { Icon, type IconName } from '@/components/icon';
import {
  ISSN_FIGURES,
  ISSN_FOODS,
  NUTRITION_EXAMPLE,
  formatHours,
  nutritionRows,
} from '@/lib/nutrition-example';

/**
 * Blocs visuels du guide « nutrition » : repères en tuiles, encadrés,
 * aliments de l'ISSN et liste ravito par ravito. Tous les chiffres viennent
 * de `lib/nutrition-example.ts`, testé ; aucun n'est recopié à la main.
 */

const NUMBER = new Intl.NumberFormat('fr-FR');

/** Les six repères par heure de course, en tuiles. */
export function KeyFigures() {
  return (
    <figure className="gd-figure-block">
      <ul className="gd-figures">
        {ISSN_FIGURES.map((figure) => (
          <li key={figure.label} className="gd-figure">
            <span className="gd-figure-label">{figure.label}</span>
            <span className="gd-figure-value">{figure.value}</span>
            <span className="gd-figure-unit">{figure.unit}</span>
            <span className="gd-figure-note">{figure.note}</span>
          </li>
        ))}
      </ul>
      <figcaption className="rp-caption">
        Repères par heure de course de la position de l’ISSN (Tiller et al., 2019). Des fourchettes,
        pas des prescriptions.
      </figcaption>
    </figure>
  );
}

/** Un encadré : `info` pour un repère, `warning` pour un risque. */
export function Callout({
  tone = 'info',
  title,
  children,
}: {
  readonly tone?: 'info' | 'warning';
  readonly title: string;
  readonly children: ReactNode;
}) {
  const icon: IconName = tone === 'warning' ? 'Warning' : 'SealCheck';
  return (
    <div className={`gd-callout gd-callout-${tone}`} role="note">
      <Icon name={icon} size={20} />
      <div>
        <p className="gd-callout-title">{title}</p>
        <div className="gd-callout-body">{children}</div>
      </div>
    </div>
  );
}

/** Une sélection du tableau 4 de l'ISSN : ce que mangent des coureurs d'ultra. */
export function FoodTable() {
  return (
    <table className="rp-table">
      <caption className="rp-caption">
        Portions typiques de produits du commerce, d’après le tableau 4 de la position de l’ISSN.
        Les valeurs varient selon les marques : vérifie l’étiquette.
      </caption>
      <thead>
        <tr>
          <th scope="col">Aliment</th>
          <th scope="col">Énergie</th>
          <th scope="col">Glucides</th>
          <th scope="col">Protéines</th>
          <th scope="col">Sodium</th>
        </tr>
      </thead>
      <tbody>
        {ISSN_FOODS.map((row) => (
          <tr key={row.food}>
            <th scope="row">{row.food}</th>
            <td data-label="Énergie">{row.kcal}&nbsp;kcal</td>
            <td data-label="Glucides">{row.carbsG}&nbsp;g</td>
            <td data-label="Protéines">{row.proteinG}&nbsp;g</td>
            <td data-label="Sodium">{row.sodiumMg}&nbsp;mg</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** La liste de l'exemple, une carte par point de départ de section. */
export function RavitoCards() {
  const rows = nutritionRows();
  return (
    <ol className="gd-ravitos">
      {rows.map((row) => {
        return (
          <li key={row.from} className="gd-ravito">
            <p className="gd-ravito-head">
              <span className="gd-ravito-name">{row.from}</span>
              <span className="lp-mono-value">départ {row.leaveAt}</span>
            </p>
            <p className="gd-ravito-to">
              Vers {row.to} · {formatHours(row.minutes)} de course
            </p>
            <ul className="gd-ravito-list">
              <li>
                <Icon name="Backpack" size={18} />
                {row.portions} portions de {NUTRITION_EXAMPLE.carbsPerPortion}&nbsp;g ({row.carbsG}
                &nbsp;g de glucides)
              </li>
              <li>
                <Icon name="Flask" size={18} />
                {NUMBER.format(row.fluidMl)}&nbsp;ml de boisson, {row.sodiumMg}&nbsp;mg de sodium
              </li>
              {row.caffeineMg > 0 ? (
                <li>
                  <Icon name="ClockCountdown" size={18} />
                  {row.caffeineMg}&nbsp;mg de caféine, à partir de {NUTRITION_EXAMPLE.nightStarts}
                </li>
              ) : null}
            </ul>
          </li>
        );
      })}
    </ol>
  );
}
