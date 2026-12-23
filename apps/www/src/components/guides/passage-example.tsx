import { PASSAGE_EXAMPLE, clockAfter, exampleRows, formatGap } from '@/lib/passage-example';
import { formatMeters } from '@/lib/race-page';

/**
 * Le tableau de l'exemple du guide « temps de passage » : calculé depuis les
 * données de `lib/passage-example.ts`, jamais recopié à la main.
 */
export function PassageExample() {
  const { start, targetMinutes, sections } = PASSAGE_EXAMPLE;
  const rows = exampleRows(sections, targetMinutes);

  return (
    <table className="rp-table">
      <caption className="rp-caption">
        Course fictive de 42 km et 2 400 m D+, départ {start}, objectif 7 h arrêts compris. Heures
        d’arrivée à chaque point.
      </caption>
      <thead>
        <tr>
          <th scope="col">Point</th>
          <th scope="col">Km</th>
          <th scope="col">D+ cumulé</th>
          <th scope="col">Allure constante</th>
          <th scope="col">Selon le relief</th>
          <th scope="col">Écart</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.point}>
            <th scope="row">{row.point}</th>
            <td data-label="Km">{row.km}</td>
            <td data-label="D+ cumulé">{formatMeters(row.gainM)}</td>
            <td data-label="Allure constante">{clockAfter(start, row.constant)}</td>
            <td data-label="Selon le relief">{clockAfter(start, row.relief)}</td>
            <td data-label="Écart">{formatGap(row.gap)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Le détail des sections, pour refaire le calcul à la main. */
export function PassageSections() {
  const { sections } = PASSAGE_EXAMPLE;
  let from = 'Départ';

  return (
    <table className="rp-table">
      <caption className="rp-caption">Les quatre sections et leurs arrêts.</caption>
      <thead>
        <tr>
          <th scope="col">Section</th>
          <th scope="col">Distance</th>
          <th scope="col">D+</th>
          <th scope="col">Km-effort</th>
          <th scope="col">Arrêt à l’arrivée</th>
        </tr>
      </thead>
      <tbody>
        {sections.map((section) => {
          const label = `${from} → ${section.to}`;
          from = section.to;
          return (
            <tr key={label}>
              <th scope="row">{label}</th>
              <td data-label="Distance">{section.km}&nbsp;km</td>
              <td data-label="D+">{formatMeters(section.gainM)}</td>
              <td data-label="Km-effort">{section.km + section.gainM / 100}</td>
              <td data-label="Arrêt à l’arrivée">
                {section.stopMinutes === 0 ? '—' : `${String(section.stopMinutes)}\u00a0min`}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
