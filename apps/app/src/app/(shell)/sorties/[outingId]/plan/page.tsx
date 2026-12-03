import type { OutingPointView } from '@pluka/domain';

import { removeOutingPointAction } from '@/app/(shell)/sorties/actions';
import { AddPointForm } from '@/app/(shell)/sorties/[outingId]/plan/add-point-form';
import { Icon, type IconName } from '@/components/icon';
import { PaceNotesCard } from '@/components/pace-notes';
import { formatGain, formatKm, OUTING_POINT_LABELS, outingMeta } from '@/lib/outing-format';
import { readOuting, readOutingPaceNotes } from '@/lib/outings';
import { paceNotesView } from '@/lib/pace-notes';
import { formatClock, formatElapsed } from '@/lib/plan-format';

/**
 * Sortie · Plan — 00_PRODUCT_SPEC §19.2 ; prototype, `sortieTab` « plan ».
 *
 * Départ, points du coureur, arrivée, avec leur heure de passage : la durée
 * visée répartie sur le relief par le moteur Plan. Sans heure de départ, ce
 * sont des durées depuis le départ. Aucune barrière : une sortie n'est pas une
 * course. Dessous, les PaceNotes : la même répartition, kilomètre par
 * kilomètre, et son bracelet à imprimer.
 */
export const metadata = { title: 'Plan · Sortie' };

const POINT_ICONS: Readonly<Record<OutingPointView['pointType'], IconName>> = {
  start: 'Path',
  water: 'Drop',
  aid: 'ForkKnife',
  summit: 'Mountains',
  pass: 'Mountains',
  other: 'MapPin',
  finish: 'Flag',
};

function passage(point: OutingPointView, timezone: string): string {
  if (point.plannedArrivalAt !== null) return formatClock(point.plannedArrivalAt, timezone);
  if (point.plannedElapsedSeconds !== null) return `+${formatElapsed(point.plannedElapsedSeconds)}`;
  return '—';
}

function timingNote(timed: boolean, started: boolean): string {
  if (!timed) return 'Les heures de passage n’ont pas pu être calculées sur cette trace.';
  return started
    ? 'Heures estimées à partir du relief et de ta durée visée. Aucune barrière horaire sur une sortie personnelle.'
    : 'Durées depuis le départ, estimées à partir du relief et de ta durée visée. Fixe un jour et une heure de départ pour lire des heures.';
}

export default async function OutingPlanPage({
  params,
}: {
  readonly params: Promise<{ readonly outingId: string }>;
}) {
  const { outingId } = await params;
  const detail = await readOuting(outingId);
  const { outing, points } = detail;
  const timed = points.some((point) => point.plannedElapsedSeconds !== null);
  const notes = await readOutingPaceNotes(outingId);
  const paceNotes =
    notes === null
      ? null
      : paceNotesView(notes, {
          points: points.filter(
            (point) => point.pointType !== 'start' && point.pointType !== 'finish',
          ),
          startAt: outing.plannedStartAt,
          timezone: outing.timezone,
        });

  return (
    <div className="so-layout">
      <div className="so-main">
        <section className="so-card so-block" aria-labelledby="so-timeline-title">
          <header className="so-block-head">
            <h2 id="so-timeline-title" className="so-card-title">
              Heures de passage
            </h2>
            <p className="so-card-sub">{timingNote(timed, outing.plannedStartAt !== null)}</p>
          </header>
          <ol className="so-timeline" aria-label="Points de la sortie">
            {points.map((point) => {
              const removable =
                detail.canEdit && point.pointType !== 'start' && point.pointType !== 'finish';
              return (
                <li key={point.id} className="so-step">
                  <Icon name={POINT_ICONS[point.pointType]} />
                  <span className="so-step-main">
                    <span className="so-step-name">{point.name}</span>
                    <span className="so-step-meta">
                      {OUTING_POINT_LABELS[point.pointType]} · {formatKm(point.distanceKm)}
                      {point.altitudeM === null ? null : ` · ${formatGain(point.altitudeM)}`}
                    </span>
                  </span>
                  <span className="so-step-time">{passage(point, outing.timezone)}</span>
                  {detail.canEdit ? (
                    <span className="so-step-action">
                      {removable ? (
                        <form action={removeOutingPointAction}>
                          <input type="hidden" name="outingId" value={outing.id} />
                          <input type="hidden" name="pointId" value={point.id} />
                          <button
                            type="submit"
                            className="pk-btn pk-button-ghost"
                            aria-label={`Retirer ${point.name}`}
                          >
                            <Icon name="Trash" />
                          </button>
                        </form>
                      ) : null}
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ol>
        </section>

        {paceNotes === null ? null : (
          <PaceNotesCard
            view={paceNotes}
            title={outing.name}
            meta={outingMeta(outing)}
            basis="ta durée visée"
          />
        )}
      </div>

      {detail.canEdit ? (
        <aside className="so-aside" aria-label="Ajouter un point">
          <section className="so-card so-side" aria-labelledby="so-add-point">
            <h2 id="so-add-point" className="so-side-title">
              Ajouter un point
            </h2>
            <p className="so-side-text">
              Un point d’eau, un ravitaillement, un sommet&nbsp;: PLUKA calcule l’heure à laquelle
              tu y passes.
            </p>
            <AddPointForm outingId={outing.id} distanceKm={outing.distanceKm ?? 0} />
          </section>
        </aside>
      ) : null}
    </div>
  );
}
