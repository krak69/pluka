import { STATUS_LABELS, cutoffRows, formatMargin } from '@/lib/cutoff-example';

/**
 * Le tableau de l'exemple du guide « barrières horaires » : calculé depuis
 * `lib/cutoff-example.ts`, jamais recopié à la main. Le statut est écrit en
 * toutes lettres, jamais porté par la couleur seule.
 */
export function CutoffExample() {
  const rows = cutoffRows();

  return (
    <table className="rp-table">
      <caption className="rp-caption">
        Course fictive du guide « temps de passage » : 42 km, départ 07:00, objectif 7 h, heures
        calculées selon le relief.
      </caption>
      <thead>
        <tr>
          <th scope="col">Point</th>
          <th scope="col">Barrière</th>
          <th scope="col">Porte sur</th>
          <th scope="col">Ton heure prévue</th>
          <th scope="col">Marge</th>
          <th scope="col">Statut</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.point}>
            <th scope="row">{row.point}</th>
            <td data-label="Barrière">{row.cutoff}</td>
            <td data-label="Porte sur">{row.basis === 'departure' ? 'le départ' : 'l’arrivée'}</td>
            <td data-label="Ton heure prévue">{row.reference}</td>
            <td data-label="Marge">{formatMargin(row.margin)}</td>
            <td data-label="Statut">{STATUS_LABELS[row.status]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
