import type { RacePoint } from '@/content/race-pages';
import { formatKm, formatMeters } from '@/lib/race-page';

/**
 * Profil altimétrique d'une course, rendu côté serveur en SVG (brief §5 : pas
 * de carte interactive au chargement). Il se dessine depuis les points de
 * passage publiés : une ligne droite entre deux points, sans trace GPX ni
 * altitude supposée entre eux.
 *
 * Une barrière porte un trait jusqu'au sol et une étiquette, pour ne pas
 * reposer sur la couleur seule (AGENTS §44). Le profil est une image décrite
 * par `label` ; les tableaux de la page donnent les mêmes valeurs en clair.
 */

const WIDTH = 640;
const HEIGHT = 190;
const LEFT = 64;
const RIGHT = 28;
const TOP = 26;
const BASE = 150;

export function RaceProfile({
  points,
  label,
}: {
  readonly points: readonly RacePoint[];
  readonly label: string;
}) {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined || last.km <= first.km) return null;

  const altitudes = points.map((point) => point.altitudeM);
  const low = Math.min(...altitudes);
  const high = Math.max(...altitudes);
  const span = Math.max(high - low, 1);

  const x = (km: number) =>
    LEFT + ((km - first.km) / (last.km - first.km)) * (WIDTH - LEFT - RIGHT);
  const y = (altitude: number) => BASE - ((altitude - low) / span) * (BASE - TOP);

  const line = points
    .map(
      (point, index) =>
        `${index === 0 ? 'M' : 'L'}${x(point.km).toFixed(1)} ${y(point.altitudeM).toFixed(1)}`,
    )
    .join(' ');
  const area = `${line} L${x(last.km).toFixed(1)} ${BASE} L${x(first.km).toFixed(1)} ${BASE} Z`;

  return (
    <svg
      viewBox={`0 0 ${String(WIDTH)} ${String(HEIGHT)}`}
      role="img"
      aria-label={label}
      className="rp-profile"
    >
      <line x1={LEFT} y1={BASE} x2={WIDTH - RIGHT} y2={BASE} className="rp-profile-axis" />
      <text x={LEFT - 6} y={y(high) + 4} textAnchor="end" className="rp-profile-scale">
        {formatMeters(high)}
      </text>
      <text x={LEFT - 6} y={y(low) + 4} textAnchor="end" className="rp-profile-scale">
        {formatMeters(low)}
      </text>

      <path d={area} className="rp-profile-fill" />
      <path d={line} className="rp-profile-line" />

      {points.map((point) => {
        const px = x(point.km);
        const py = y(point.altitudeM);
        const cutoff = point.cutoffAt !== undefined;
        const aid = point.aid !== undefined;
        if (!cutoff && !aid) return null;

        return (
          <g key={point.name} className={cutoff ? 'rp-profile-cutoff' : 'rp-profile-aid'}>
            <line x1={px} y1={py} x2={px} y2={BASE} className="rp-profile-stem" />
            {cutoff ? (
              <rect x={px - 4.5} y={py - 4.5} width="9" height="9" className="rp-profile-node" />
            ) : (
              <circle cx={px} cy={py} r="4.5" className="rp-profile-node" />
            )}
            <text x={px} y={BASE + 16} textAnchor="middle" className="rp-profile-km">
              {formatKm(point.km)}
            </text>
          </g>
        );
      })}

      <g
        className="rp-profile-legend"
        transform={`translate(${String(LEFT)} ${String(HEIGHT - 6)})`}
      >
        <rect x="0" y="-8" width="8" height="8" className="rp-profile-cutoff rp-profile-node" />
        <text x="14" y="0" className="rp-profile-scale">
          barrière horaire
        </text>
        <circle cx="150" cy="-4" r="4" className="rp-profile-aid rp-profile-node" />
        <text x="160" y="0" className="rp-profile-scale">
          ravitaillement
        </text>
      </g>
    </svg>
  );
}
