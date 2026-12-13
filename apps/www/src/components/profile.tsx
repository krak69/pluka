/**
 * Profil altimétrique de démonstration, sur fond sombre.
 *
 * Un seul relief, dessiné une fois : le hero y pose les heures de passage, la
 * section Conditions les températures. Un marqueur `alert` passe en Aube (la
 * barrière, le point froid) et porte un trait jusqu'au sol, pour que l'alerte
 * ne repose pas sur la couleur seule (AGENTS §44).
 *
 * Le profil est une image décrite par `label` ; ses textes sont des légendes
 * visuelles, la même information est donnée en clair juste en dessous.
 */

/** Sommets du relief, de gauche à droite, dans un repère 620 × 150. */
const RIDGE: readonly (readonly [number, number])[] = [
  [14, 118],
  [60, 78],
  [110, 42],
  [200, 96],
  [250, 66],
  [300, 110],
  [370, 82],
  [420, 30],
  [606, 74],
];

const BASE = 132;

function altitudeAt(x: number): number {
  for (let index = 1; index < RIDGE.length; index += 1) {
    const [x1, y1] = RIDGE[index - 1] as readonly [number, number];
    const [x2, y2] = RIDGE[index] as readonly [number, number];
    if (x <= x2) return y1 + ((y2 - y1) * (x - x1)) / (x2 - x1);
  }

  return (RIDGE[RIDGE.length - 1] as readonly [number, number])[1];
}

type Marker = { readonly x: number; readonly text: string; readonly alert?: boolean };
type Place = {
  readonly x: number;
  readonly text: string;
  readonly anchor: 'start' | 'middle' | 'end';
  readonly alert?: boolean;
};

export function Profile({
  label,
  markers,
  places,
}: {
  readonly label: string;
  readonly markers: readonly Marker[];
  readonly places: readonly Place[];
}) {
  const line = RIDGE.map(([x, y], index) => `${index === 0 ? 'M' : 'L'}${x} ${y}`).join(' ');
  const first = RIDGE[0] as readonly [number, number];
  const last = RIDGE[RIDGE.length - 1] as readonly [number, number];
  const area = `${line} L${last[0]} ${BASE} L${first[0]} ${BASE} Z`;

  return (
    <svg viewBox="0 0 620 156" role="img" aria-label={label} className="lp-profile">
      <path d={area} className="lp-profile-fill" />
      <path d={line} className="lp-profile-line" />

      {markers.map((marker, index) => {
        const y = altitudeAt(marker.x);
        const tone = marker.alert === true ? 'lp-profile-alert' : 'lp-profile-mark';

        return (
          <g key={marker.text} className={`${tone} lp-pop lp-pop-${String(index + 1)}`}>
            <line x1={marker.x} y1={y} x2={marker.x} y2={BASE} className="lp-profile-stem" />
            <circle cx={marker.x} cy={y} r="4.5" className="lp-profile-node" />
            <text x={marker.x} y={y - 11} textAnchor="middle" className="lp-profile-text">
              {marker.text}
            </text>
          </g>
        );
      })}

      {places.map((place) => (
        <text
          key={place.text}
          x={place.x}
          y={152}
          textAnchor={place.anchor}
          className={
            place.alert === true ? 'lp-profile-place lp-profile-place-alert' : 'lp-profile-place'
          }
        >
          {place.text}
        </text>
      ))}
    </svg>
  );
}
