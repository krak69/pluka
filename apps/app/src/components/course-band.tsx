import { TerrainBand } from '@pluka/ui';
import type { ReactNode } from 'react';

import { listMyRaces } from '@/lib/participations';
import { requireSession } from '@/lib/session';

/**
 * L'en-tête d'un écran de course — 06_DESIGN_SYSTEM §22, §183 ; passe UX/UI
 * du 2026-12-11.
 *
 * Chaque écran de la course s'ouvre de la même façon : la bande de terrain
 * sombre et son relief, la course et l'année en micro-label, le nom de
 * l'écran, une phrase qui dit à quoi il sert, et au plus une action Lichen.
 * Accueil et Plan gardent leur propre bande, plus riche (chrono, profil).
 */
export async function CourseBand({
  participantRaceId,
  title,
  lead,
  footer,
  primaryAction,
  secondaryAction,
}: {
  readonly participantRaceId: string;
  readonly title: ReactNode;
  readonly lead?: ReactNode;
  readonly footer?: ReactNode;
  readonly primaryAction?: ReactNode;
  readonly secondaryAction?: ReactNode;
}) {
  const session = await requireSession(`/courses/${participantRaceId}`);
  const race = (await listMyRaces(session)).find(
    (item) => item.participantRaceId === participantRaceId,
  );
  const year = race === undefined ? null : new Date(race.startsAt).getUTCFullYear();

  return (
    <TerrainBand
      tone="dark"
      topo
      className="rn-band"
      eyebrow={
        race === undefined
          ? 'Ma course'
          : `${race.name}${year === null ? '' : ` · ${String(year)}`}`
      }
      title={title}
      {...(lead === undefined ? {} : { body: <p className="rn-band-lead">{lead}</p> })}
      {...(footer === undefined ? {} : { footer })}
      {...(primaryAction === undefined ? {} : { primaryAction })}
      {...(secondaryAction === undefined ? {} : { secondaryAction })}
    />
  );
}

/** La même bande pour un écran de l'espace (saison, bibliothèque, profil…). */
export function SpaceBand({
  eyebrow,
  title,
  lead,
  footer,
  primaryAction,
  secondaryAction,
}: {
  readonly eyebrow: ReactNode;
  readonly title: ReactNode;
  readonly lead?: ReactNode;
  readonly footer?: ReactNode;
  readonly primaryAction?: ReactNode;
  readonly secondaryAction?: ReactNode;
}) {
  return (
    <TerrainBand
      tone="dark"
      topo
      className="rn-band"
      eyebrow={eyebrow}
      title={title}
      {...(lead === undefined ? {} : { body: <p className="rn-band-lead">{lead}</p> })}
      {...(footer === undefined ? {} : { footer })}
      {...(primaryAction === undefined ? {} : { primaryAction })}
      {...(secondaryAction === undefined ? {} : { secondaryAction })}
    />
  );
}
