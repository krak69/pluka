import {
  listMyNutritionProducts,
  NUTRITION_PRODUCT_FILTERS,
  type MyNutritionProduct,
  type NutritionProductFilter,
  type NutritionProductUse,
} from '@pluka/domain';
import Link from 'next/link';

import {
  removeProductAction,
  setFavoriteAction,
} from '@/app/(shell)/bibliotheque/produits/actions';
import { LibraryAdder, LibraryVolume } from '@/app/(shell)/bibliotheque/produits/library-products';
import { Icon } from '@/components/icon';
import { ProductPhoto } from '@/components/product-photo';
import { nutritionLibraryContext } from '@/lib/library';
import { nutritionCategoryLabel, productValueChips } from '@/lib/nutrition-products';
import { requireSession } from '@/lib/session';

/**
 * Bibliothèque · Produits nutrition — « Mes produits nutrition ».
 * 00_PRODUCT_SPEC §20 ; 04_ENTITLEMENTS §48 ; migration 0122 ; prototype,
 * `biblioProducts` ; décisions produit du 2026-12-03.
 *
 * La banque où la Nutrition d'une course ou d'une sortie puise ses produits,
 * et où elle range ceux qu'on y ajoute. Favoris d'abord ; chaque fiche dit
 * dans quelles stratégies le produit sert. Les filtres sont des liens.
 *
 * Le lire est gratuit ; l'enrichir, le ranger et retirer un produit depuis la
 * bibliothèque est PLUKA+. Avec le Race Pass, on ajoute ses produits depuis la
 * Nutrition de sa course : ils arrivent ici.
 */
export const metadata = { title: 'Produits nutrition · Bibliothèque' };

const PATH = '/bibliotheque/produits';

const FILTER_LABELS: Readonly<Record<NutritionProductFilter, string>> = {
  solides: 'Solides',
  boissons: 'Boissons',
  cafeines: 'Caféinés',
};

function isFilter(value: string | undefined): value is NutritionProductFilter {
  return (NUTRITION_PRODUCT_FILTERS as readonly string[]).includes(value ?? '');
}

function filterHref(filter?: NutritionProductFilter): string {
  return filter === undefined ? PATH : `${PATH}?filtre=${filter}`;
}

function displayName(product: MyNutritionProduct): string {
  return product.brand === null ? product.name : `${product.brand} ${product.name}`;
}

function useHref(use: NutritionProductUse): string {
  return use.kind === 'race'
    ? `/courses/${use.targetId}/nutrition`
    : `/sorties/${use.targetId}/nutrition`;
}

function countLine(total: number): string {
  // En français, zéro et un s'accordent au singulier.
  return total <= 1 ? `${String(total)} produit` : `${String(total)} produits`;
}

/** Où sert le produit, avec un lien vers chaque stratégie. */
function UsedIn({ uses }: { readonly uses: readonly NutritionProductUse[] }) {
  if (uses.length === 0) {
    return <p className="lp-used">Dans aucune stratégie pour l’instant.</p>;
  }
  return (
    <p className="lp-used">
      Utilisé dans{' '}
      {uses.map((use, index) => (
        <span key={`${use.kind}-${use.targetId}`}>
          {index === 0 ? null : ', '}
          <Link href={useHref(use)} className="pk-link">
            {use.label}
          </Link>
          {use.kind === 'outing' ? ' (sortie)' : null}
        </span>
      ))}
    </p>
  );
}

/** Retirer : sans détour s'il ne sert nulle part, sinon après avoir nommé ses stratégies. */
function Remove({ product }: { readonly product: MyNutritionProduct }) {
  const name = displayName(product);
  const form = (label: string) => (
    <form action={removeProductAction}>
      <input type="hidden" name="userProductId" value={product.id} />
      <button type="submit" className="pk-btn pk-button-ghost lp-remove-button">
        {label}
      </button>
    </form>
  );

  if (product.usedIn.length === 0) {
    return <div className="lp-remove">{form('Retirer')}</div>;
  }
  return (
    <details className="lp-remove lb-classify">
      <summary>Retirer</summary>
      <div className="lp-confirm">
        <p>
          {name} sert dans{' '}
          {product.usedIn.length === 1
            ? 'une stratégie'
            : `${String(product.usedIn.length)} stratégies`}{' '}
          : {product.usedIn.map((use) => use.label).join(', ')}.{' '}
          {product.usedIn.length === 1
            ? 'Elle se recalculera sans lui.'
            : 'Elles se recalculeront sans lui.'}
        </p>
        {form('Retirer quand même')}
      </div>
    </details>
  );
}

function ProductCard({
  product,
  canEdit,
}: {
  readonly product: MyNutritionProduct;
  readonly canEdit: boolean;
}) {
  const name = displayName(product);
  const type = [nutritionCategoryLabel(product.category), product.servingLabel]
    .filter((part) => part !== null && part !== '')
    .join(' · ');
  const powderWithoutVolume = product.category === 'drink' && product.hydrationMl === 0;

  return (
    <li className="lp-card">
      <div className="lp-card-head">
        <ProductPhoto url={product.imageUrl} className="lp-photo" />
        <span className="lp-heading">
          <span className="lp-name">{name}</span>
          <span className="lp-type">{type}</span>
        </span>
        {canEdit ? (
          <form action={setFavoriteAction}>
            <input type="hidden" name="userProductId" value={product.id} />
            <input type="hidden" name="favorite" value={product.favorite ? 'false' : 'true'} />
            <button
              type="submit"
              className="lp-fav"
              aria-pressed={product.favorite}
              aria-label={
                product.favorite ? `Retirer ${name} des favoris` : `Mettre ${name} en favori`
              }
            >
              <Icon name="Star" size={20} filled={product.favorite} />
            </button>
          </form>
        ) : product.favorite ? (
          <span className="lp-fav-static">
            <Icon name="Star" size={18} filled />
            Favori
          </span>
        ) : null}
      </div>

      <ul className="lp-chips" aria-label="Par portion">
        {productValueChips(product).map((chip) => (
          <li key={chip} className="lp-chip">
            {chip}
          </li>
        ))}
      </ul>

      {powderWithoutVolume ? (
        canEdit ? (
          <LibraryVolume product={{ ...product, name }} />
        ) : (
          <p className="lp-used">
            Boisson sans volume de dilution : elle ne compte pas tant qu’il manque.
          </p>
        )
      ) : null}

      <UsedIn uses={product.usedIn} />

      <div className="lp-card-foot">
        <span className="lp-badge">
          <Icon name={product.personal ? 'User' : 'ShieldCheck'} size={16} />
          {product.personal ? 'Mon produit' : 'Catalogue PLUKA'}
        </span>
        {canEdit ? <Remove product={product} /> : null}
      </div>
    </li>
  );
}

export default async function NutritionLibraryPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly filtre?: string }>;
}) {
  const { filtre } = await searchParams;
  const session = await requireSession(PATH);
  const filter = isFilter(filtre) ? filtre : undefined;
  const mine = await listMyNutritionProducts(nutritionLibraryContext(session), {
    ...(filter === undefined ? {} : { filter }),
  });

  return (
    <div className="lb-page">
      <header className="lb-intro">
        <h2 className="lb-title">Mes produits nutrition</h2>
        <p className="lb-sub">
          {countLine(mine.total)}, réutilisables sur toutes tes courses et tes sorties : la
          Nutrition de chacune choisit ici ses produits, et ce que tu y ajoutes arrive ici.
        </p>
      </header>

      <section className="rn-panel" aria-label="Mes produits">
        {mine.total === 0 ? null : (
          <nav className="lb-filters" aria-label="Filtrer mes produits nutrition">
            <ul className="lb-filter-row">
              <li>
                <Link
                  href={filterHref()}
                  className="lb-filter"
                  aria-current={filter === undefined ? 'true' : undefined}
                >
                  Tous <span className="lb-count">{mine.total}</span>
                </Link>
              </li>
              {NUTRITION_PRODUCT_FILTERS.map((value) => (
                <li key={value}>
                  <Link
                    href={filterHref(value)}
                    className="lb-filter"
                    aria-current={filter === value ? 'true' : undefined}
                  >
                    {FILTER_LABELS[value]} <span className="lb-count">{mine.counts[value]}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        )}

        {mine.total === 0 ? (
          <p className="lb-empty">
            Aucun produit pour l’instant.{' '}
            {mine.canEdit
              ? 'Ajoute-les ci-dessous, ou depuis la Nutrition d’une course ou d’une sortie : ils arrivent ici.'
              : 'Ceux que tu choisis dans la Nutrition d’une course arrivent ici.'}
          </p>
        ) : mine.products.length === 0 ? (
          <p className="lb-empty">
            Aucun produit dans ce filtre.{' '}
            <Link href={PATH} className="pk-link">
              Tout afficher
            </Link>
          </p>
        ) : (
          <ul className="lp-grid">
            {mine.products.map((product) => (
              <ProductCard key={product.id} product={product} canEdit={mine.canEdit} />
            ))}
          </ul>
        )}
      </section>

      {filter !== undefined ? null : mine.canEdit ? (
        <section className="rn-panel lp-new" aria-label="Ajouter à mes produits nutrition">
          <LibraryAdder />
        </section>
      ) : (
        <section className="eq-locked" aria-label="Mes produits nutrition avec PLUKA+">
          <p>
            Avec PLUKA+, ta banque de produits se gère ici : ajouter, créer, mettre en favori,
            retirer. Avec le Race Pass, ajoute tes produits depuis la Nutrition de ta course : ils
            arrivent ici.
          </p>
          <Link href="/offre" className="pk-btn pk-button-secondary">
            Découvrir PLUKA+
          </Link>
        </section>
      )}
    </div>
  );
}
