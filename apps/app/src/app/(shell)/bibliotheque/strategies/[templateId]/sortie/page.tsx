import {
  DomainError,
  getStrategyOutingApplication,
  type StrategyTargetOuting,
} from '@pluka/domain';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { applyStrategyToOutingAction } from '@/app/(shell)/bibliotheque/strategies/actions';
import { Icon } from '@/components/icon';
import { requireSession } from '@/lib/session';
import {
  outingApplyHref,
  outingComparisonRows,
  STRATEGY_ERRORS,
  STRATEGY_PATH,
  strategyOutingContext,
} from '@/lib/strategies';

/**
 * Tester une stratégie sur une sortie — 00_PRODUCT_SPEC §19.3, §19.5, §20 ;
 * 04_ENTITLEMENTS §49 ; prototype, `applySortie` ; décisions produit du
 * 2026-12-04.
 *
 * Comme pour une course, deux temps sans JavaScript : choisir la sortie (à
 * venir ou sans jour), puis voir l'avant / après et confirmer. Une sortie ne
 * prend que ses cibles, sa caféine, sa part d'eau, ses produits et ses
 * contenants : l'écran le dit.
 */
export const metadata = { title: 'Tester une stratégie sur une sortie · Bibliothèque' };

const MISSING: Readonly<Record<Exclude<StrategyTargetOuting['readiness'], 'ready'>, string>> = {
  no_duration: 'Durée visée à indiquer',
  no_track: 'Heures de passage à calculer : vérifie sa trace et ses points',
};

function outingDay(plannedDate: string | null): string {
  if (plannedDate === null) return 'Sans date';
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  }).format(new Date(`${plannedDate}T12:00:00Z`));
}

function OutingChoice({
  outing,
  templateId,
  current,
}: {
  readonly outing: StrategyTargetOuting;
  readonly templateId: string;
  readonly current: boolean;
}) {
  const meta = [
    outingDay(outing.plannedDate),
    outing.linked ? 'liée à une course' : null,
    outing.readiness === 'ready'
      ? outing.hasNutrition
        ? 'Nutrition réglée'
        : 'Nutrition pas encore activée'
      : MISSING[outing.readiness],
  ]
    .filter((part) => part !== null)
    .join(' · ');

  if (outing.readiness !== 'ready') {
    return (
      <div className="ls-course ls-course-off">
        <span className="ls-course-name">{outing.name}</span>
        <span className="pk-data ls-course-meta">{meta}</span>
        <Link href={`/sorties/${outing.outingId}/plan`} className="pk-link">
          Compléter la sortie
        </Link>
      </div>
    );
  }
  return (
    <Link
      href={outingApplyHref(templateId, outing.outingId)}
      className="ls-course"
      aria-current={current ? 'true' : undefined}
    >
      <span className="ls-course-name">{outing.name}</span>
      <span className="pk-data ls-course-meta">{meta}</span>
    </Link>
  );
}

export default async function StrategyOutingPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly templateId: string }>;
  readonly searchParams: Promise<{ readonly sortie?: string; readonly erreur?: string }>;
}) {
  const [{ templateId }, { sortie, erreur }] = await Promise.all([params, searchParams]);
  const session = await requireSession(outingApplyHref(templateId));
  const application = await getStrategyOutingApplication(strategyOutingContext(session), {
    templateId,
    ...(sortie === undefined ? {} : { outingId: sortie }),
  }).catch((error: unknown) => {
    if (error instanceof DomainError) notFound();
    throw error;
  });
  const { strategy, outings, selected } = application;
  const error =
    erreur === undefined ? null : (STRATEGY_ERRORS[erreur] ?? STRATEGY_ERRORS.not_found);

  return (
    <div className="lb-page ls-apply">
      <Link href={STRATEGY_PATH} className="so-back">
        <Icon name="ArrowLeft" size={16} />
        Mes stratégies
      </Link>
      <header className="lb-intro">
        <p className="pk-label">Tester sur une sortie</p>
        <h1 className="lb-title">{strategy.name}</h1>
        <p className="lb-sub">
          Une sortie prend de la stratégie ses cibles, sa caféine, ses produits et ses contenants.
          Réserve, placement et conditions restent propres aux courses.
        </p>
      </header>

      {error === null ? null : (
        <p className="fb-error" role="alert">
          {error}
        </p>
      )}

      {!application.canReuse ? (
        <section className="eq-locked" aria-label="Tester une stratégie avec le Pass Saison">
          <p>Tester une stratégie gardée sur une sortie fait partie du Pass Saison.</p>
          <Link href="/offre" className="pk-btn pk-button-secondary">
            Découvrir le Pass Saison
          </Link>
        </section>
      ) : outings.length === 0 ? (
        <section className="so-card so-block" aria-labelledby="ls-outings-title">
          <h2 id="ls-outings-title" className="so-card-title">
            Aucune sortie à venir
          </h2>
          <p className="so-card-sub">
            Prépare une sortie avec sa trace et sa durée, puis reviens y tester cette stratégie.
          </p>
          <Link href="/sorties?nouvelle" className="pk-btn pk-button-secondary">
            Préparer une sortie
          </Link>
        </section>
      ) : (
        <section className="so-card so-block" aria-labelledby="ls-outings-title">
          <h2 id="ls-outings-title" className="so-card-title">
            Sur quelle sortie ?
          </h2>
          <ul className="ls-courses">
            {outings.map((outing) => (
              <li key={outing.outingId}>
                <OutingChoice
                  outing={outing}
                  templateId={strategy.id}
                  current={outing.outingId === selected?.outing.outingId}
                />
              </li>
            ))}
          </ul>
        </section>
      )}

      {!application.canReuse || selected === null ? null : (
        <section className="so-card so-block" aria-labelledby="ls-compare-title">
          <h2 id="ls-compare-title" className="so-card-title">
            Avant / après sur {selected.outing.name}
          </h2>
          <p className="so-card-sub">
            {selected.current === null
              ? 'La Nutrition de cette sortie s’active avec ces réglages.'
              : 'Ces réglages remplacent ceux de la sortie.'}{' '}
            {selected.outing.linked
              ? 'Sa course liée n’est pas modifiée : ton retour de sortie dira ce qu’il faudrait y changer.'
              : null}
          </p>
          <table className="ls-compare">
            <caption className="pk-visually-hidden">
              Réglages de la sortie avant et après application
            </caption>
            <thead>
              <tr>
                <th scope="col">Réglage</th>
                <th scope="col">Aujourd’hui</th>
                <th scope="col">Avec « {strategy.name} »</th>
              </tr>
            </thead>
            <tbody>
              {outingComparisonRows(selected.current, selected.next).map((row) => (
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
          {strategy.missingProductCount === 0 ? null : (
            <p className="ls-note">
              {strategy.missingProductCount === 1
                ? 'Un produit de cette stratégie n’est plus dans tes produits nutrition : il ne sera pas appliqué.'
                : `${String(strategy.missingProductCount)} produits de cette stratégie ne sont plus dans tes produits nutrition : ils ne seront pas appliqués.`}
            </p>
          )}
          <form action={applyStrategyToOutingAction} className="ls-confirm">
            <input type="hidden" name="templateId" value={strategy.id} />
            <input type="hidden" name="outingId" value={selected.outing.outingId} />
            <button type="submit" className="pk-btn pk-button-primary">
              Appliquer à {selected.outing.name}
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
