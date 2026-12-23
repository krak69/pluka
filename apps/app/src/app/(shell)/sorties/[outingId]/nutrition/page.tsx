import {
  listStrategyTemplates,
  type OutingDetail,
  type OutingNutritionView,
  type StrategyLibrary,
} from '@pluka/domain';
import Link from 'next/link';

import {
  NutritionDialog,
  type NutritionGoals,
} from '@/app/(shell)/courses/[participantRaceId]/plan/nutrition-dialog';
import { FlaskLines } from '@/app/(shell)/courses/[participantRaceId]/plan/nutrition-views';
import { disableOutingNutritionAction } from '@/app/(shell)/sorties/[outingId]/nutrition/actions';
import { Icon } from '@/components/icon';
import { outingNutritionLines, outingTargetCards } from '@/lib/outing-nutrition';
import { readOuting, readOutingNutrition } from '@/lib/outings';
import { requireSession } from '@/lib/session';
import { outingApplyHref, strategyContext } from '@/lib/strategies';

/**
 * Sortie · Nutrition — 00_PRODUCT_SPEC §19.3 ; prototype, `sortieTab` « nut ».
 *
 * Le même moteur que pour une course, dans une interface plus légère : tes
 * cibles, les moments nutrition le long de la sortie — prises, départ et
 * points d'eau avec tes flasques —, et ce que tu emportes. Les réglages se
 * font dans la modale d'une course, sans placement avancé ni conditions.
 *
 * Une sortie liée reprend au premier réglage ceux de sa course, sans jamais
 * modifier la course (NUTRITION_ENGINE §70). Régler demande le droit de
 * modifier la sortie ; lire, non.
 */
export const metadata = { title: 'Nutrition · Sortie' };

function initialGoals(view: OutingNutritionView): NutritionGoals {
  const { goals } = view;
  return {
    carbsGPerHour: goals.carbsGPerHour,
    hydrationMlPerHour: goals.hydrationMlPerHour,
    sodiumMgPerHour: goals.sodiumMgPerHour,
    caffeineTotalMg: goals.caffeineTotalMg,
    waterSharePercent: goals.waterSharePercent,
    density: 'auto',
    aidBuffer: true,
    placementMode: 'smart',
    intervalMinutes: null,
    flaskCount: goals.flaskCount,
    flaskCapacityMl: goals.flaskCapacityMl,
    bladderMl: goals.bladderMl,
  };
}

/** « Mes produits nutrition », pour l'étape de choix de la modale. */
function pickableOf(view: OutingNutritionView) {
  return view.products.map((product) => ({
    id: product.id,
    name: product.brand === null ? product.name : `${product.brand} ${product.name}`,
    category: product.category,
    carbsG: product.carbsG,
    sodiumMg: product.sodiumMg,
    caffeineMg: product.caffeineMg,
    hydrationMl: product.hydrationMl,
    imageUrl: product.imageUrl,
  }));
}

function SettingsDialog({
  outingId,
  view,
  trigger,
  className,
  submitLabel,
}: {
  readonly outingId: string;
  readonly view: OutingNutritionView;
  readonly trigger: string;
  readonly className: string;
  readonly submitLabel: string;
}) {
  return (
    <NutritionDialog
      scope={{ outingId }}
      initial={initialGoals(view)}
      conditions={null}
      triggerLabel={trigger}
      triggerClassName={className}
      submitLabel={submitLabel}
      products={pickableOf(view)}
      selectedIds={view.goals.productIds}
    />
  );
}

/** Sans le droit de modifier la sortie : ce qui l'ouvre, sans rien cacher de ce qui est déjà là. */
function Unlock({ detail }: { readonly detail: OutingDetail }) {
  const race = detail.outing.linkedRace;
  // 04 §36 : le droit de la course ne couvre que ses deux sorties incluses ; seul le Pass Saison ouvre celle-ci.
  if (detail.notIncluded && race !== null) {
    return (
      <div className="onu-unlock">
        <p className="so-note">
          <Icon name="LockSimple" size={16} />{' '}
          {`Ton accès à ${race.name} couvre deux sorties rattachées, et celle-ci n’en fait pas partie : le Pass Saison ouvre la Nutrition de toutes tes sorties.`}
        </p>
        <Link href="/offre" className="pk-btn pk-button-secondary">
          Découvrir le Pass Saison
        </Link>
      </div>
    );
  }
  return (
    <div className="onu-unlock">
      <p className="so-note">
        <Icon name="LockSimple" size={16} />{' '}
        {race === null
          ? 'Régler la Nutrition de tes sorties fait partie du Pass Saison.'
          : `Régler la Nutrition de cette sortie fait partie du Race Pass de ${race.name}, ou du Pass Saison.`}
      </p>
      <Link
        href={race === null ? '/offre' : `/offre?course=${race.participantRaceId}`}
        className="pk-btn pk-button-secondary"
      >
        {race === null ? 'Découvrir le Pass Saison' : 'Débloquer avec le Race Pass'}
      </Link>
    </div>
  );
}

/**
 * « Partir d'une de mes stratégies » (04 §49, décisions du 2026-12-04) : ses
 * stratégies gardées, chacune vers son avant / après sur cette sortie. Avec
 * Pass Saison et le droit de modifier la sortie seulement.
 */
function FromMyStrategies({
  outingId,
  library,
}: {
  readonly outingId: string;
  readonly library: StrategyLibrary | null;
}) {
  const usable = library?.strategies.filter((strategy) => strategy.content !== null) ?? [];
  if (library === null || !library.canReuse || usable.length === 0) return null;
  return (
    <details className="lb-classify onu-from">
      <summary>
        <Icon name="BookmarkSimple" size={16} />
        Partir d’une de mes stratégies
      </summary>
      <ul className="onu-from-list">
        {usable.map((strategy) => (
          <li key={strategy.id}>
            <Link href={outingApplyHref(strategy.id, outingId)} className="pk-link">
              {strategy.name}
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}

export default async function OutingNutritionPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly outingId: string }>;
  readonly searchParams: Promise<{ readonly strategie?: string }>;
}) {
  const [{ outingId }, { strategie }] = await Promise.all([params, searchParams]);
  const detail = await readOuting(outingId);
  const view = await readOutingNutrition(outingId);
  const race = detail.outing.linkedRace;
  // Une lecture en échec n'empêche pas la Nutrition de s'afficher.
  const library = view.canEdit
    ? await listStrategyTemplates(
        strategyContext(await requireSession(`/sorties/${outingId}/nutrition`)),
      ).catch(() => null)
    : null;

  if (view.state === 'no_timeline') {
    return (
      <section className="so-card so-block" aria-labelledby="onu-title">
        <header className="so-block-head">
          <h2 id="onu-title" className="so-card-title">
            Nutrition
          </h2>
          <p className="so-card-sub">
            La Nutrition se cale sur les heures de passage de ta sortie, et elles n’ont pas pu être
            calculées sur cette trace. Vérifie ta durée visée et tes points dans le Plan.
          </p>
        </header>
        <Link
          href={`/sorties/${outingId}/plan`}
          className="pk-btn pk-button-secondary so-side-button"
        >
          Voir le Plan de la sortie
        </Link>
      </section>
    );
  }

  const lines = outingNutritionLines(view);

  if (view.state === 'off' || lines === null) {
    return (
      <section className="so-card so-block" aria-labelledby="onu-title">
        <header className="so-block-head">
          <p className="pk-label">Nutrition</p>
          <h2 id="onu-title" className="so-card-title">
            Planifie tes prises sur ta sortie
          </h2>
          <p className="so-card-sub">
            Définis tes objectifs en glucides, hydratation, sodium et caféine&nbsp;: PLUKA place tes
            prises selon ta durée visée, le terrain et tes points d’eau, et te dit quoi emporter.
          </p>
          {view.goalsFrom === 'race' && race !== null ? (
            <p className="so-note">
              Tes réglages Nutrition de {race.name} sont repris&nbsp;: ajuste-les pour cette sortie.
              Ta course n’en sera pas modifiée.
            </p>
          ) : null}
        </header>
        {view.canEdit ? (
          <SettingsDialog
            outingId={outingId}
            view={view}
            trigger="Activer la nutrition"
            className="pk-btn pk-button-primary so-side-button"
            submitLabel="Générer ma stratégie"
          />
        ) : null}
        {view.canEdit ? (
          <FromMyStrategies outingId={outingId} library={library} />
        ) : (
          <Unlock detail={detail} />
        )}
      </section>
    );
  }

  return (
    <div className="so-layout">
      <div className="so-main">
        <section className="so-card so-block" aria-labelledby="onu-title">
          <header className="onu-head">
            <div className="so-block-head">
              <p className="pk-label">Nutrition</p>
              <h2 id="onu-title" className="so-card-title">
                Ta stratégie
              </h2>
              <p className="so-card-sub">
                {lines.totals}
                {lines.coverage === null ? null : ` · ${lines.coverage}`}
              </p>
            </div>
            {view.canEdit ? (
              <SettingsDialog
                outingId={outingId}
                view={view}
                trigger="Mes paramètres"
                className="pk-btn pk-button-secondary"
                submitLabel="Recalculer ma stratégie"
              />
            ) : null}
          </header>

          <dl className="onu-targets" aria-label="Tes cibles">
            {outingTargetCards(view.goals).map((card) => (
              <div key={card.label} className="onu-target">
                <dt>{card.label}</dt>
                <dd>{card.value}</dd>
              </div>
            ))}
          </dl>

          {lines.warnings.length === 0 ? null : (
            <ul className="onu-warnings">
              {lines.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}

          {strategie === 'appliquee' ? (
            <p className="fb-saved" role="status">
              <Icon name="CheckCircle" size={18} />
              Stratégie appliquée : ta Nutrition est recalculée sur cette sortie.
            </p>
          ) : null}
          <FromMyStrategies outingId={outingId} library={library} />
          {view.canEdit ? null : <Unlock detail={detail} />}
        </section>

        <section className="so-card so-block" aria-labelledby="onu-moments-title">
          <header className="so-block-head">
            <h2 id="onu-moments-title" className="so-card-title">
              Moments nutrition
            </h2>
            <p className="so-card-sub">
              {view.startAt === null
                ? 'En temps depuis le départ : fixe un jour et une heure de départ pour lire des heures.'
                : 'À l’heure de passage prévue par le Plan de ta sortie.'}
            </p>
          </header>
          <ol className="onu-moments">
            {lines.moments.map((moment) => (
              <li key={moment.key} className="onu-moment">
                <span className="onu-when">
                  <span className="onu-clock">{moment.clock}</span>
                  <span className="onu-km">{moment.km}</span>
                </span>
                <span className="onu-body">
                  <span className="onu-name">
                    {moment.name}
                    {moment.reason === null ? null : (
                      <span className="onu-reason"> · {moment.reason.toLowerCase()}</span>
                    )}
                  </span>
                  {moment.items.length === 0 ? null : (
                    <span className="onu-items">{moment.items.join(' · ')}</span>
                  )}
                  {moment.need === null ? null : <span className="onu-need">{moment.need}</span>}
                  {moment.flasks.length === 0 ? null : <FlaskLines lines={moment.flasks} />}
                  {moment.here === null ? null : (
                    <span className="nu-flask-here">{moment.here}</span>
                  )}
                  {moment.alerts.map((alert) => (
                    <span key={alert} className="onu-alert">
                      {alert}
                    </span>
                  ))}
                </span>
              </li>
            ))}
          </ol>

          {lines.planned === null ? null : (
            <section className="nu-planned" aria-labelledby="onu-planned-title">
              <h3 id="onu-planned-title" className="nu-planned-title">
                Ce que prévoit ta stratégie
              </h3>
              <p className="nu-meta">Moyenne par heure de sortie, et total sur la sortie.</p>
              <dl className="nu-planned-grid">
                {lines.planned.map((row) => (
                  <div key={row.label} className="nu-planned-row">
                    <dt className="pk-label">{row.label}</dt>
                    <dd className="nu-planned-value">
                      {row.perHour} <span className="nu-planned-total">({row.total})</span>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </section>
      </div>

      <aside className="so-aside" aria-label="À emporter">
        <section className="so-card so-side" aria-labelledby="onu-carry-title">
          <h2 id="onu-carry-title" className="so-side-title">
            À emporter
          </h2>
          {lines.carry.length === 0 ? (
            <p className="so-side-text">Rien à emporter&nbsp;: choisis tes produits.</p>
          ) : (
            <ul className="onu-carry">
              {lines.carry.map((item) => (
                <li key={item} className="onu-chip">
                  {item}
                </li>
              ))}
            </ul>
          )}
          {lines.doses === null ? null : <p className="so-side-note">{lines.doses}</p>}
        </section>

        <form action={disableOutingNutritionAction}>
          <input type="hidden" name="outingId" value={outingId} />
          <button type="submit" className="pk-btn pk-button-ghost">
            Désactiver la nutrition
          </button>
        </form>
      </aside>
    </div>
  );
}
