import { BAGS_EXAMPLE, bagRows, formatDuration } from '@/lib/bags-example';

/**
 * Le tableau de l'exemple du guide « sacs » : calculé depuis
 * `lib/bags-example.ts`, jamais recopié à la main.
 */
export function BagsExample() {
  const rows = bagRows();

  return (
    <table className="rp-table">
      <caption className="rp-caption">
        {`Exemple sur une ${BAGS_EXAMPLE.course}, départ 04:00, ${String(BAGS_EXAMPLE.carbsPerHour)} g de glucides par heure, portions de ${String(BAGS_EXAMPLE.carbsPerPortion)} g, ${String(BAGS_EXAMPLE.reservePortions)} portion de réserve par sac.`}
      </caption>
      <thead>
        <tr>
          <th scope="col">Sac</th>
          <th scope="col">Où, à quelle heure</th>
          <th scope="col">Jusqu’à</th>
          <th scope="col">Durée de course</th>
          <th scope="col">Portions</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.bag}>
            <th scope="row">{row.bag}</th>
            <td data-label="Où, à quelle heure">
              {row.place} · {row.arrival}
            </td>
            <td data-label="Jusqu’à">{row.until}</td>
            <td data-label="Durée de course">{formatDuration(row.minutes)}</td>
            <td data-label="Portions">{row.portions}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
