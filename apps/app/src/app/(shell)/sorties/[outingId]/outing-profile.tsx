import type { OutingDetail } from '@pluka/domain';
import { MicroLabel } from '@pluka/ui';

import { formatKm } from '@/lib/outing-format';
import {
  OUTING_PROFILE_HEIGHT,
  OUTING_PROFILE_WIDTH,
  outingProfilePaths,
} from '@/lib/outing-profile';

/**
 * Le profil d'une sortie et ses points — 06_DESIGN_SYSTEM §47 à §51.
 *
 * Server Component : le tracé est construit au rendu. Le SVG n'est jamais la
 * seule source : la liste des points, avec kilomètre et altitude, est dans
 * l'onglet Plan, et le résumé textuel accompagne le dessin.
 */
export function OutingProfile({ detail }: { readonly detail: OutingDetail }) {
  const paths = outingProfilePaths(detail.profile);
  if (paths === null) {
    return <p className="so-note">Le profil de cette sortie n’est pas disponible.</p>;
  }

  const elevations = detail.profile.map((sample) => sample.elevationMeters);
  const low = Math.min(...elevations);
  const high = Math.max(...elevations);
  // Les points du coureur ; départ et arrivée sont les bords du profil.
  const marks = detail.points.filter(
    (point) => point.pointType !== 'start' && point.pointType !== 'finish',
  );

  return (
    <figure className="so-profile">
      <MicroLabel>Profil</MicroLabel>
      <svg
        viewBox={`0 0 ${String(OUTING_PROFILE_WIDTH)} ${String(OUTING_PROFILE_HEIGHT)}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Profil de la sortie : ${formatKm(detail.outing.distanceKm ?? 0)}, de ${String(low)} à ${String(high)} m d’altitude.`}
        className="so-profile-svg"
      >
        <path d={paths.area} fill="var(--pk-glacier-bg)" />
        <path
          d={paths.line}
          fill="none"
          stroke="var(--pk-forest)"
          strokeWidth={2}
          vectorEffect="non-scaling-stroke"
        />
        {/* Des filets verticaux : le SVG est étiré, un cercle y deviendrait une ellipse. */}
        {marks.map((point) => {
          const x = paths.xAt(point.distanceKm);
          return (
            <line
              key={point.id}
              x1={x}
              x2={x}
              y1={paths.yAt(point.altitudeM ?? low)}
              y2={OUTING_PROFILE_HEIGHT}
              stroke="var(--pk-forest)"
              strokeWidth={1.5}
              strokeDasharray="3 3"
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
      </svg>
      <figcaption className="so-profile-caption">
        {`${String(low)} m — ${String(high)} m`}
      </figcaption>
    </figure>
  );
}
