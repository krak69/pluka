import Link from 'next/link';

import { deleteOutingAction } from '@/app/(shell)/sorties/actions';
import { EditOutingForm } from '@/app/(shell)/sorties/[outingId]/edit-outing-form';
import { OutingConditions } from '@/app/(shell)/sorties/[outingId]/outing-conditions';
import { OutingFeedback } from '@/app/(shell)/sorties/[outingId]/outing-feedback';
import { OutingProfile } from '@/app/(shell)/sorties/[outingId]/outing-profile';
import { Icon } from '@/components/icon';
import { conditionsEnabled } from '@/lib/conditions';
import {
  conditionsLabel,
  durationParts,
  outingFigures,
  outingLockNote,
  outingWhen,
  startTimeValue,
} from '@/lib/outing-format';
import { averagePace, paceNote } from '@/lib/pace';
import { readOuting, readOutingConditions, readOutingFeedback } from '@/lib/outings';

/**
 * Sortie · Vue d'ensemble — 00_PRODUCT_SPEC §19.1 ; prototype, `sortieTab`
 * « apercu ».
 *
 * Le profil et les chiffres de la trace dans une carte, avec ce que la durée
 * visée demande : allure, vitesse, allure à l'effort ; à côté, ce que le
 * coureur a prévu et le chemin vers ses heures de passage ; les Conditions
 * prévues le long de la sortie (00 §19.4, flag `weather_conditions`) ; puis le
 * modifier, ou supprimer la sortie. Sans le droit de la modifier, un seul
 * message dit ce qui l'ouvre, Conditions comprises. Une sortie liée supprimée ne rend pas sa
 * place parmi les sorties incluses (04_ENTITLEMENTS §32).
 *
 * `?modifier=1` ouvre le panneau « Modifier la sortie » : c'est là que les
 * Conditions envoient le coureur ajouter un jour, une heure ou une durée.
 * En tête, le retour d'une sortie test (00 §19.5) : `?retour=…`.
 */
export const metadata = { title: 'Sortie' };

const EDIT_PANEL = 'modifier-sortie';

export default async function OutingOverviewPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly outingId: string }>;
  readonly searchParams: Promise<{
    readonly modifier?: string | readonly string[];
    readonly retour?: string;
    readonly erreur?: string;
  }>;
}) {
  const [{ outingId }, query] = await Promise.all([params, searchParams]);
  const [detail, conditions] = await Promise.all([
    readOuting(outingId),
    conditionsEnabled() ? readOutingConditions(outingId) : null,
  ]);
  // 00 §19.5 : le retour d'une sortie liée, une fois son jour venu.
  const feedback = detail.outing.linkedRace === null ? null : await readOutingFeedback(outingId);
  const { outing } = detail;
  const duration = durationParts(outing.plannedDurationSeconds);
  const runnerPoints = detail.points.filter(
    (point) => point.pointType !== 'start' && point.pointType !== 'finish',
  ).length;

  // Sans le droit de modifier la sortie, les Conditions sont fermées pour la même raison :
  // un seul message le dit, à la place du bloc (00 §19.4).
  const conditionsLocked = !detail.canEdit && conditions?.status === 'not_entitled';
  const lock = detail.canEdit ? null : outingLockNote(detail, conditionsLocked);

  const figures = outingFigures(outing);
  const pace = averagePace(outing.distanceKm, outing.elevationGainM, outing.plannedDurationSeconds);

  return (
    <div className="so-layout">
      <div className="so-main">
        {feedback === null ? null : (
          <OutingFeedback
            outingId={outing.id}
            view={feedback}
            step={query.retour}
            error={query.erreur}
          />
        )}

        <section className="so-card so-block" aria-label="Profil et chiffres de la trace">
          <OutingProfile detail={detail} />
          <dl className="so-figures">
            {figures.map((figure) => (
              <div key={figure.key} className="so-figure">
                <dt>{figure.key}</dt>
                <dd>
                  {figure.value}
                  {figure.unit === '' ? null : (
                    <>
                      {' '}
                      <span className="so-unit">{figure.unit}</span>
                    </>
                  )}
                </dd>
              </div>
            ))}
          </dl>
          {pace === null ? null : (
            <p className="so-figures-note">{paceNote(pace, 'la durée visée')}</p>
          )}
        </section>

        {conditions === null || conditionsLocked ? null : (
          <OutingConditions
            outingId={outing.id}
            view={conditions}
            scope={{
              linkedRace: outing.linkedRace,
              editHref: detail.canEdit ? `/sorties/${outing.id}?modifier=1#${EDIT_PANEL}` : null,
            }}
          />
        )}

        {lock === null ? (
          <details id={EDIT_PANEL} className="so-card so-panel" open={query.modifier === '1'}>
            <summary className="so-panel-summary">
              <span className="so-panel-title">Modifier la sortie</span>
              <span className="so-panel-sub">Nom, jour, durée visée, conditions</span>
              <Icon name="CaretDown" />
            </summary>
            <div className="so-panel-body">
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
                pacing={{ distanceKm: outing.distanceKm, elevationGainM: outing.elevationGainM }}
              />
            </div>
          </details>
        ) : (
          <div className="so-card so-block onu-unlock">
            <p className="so-note">
              <Icon name="LockSimple" size={16} /> {lock.message}
            </p>
            <Link href={lock.action.href} className="pk-btn pk-button-secondary">
              {lock.action.label}
            </Link>
          </div>
        )}
      </div>

      <aside className="so-aside" aria-label="Repères de la sortie">
        <section className="so-card so-side" aria-labelledby="so-planned-title">
          <h2 id="so-planned-title" className="so-side-title">
            Ce que tu as prévu
          </h2>
          <dl className="so-side-list">
            <div>
              <dt>Quand</dt>
              <dd>{outingWhen(outing) ?? 'Jour à définir'}</dd>
            </div>
            <div>
              <dt>Conditions</dt>
              <dd>{conditionsLabel(outing.manualConditions)}</dd>
            </div>
            <div>
              <dt>Course</dt>
              <dd>{outing.linkedRace === null ? 'Sortie libre' : outing.linkedRace.name}</dd>
            </div>
          </dl>
        </section>

        <section className="so-card so-side" aria-labelledby="so-plan-title">
          <h2 id="so-plan-title" className="so-side-title">
            Tes heures de passage
          </h2>
          <p className="so-side-text">
            {runnerPoints === 0
              ? 'Du départ à l’arrivée, réparties sur le relief. Pose tes points d’eau pour lire l’heure de chacun.'
              : `${String(runnerPoints)} point${runnerPoints > 1 ? 's' : ''} posé${runnerPoints > 1 ? 's' : ''} entre le départ et l’arrivée.`}
          </p>
          <Link
            href={`/sorties/${outing.id}/plan`}
            className="pk-btn pk-button-secondary so-side-button"
          >
            Ouvrir le Plan
            <Icon name="ArrowRight" />
          </Link>
        </section>

        <details className="so-card so-panel so-panel-danger">
          <summary className="so-panel-summary">
            <span className="so-panel-title">Supprimer la sortie</span>
            <Icon name="CaretDown" />
          </summary>
          <form action={deleteOutingAction} className="so-panel-body so-delete">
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
      </aside>
    </div>
  );
}
