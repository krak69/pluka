import { getStrategyEditor, listStrategyTemplates, type StrategyTemplateView } from '@pluka/domain';
import Link from 'next/link';

import {
  duplicateStrategyAction,
  removeStrategyAction,
  renameStrategyAction,
} from '@/app/(shell)/bibliotheque/strategies/actions';
import { NutritionDialog } from '@/app/(shell)/courses/[participantRaceId]/plan/nutrition-dialog';
import type { PickableProduct } from '@/app/(shell)/courses/[participantRaceId]/plan/nutrition-actions';
import { Icon } from '@/components/icon';
import { requireSession } from '@/lib/session';
import {
  applyHref,
  keptOn,
  outingApplyHref,
  pickableProducts,
  STRATEGY_ERRORS,
  STRATEGY_PATH,
  strategyContext,
  strategyDetails,
  strategyEditorProps,
  targetValues,
} from '@/lib/strategies';

/**
 * Bibliothèque · Stratégies — « Mes stratégies ». 04_ENTITLEMENTS §49 ;
 * NUTRITION_ENGINE §71 ; 00_PRODUCT_SPEC §20 ; prototype, `biblioStrats` ;
 * décisions produit du 2026-12-04.
 *
 * Les stratégies Nutrition que le coureur a gardées, les plus récentes
 * d'abord : ses cibles et ce qu'elle garde d'autre, la course d'où elle vient,
 * et « Appliquer à une course ». Garder, renommer, appliquer : Pass Saison. Sans
 * Pass Saison, une stratégie déjà gardée se lit et se retire.
 *
 * Créer, modifier, dupliquer (décisions du 2026-12-05) : la modale Nutrition,
 * sans course. Créer part de la dernière course qui a une Nutrition, sinon
 * de cibles vides. Dupliquer crée « <nom> (copie) » et l'ouvre aussitôt.
 */
export const metadata = { title: 'Stratégies · Bibliothèque' };

function countLine(total: number): string {
  return total <= 1 ? `${String(total)} stratégie` : `${String(total)} stratégies`;
}

function StrategyCard({
  strategy,
  canReuse,
  highlighted,
  products,
  openEditor,
}: {
  readonly strategy: StrategyTemplateView;
  readonly canReuse: boolean;
  readonly highlighted: boolean;
  readonly products: readonly PickableProduct[];
  /** Une copie qu'on vient de créer : l'éditeur s'ouvre aussitôt. */
  readonly openEditor: boolean;
}) {
  const content = strategy.content;
  const titleId = `st-name-${strategy.id}`;

  return (
    <li
      id={`strategie-${strategy.id}`}
      className={`so-card ls-card${highlighted ? ' ls-card-new' : ''}`}
      aria-labelledby={titleId}
    >
      <div className="ls-head">
        <h2 id={titleId} className="ls-name">
          {strategy.name}
        </h2>
        <p className="ls-source">
          {content === null
            ? `Gardée le ${keptOn(strategy.createdAt)}`
            : content.source === null
              ? `Créée le ${keptOn(strategy.createdAt)}`
              : `Depuis ${content.source.raceName} · gardée le ${keptOn(strategy.createdAt)}`}
        </p>
      </div>

      {content === null ? (
        <p className="ls-note">
          Cette stratégie ne se lit plus. Tu peux la retirer ; tes courses ne changent pas.
        </p>
      ) : (
        <>
          <dl className="ls-values">
            {targetValues(content.targets).map((item) => (
              <div key={item.label} className="ls-value">
                <dt className="pk-label">{item.label}</dt>
                <dd className="pk-data">{item.value}</dd>
              </div>
            ))}
          </dl>
          <p className="ls-details">{strategyDetails(content, strategy.products.length)}</p>
          {strategy.products.length === 0 ? null : (
            <p className="ls-details">
              Produits : {strategy.products.map((product) => product.name).join(', ')}
            </p>
          )}
          {strategy.missingProductCount === 0 ? null : (
            <p className="ls-note">
              {strategy.missingProductCount === 1
                ? 'Un produit n’est plus dans tes produits nutrition : il ne sera pas appliqué.'
                : `${String(strategy.missingProductCount)} produits ne sont plus dans tes produits nutrition : ils ne seront pas appliqués.`}
            </p>
          )}
        </>
      )}

      <div className="ls-actions">
        {canReuse && content !== null ? (
          <Link href={applyHref(strategy.id)} className="pk-btn pk-button-secondary">
            Appliquer à une course
          </Link>
        ) : null}
        {canReuse && content !== null ? (
          <Link href={outingApplyHref(strategy.id)} className="pk-btn pk-button-secondary">
            <Icon name="Flask" size={16} />
            Tester sur une sortie
          </Link>
        ) : null}
        {canReuse && content !== null ? (
          <NutritionDialog
            {...strategyEditorProps(content, {
              templateId: strategy.id,
              name: strategy.name,
              presentProductIds: strategy.products.map((product) => product.id),
            })}
            products={products}
            triggerLabel="Modifier"
            triggerClassName="pk-btn pk-button-secondary"
            submitLabel="Enregistrer la stratégie"
            openOnMount={openEditor}
          />
        ) : null}
        {canReuse && content !== null ? (
          <form action={duplicateStrategyAction}>
            <input type="hidden" name="templateId" value={strategy.id} />
            <button type="submit" className="pk-btn pk-button-ghost">
              <Icon name="Copy" size={16} />
              Dupliquer
            </button>
          </form>
        ) : null}
        {canReuse ? (
          <details className="lb-classify ls-rename">
            <summary>Renommer</summary>
            <form action={renameStrategyAction} className="ls-rename-form">
              <input type="hidden" name="templateId" value={strategy.id} />
              <label className="pk-label" htmlFor={`rename-${strategy.id}`}>
                Nouveau nom
              </label>
              <input
                id={`rename-${strategy.id}`}
                name="name"
                className="pk-input"
                defaultValue={strategy.name}
                required
                maxLength={80}
              />
              <button type="submit" className="pk-btn pk-button-secondary">
                Renommer
              </button>
            </form>
          </details>
        ) : null}
        <details className="lb-classify ls-remove">
          <summary>Retirer</summary>
          <div className="lp-confirm">
            <p>Les courses déjà réglées avec cette stratégie gardent leurs réglages.</p>
            <form action={removeStrategyAction}>
              <input type="hidden" name="templateId" value={strategy.id} />
              <button type="submit" className="pk-btn pk-button-ghost">
                Retirer « {strategy.name} »
              </button>
            </form>
          </div>
        </details>
      </div>
    </li>
  );
}

export default async function StrategiesPage({
  searchParams,
}: {
  readonly searchParams: Promise<{
    readonly gardee?: string;
    readonly copie?: string;
    readonly erreur?: string;
  }>;
}) {
  const { gardee, copie, erreur } = await searchParams;
  const session = await requireSession(STRATEGY_PATH);
  const context = strategyContext(session);
  const [library, editor] = await Promise.all([
    listStrategyTemplates(context),
    getStrategyEditor(context),
  ]);
  const products = pickableProducts(editor.products);
  const error =
    erreur === undefined ? null : (STRATEGY_ERRORS[erreur] ?? STRATEGY_ERRORS.not_found);

  return (
    <div className="lb-page">
      <header className="lb-intro">
        <h2 className="lb-title">Mes stratégies</h2>
        <p className="lb-sub">
          {countLine(library.strategies.length)} Nutrition, gardées depuis tes courses ou créées
          ici. Appliquer une stratégie à une autre course reprend ses cibles, ses produits, ses
          contenants et ses conditions ; les choix propres à chaque ravitaillement restent ceux de
          la course.
        </p>
        {editor.canEdit ? (
          <div className="ls-create">
            <NutritionDialog
              {...strategyEditorProps(editor.content, {
                templateId: null,
                name: editor.name,
                presentProductIds: editor.products.map((product) => product.id),
              })}
              products={products}
              triggerLabel={
                <>
                  <Icon name="Plus" size={16} />
                  Créer une stratégie
                </>
              }
              triggerClassName="pk-btn pk-button-secondary"
              submitLabel="Créer la stratégie"
            />
            <p className="pk-field-hint">
              {editor.startedFrom === null
                ? 'Tes cibles sont à remplir : ce sont tes objectifs, PLUKA n’en propose pas.'
                : `Elle part des réglages de ${editor.startedFrom}, ta dernière course avec une Nutrition.`}
            </p>
          </div>
        ) : null}
      </header>

      {error === null ? null : (
        <p className="fb-error" role="alert">
          {error}
        </p>
      )}
      {gardee === undefined || error !== null ? null : (
        <p className="fb-saved" role="status">
          <Icon name="CheckCircle" size={18} />
          Stratégie gardée dans ta bibliothèque.
        </p>
      )}
      {copie === undefined || error !== null ? null : (
        <p className="fb-saved" role="status">
          <Icon name="CheckCircle" size={18} />
          Copie créée : renomme-la ou modifie-la.
        </p>
      )}

      {library.strategies.length === 0 ? (
        <p className="lb-empty">
          Aucune stratégie pour l’instant.{' '}
          {library.canReuse
            ? 'Crée-en une ici, ou depuis la Nutrition d’une course, « Garder dans ma bibliothèque ».'
            : null}
        </p>
      ) : (
        <ul className="ls-list">
          {library.strategies.map((strategy) => (
            <StrategyCard
              key={strategy.id}
              strategy={strategy}
              canReuse={library.canReuse}
              highlighted={strategy.id === gardee || strategy.id === copie}
              products={products}
              openEditor={strategy.id === copie}
            />
          ))}
        </ul>
      )}

      {library.canReuse ? null : (
        <section className="eq-locked" aria-label="Mes stratégies avec le Pass Saison">
          <p>
            Avec le Pass Saison, garde la stratégie Nutrition d’une course, crée-en ou duplique-en,
            et applique-la à la suivante, sans tout ressaisir.
          </p>
          <Link href="/offre" className="pk-btn pk-button-secondary">
            Découvrir le Pass Saison
          </Link>
        </section>
      )}
    </div>
  );
}
