import { DomainError, getStrategyApplication } from '@pluka/domain';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { applyStrategyAction } from '@/app/(shell)/bibliotheque/strategies/actions';
import { Icon } from '@/components/icon';
import { CONDITION_LABELS } from '@/lib/nutrition-conditions';
import { requireSession } from '@/lib/session';
import {
  applyHref,
  comparisonRows,
  STRATEGY_ERRORS,
  STRATEGY_PATH,
  strategyContext,
} from '@/lib/strategies';

/**
 * Appliquer une stratégie à une course — NUTRITION_ENGINE §16, §71 ;
 * décisions produit du 2026-12-04.
 *
 * Deux temps, sans JavaScript : choisir la course (ses courses actives, avec
 * un Plan, dont le départ n'est pas passé), puis voir l'avant / après et
 * confirmer. Rien ne s'applique sans ce dernier geste.
 */
export const metadata = { title: 'Appliquer une stratégie · Bibliothèque' };

function courseDay(startDatetime: string, timezone: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: timezone,
  }).format(new Date(startDatetime));
}

export default async function ApplyStrategyPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly templateId: string }>;
  readonly searchParams: Promise<{ readonly course?: string; readonly erreur?: string }>;
}) {
  const [{ templateId }, { course, erreur }] = await Promise.all([params, searchParams]);
  const session = await requireSession(applyHref(templateId));
  const application = await getStrategyApplication(strategyContext(session), {
    templateId,
    ...(course === undefined ? {} : { participantRaceId: course }),
  }).catch((error: unknown) => {
    if (error instanceof DomainError) notFound();
    throw error;
  });
  const { strategy, courses, selected } = application;
  const error =
    erreur === undefined ? null : (STRATEGY_ERRORS[erreur] ?? STRATEGY_ERRORS.not_found);

  return (
    <div className="lb-page ls-apply">
      <Link href={STRATEGY_PATH} className="so-back">
        <Icon name="ArrowLeft" size={16} />
        Mes stratégies
      </Link>
      <header className="lb-intro">
        <p className="pk-label">Appliquer une stratégie</p>
        <h1 className="lb-title">{strategy.name}</h1>
      </header>

      {error === null ? null : (
        <p className="fb-error" role="alert">
          {error}
        </p>
      )}

      {!application.canReuse ? (
        <section className="eq-locked" aria-label="Appliquer une stratégie avec le Pass Saison">
          <p>Appliquer une stratégie gardée à une autre course fait partie du Pass Saison.</p>
          <Link href="/offre" className="pk-btn pk-button-secondary">
            Découvrir le Pass Saison
          </Link>
        </section>
      ) : courses.length === 0 ? (
        <p className="lb-empty">
          Aucune course à venir avec un Plan. Construis le Plan de ta prochaine course, puis reviens
          appliquer cette stratégie.{' '}
          <Link href="/saison" className="pk-link">
            Ma saison
          </Link>
        </p>
      ) : (
        <section className="so-card so-block" aria-labelledby="ls-courses-title">
          <h2 id="ls-courses-title" className="so-card-title">
            Sur quelle course ?
          </h2>
          <ul className="ls-courses">
            {courses.map((item) => {
              const current = item.participantRaceId === selected?.course.participantRaceId;
              return (
                <li key={item.participantRaceId}>
                  <Link
                    href={applyHref(strategy.id, item.participantRaceId)}
                    className="ls-course"
                    aria-current={current ? 'true' : undefined}
                  >
                    <span className="ls-course-name">{item.raceName}</span>
                    <span className="pk-data ls-course-meta">
                      {courseDay(item.startDatetime, item.timezone)} ·{' '}
                      {item.hasNutrition ? 'Nutrition réglée' : 'Nutrition pas encore activée'}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {!application.canReuse || selected === null ? null : (
        <section className="so-card so-block" aria-labelledby="ls-compare-title">
          <h2 id="ls-compare-title" className="so-card-title">
            Avant / après sur {selected.course.raceName}
          </h2>
          <p className="so-card-sub">
            {selected.current === null
              ? 'La Nutrition de cette course s’active avec ces réglages.'
              : 'Ces réglages remplacent ceux de la course. Tes choix à chaque ravitaillement et les plages de tes conditions restent.'}
          </p>
          <table className="ls-compare">
            <caption className="pk-visually-hidden">
              Réglages de la course avant et après application
            </caption>
            <thead>
              <tr>
                <th scope="col">Réglage</th>
                <th scope="col">Aujourd’hui</th>
                <th scope="col">Avec « {strategy.name} »</th>
              </tr>
            </thead>
            <tbody>
              {comparisonRows(selected.current, selected.next).map((row) => (
                <tr key={row.label} data-changed={row.changed ? 'true' : undefined}>
                  <th scope="row">{row.label}</th>
                  <td className="pk-data">{row.before}</td>
                  <td className="pk-data">
                    {row.after}
                    {row.changed ? <span className="pk-visually-hidden"> (change)</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {selected.conditionsToPlace.length === 0 ? null : (
            <p className="ls-note">
              {selected.conditionsToPlace.map((type) => CONDITION_LABELS[type]).join(', ')}
              {selected.conditionsToPlace.length === 1
                ? ' : pas encore de plage sur cette course. Ses plages viennent d’une autre course et ne sont pas copiées ; sans plage, elle ne change rien. Après l’application, place-la dans « Mes paramètres », Conditions particulières.'
                : ' : pas encore de plages sur cette course. Leurs plages viennent d’une autre course et ne sont pas copiées ; sans plage, une condition ne change rien. Après l’application, place-les dans « Mes paramètres », Conditions particulières.'}
            </p>
          )}
          {strategy.missingProductCount === 0 ? null : (
            <p className="ls-note">
              {strategy.missingProductCount === 1
                ? 'Un produit de cette stratégie n’est plus dans tes produits nutrition : il ne sera pas appliqué.'
                : `${String(strategy.missingProductCount)} produits de cette stratégie ne sont plus dans tes produits nutrition : ils ne seront pas appliqués.`}
            </p>
          )}
          <form action={applyStrategyAction} className="ls-confirm">
            <input type="hidden" name="templateId" value={strategy.id} />
            <input
              type="hidden"
              name="participantRaceId"
              value={selected.course.participantRaceId}
            />
            <button type="submit" className="pk-btn pk-button-primary">
              Appliquer à {selected.course.raceName}
            </button>
            <Link href={STRATEGY_PATH} className="pk-btn pk-button-ghost">
              Annuler
            </Link>
          </form>
        </section>
      )}
    </div>
  );
}
