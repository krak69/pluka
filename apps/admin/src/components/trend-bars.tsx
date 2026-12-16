import { weekLabel } from '@/lib/beta-usage';

/**
 * Une série par semaine, en barres fines — tableau de bord (0164).
 *
 * Une seule grandeur, donc une seule teinte (Forêt) ; la semaine en cours est
 * la dernière et son chiffre est écrit dans le titre, la barre ne porte jamais
 * seule l'information (AGENTS §44). Chaque barre a son infobulle (`<title>`),
 * et le même relevé existe en tableau, replié dessous.
 */

const WIDTH = 240;
const HEIGHT = 56;
const GAP = 2;
const RADIUS = 2;

export interface TrendPoint {
  readonly weekStart: string;
  readonly value: number;
}

/** Une barre arrondie en haut seulement, posée sur la ligne de base. */
function barPath(x: number, width: number, height: number): string {
  const top = HEIGHT - height;
  const r = Math.min(RADIUS, width / 2, height);
  return [
    `M${String(x)},${String(HEIGHT)}`,
    `V${String(top + r)}`,
    `Q${String(x)},${String(top)} ${String(x + r)},${String(top)}`,
    `H${String(x + width - r)}`,
    `Q${String(x + width)},${String(top)} ${String(x + width)},${String(top + r)}`,
    `V${String(HEIGHT)}`,
    'Z',
  ].join(' ');
}

export function TrendBars({
  title,
  points,
  unit,
}: {
  readonly title: string;
  readonly points: readonly TrendPoint[];
  /** Au singulier et au pluriel : « compte », « comptes ». */
  readonly unit: readonly [string, string];
}) {
  const highest = Math.max(1, ...points.map((point) => point.value));
  const barWidth = (WIDTH - GAP * (points.length - 1)) / Math.max(1, points.length);
  const last = points.at(-1);
  const say = (value: number) => `${String(value)} ${value > 1 ? unit[1] : unit[0]}`;
  const total = points.reduce((sum, point) => sum + point.value, 0);

  return (
    <figure className="ad-trend">
      <figcaption className="ad-trend-head">
        <span className="ad-trend-title">{title}</span>
        <span className="ad-trend-value">{last === undefined ? '—' : last.value}</span>
        <span className="ad-trend-meta">
          cette semaine · {say(total)} sur {points.length} semaines
        </span>
      </figcaption>
      <svg
        className="ad-trend-chart"
        viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`${title}, par semaine : ${points.map((point) => String(point.value)).join(', ')}`}
      >
        <line className="ad-trend-base" x1="0" x2={WIDTH} y1={HEIGHT - 0.5} y2={HEIGHT - 0.5} />
        {points.map((point, index) => {
          const height = point.value === 0 ? 0 : Math.max(3, (point.value / highest) * HEIGHT);
          const x = index * (barWidth + GAP);
          const label = `${weekLabel(point.weekStart, index === points.length - 1)} : ${say(point.value)}`;
          return (
            <g key={point.weekStart} className="ad-trend-slot">
              {/* La cible de survol couvre toute la colonne, pas seulement la barre. */}
              <rect className="ad-trend-hit" x={x} y={0} width={barWidth} height={HEIGHT}>
                <title>{label}</title>
              </rect>
              {height === 0 ? null : (
                <path
                  className={
                    index === points.length - 1 ? 'ad-trend-bar ad-trend-bar-now' : 'ad-trend-bar'
                  }
                  d={barPath(x, barWidth, height)}
                >
                  <title>{label}</title>
                </path>
              )}
            </g>
          );
        })}
      </svg>
      <details className="ad-trend-table">
        <summary>Voir en tableau</summary>
        <table>
          <caption className="ad-visually-hidden">{title}, par semaine</caption>
          <thead>
            <tr>
              <th scope="col">Semaine</th>
              <th scope="col">Nombre</th>
            </tr>
          </thead>
          <tbody>
            {points.map((point, index) => (
              <tr key={point.weekStart}>
                <th scope="row">{weekLabel(point.weekStart, index === points.length - 1)}</th>
                <td>{point.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
