import Link from 'next/link';

import { deleteOutingAction } from '@/app/(shell)/sorties/actions';
import { EditOutingForm } from '@/app/(shell)/sorties/[outingId]/edit-outing-form';
import { OutingProfile } from '@/app/(shell)/sorties/[outingId]/outing-profile';
import {
  conditionsLabel,
  durationParts,
  formatGain,
  formatKm,
  outingWhen,
  startTimeValue,
} from '@/lib/outing-format';
import { readOuting } from '@/lib/outings';
import { formatDuration } from '@/lib/plan-format';

/**
 * Sortie · Vue d'ensemble — 00_PRODUCT_SPEC §19.1 ; prototype, `sortieTab`
 * « apercu ».
 *
 * Le profil, les chiffres de la trace, ce que le coureur a prévu ; puis le
 * modifier, ou supprimer la sortie. Une sortie liée supprimée ne rend pas sa
 * place parmi les sorties incluses (04_ENTITLEMENTS §32).
 */
export const metadata = { title: 'Sortie' };

export default async function OutingOverviewPage({
  params,
}: {
  readonly params: Promise<{ readonly outingId: string }>;
}) {
  const { outingId } = await params;
  const detail = await readOuting(outingId);
  const { outing } = detail;
  const duration = durationParts(outing.plannedDurationSeconds);

  const facts = [
    { key: 'Distance', value: outing.distanceKm === null ? '—' : formatKm(outing.distanceKm) },
    {
      key: 'D+',
      value: outing.elevationGainM === null ? '—' : formatGain(outing.elevationGainM),
    },
    {
      key: 'D−',
      value: outing.elevationLossM === null ? '—' : formatGain(outing.elevationLossM),
    },
    {
      key: 'Durée visée',
      value:
        outing.plannedDurationSeconds === null
          ? '—'
          : formatDuration(outing.plannedDurationSeconds),
    },
    { key: 'Conditions', value: conditionsLabel(outing.manualConditions) },
    { key: 'Quand', value: outingWhen(outing) ?? 'Jour à définir' },
  ];

  return (
    <div className="so-body">
      <OutingProfile detail={detail} />

      <dl className="so-fact-grid">
        {facts.map((fact) => (
          <div key={fact.key} className="so-fact">
            <dt className="so-fact-key">{fact.key}</dt>
            <dd className="so-fact-value">{fact.value}</dd>
          </div>
        ))}
      </dl>

      {detail.canEdit ? (
        <details className="so-panel">
          <summary className="so-panel-summary">Modifier la sortie</summary>
          <EditOutingForm
            outingId={outing.id}
            name={outing.name}
            defaults={{
              plannedDate: outing.plannedDate ?? '',
              startTime: startTimeValue(outing),
              hours: duration.hours,
              minutes: duration.minutes,
              hot: outing.manualConditions.hot,
              cold: outing.manualConditions.cold,
              night: outing.manualConditions.night,
            }}
          />
        </details>
      ) : (
        <p className="so-note">
          Ta sortie reste lisible. La modifier demande le droit de sa course, ou PLUKA+.{' '}
          <Link href="/offre" className="pk-link">
            Voir les offres
          </Link>
        </p>
      )}

      <details className="so-panel so-panel-danger">
        <summary className="so-panel-summary">Supprimer la sortie</summary>
        <form action={deleteOutingAction} className="so-delete">
          <input type="hidden" name="outingId" value={outing.id} />
          <p className="so-note">
            La sortie, sa trace et ses points sont effacés.
            {outing.linkedRace === null
              ? null
              : ' Elle reste comptée parmi les sorties incluses avec ta course.'}
          </p>
          <button type="submit" className="pk-btn pk-button-destructive">
            Supprimer définitivement
          </button>
        </form>
      </details>
    </div>
  );
}
