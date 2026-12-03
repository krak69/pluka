import { paceFigures, paceNote, type AveragePace } from '@/lib/pace';

/**
 * Ce que la durée saisie demande sur le parcours : allure et vitesse
 * moyennes, distance et allure à l'effort (00_PRODUCT_SPEC §9.1, §19.1).
 * Relu à chaque frappe par le champ qui l'accompagne, jamais envoyé.
 */
export function PaceReadout({
  pace,
  basis,
}: {
  readonly pace: AveragePace;
  /** Sur quelle durée : « la durée visée », « l’objectif ». */
  readonly basis: string;
}) {
  return (
    <div className="pace-readout">
      <dl className="pace-readout-figures">
        {paceFigures(pace).map((figure) => (
          <div key={figure.key} className="pace-readout-figure">
            <dt>{figure.key}</dt>
            <dd>
              {figure.value} <span className="pace-readout-unit">{figure.unit}</span>
            </dd>
          </div>
        ))}
      </dl>
      <p className="pace-readout-note">{paceNote(pace, basis)}</p>
    </div>
  );
}
