'use client';

import Link from 'next/link';
import { type Dispatch, type SetStateAction, useId, useState, useTransition } from 'react';

import {
  setProductVolumeAction,
  type NutritionScope,
  type PickableProduct,
} from '@/app/(shell)/courses/[participantRaceId]/plan/nutrition-actions';
import { Icon } from '@/components/icon';
import { CatalogueBrowser, CustomProductForm } from '@/components/product-catalogue';
import { ProductPhoto } from '@/components/product-photo';

/**
 * « Quels produits veux-tu utiliser ? » — prototype `nutStepProducts`.
 *
 * PLUKA construit la stratégie avec les seuls produits choisis ici (§27) et
 * n'en ajoute aucun de lui-même. Pas de stock : « Mes produits nutrition » est
 * une liste, sans quantités (décision du 2026-11-17).
 */

const GROUPS: readonly { readonly title: string; readonly categories: readonly string[] }[] = [
  { title: 'Boissons', categories: ['drink'] },
  { title: 'Gels, purées et pâtes', categories: ['gel', 'puree', 'chew'] },
  { title: 'Barres et solides', categories: ['bar', 'solid', 'salty', 'other', 'generic_aid'] },
  { title: 'Sodium', categories: ['capsule', 'electrolyte'] },
];

function meta(product: PickableProduct): string {
  const parts = [`${String(Math.round(product.carbsG))} g glucides`];
  if (product.sodiumMg > 0) parts.push(`${String(product.sodiumMg)} mg sodium`);
  if (product.caffeineMg > 0) parts.push(`${String(product.caffeineMg)} mg caféine`);
  if (product.hydrationMl > 0) parts.push(`pour ${String(product.hydrationMl)} ml`);
  return parts.join(' · ');
}

export function ProductsStep({
  scope,
  products,
  onProducts: setProducts,
  selectedIds,
}: {
  /** La course ou la sortie dont la modale règle la Nutrition : le droit d'ajouter en dépend. */
  readonly scope: NutritionScope;
  /**
   * « Mes produits nutrition », tenus par la modale : un produit ajouté ici reste dans
   * la liste quand on referme sans enregistrer, puis qu'on rouvre.
   */
  readonly products: readonly PickableProduct[];
  readonly onProducts: Dispatch<SetStateAction<readonly PickableProduct[]>>;
  readonly selectedIds: readonly string[];
}) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set(selectedIds));
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const toggle = (productId: string) =>
    setSelected((current) =>
      current.has(productId)
        ? new Set([...current].filter((entry) => entry !== productId))
        : new Set([...current, productId]),
    );

  const adopt = (product: PickableProduct) => {
    setProducts((current) =>
      current.some((entry) => entry.id === product.id) ? current : [...current, product],
    );
    setSelected((current) => new Set(current).add(product.id));
  };

  return (
    <div className="nu-products">
      <input type="hidden" name="productsStep" value="1" />
      {[...selected].map((productId) => (
        <input key={productId} type="hidden" name="productIds" value={productId} />
      ))}

      <p className="nu-dialog-body">
        PLUKA construit ta stratégie à partir des produits que tu as réellement envie d’utiliser.
      </p>

      {GROUPS.map((group) => {
        const items = products.filter((product) => group.categories.includes(product.category));
        return (
          <fieldset key={group.title} className="nu-fieldset">
            <legend className="pk-field-label">{group.title}</legend>
            {items.length === 0 ? (
              <p className="pk-field-hint">Aucun pour l’instant.</p>
            ) : (
              <ul className="nu-picks">
                {items.map((product) => (
                  <li key={product.id}>
                    <button
                      type="button"
                      className="nu-pick"
                      aria-pressed={selected.has(product.id)}
                      onClick={() => toggle(product.id)}
                    >
                      <span className="nu-pick-box" aria-hidden="true">
                        {selected.has(product.id) ? '✓' : ''}
                      </span>
                      <ProductPhoto url={product.imageUrl} />
                      <span className="nu-pick-text">
                        <span className="nu-pick-name">{product.name}</span>
                        <span className="nu-meta">{meta(product)}</span>
                      </span>
                    </button>
                    {product.category === 'drink' &&
                    product.hydrationMl === 0 &&
                    selected.has(product.id) ? (
                      <VolumeField
                        product={product}
                        onSave={(milliliters) =>
                          startTransition(async () => {
                            const outcome = await setProductVolumeAction(
                              scope,
                              product.id,
                              milliliters,
                            );
                            if (outcome.error !== undefined) {
                              setError(outcome.error);
                              return;
                            }
                            setError(null);
                            setProducts((current) =>
                              current.map((entry) =>
                                entry.id === product.id
                                  ? { ...entry, hydrationMl: milliliters }
                                  : entry,
                              ),
                            );
                          })
                        }
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </fieldset>
        );
      })}

      <ProductAdder scope={scope} onAdded={adopt} createLabel="Créer et choisir ce produit" />
      <p className="nu-dialog-note">
        Tes produits sont gardés dans ta bibliothèque, dans{' '}
        <Link href="/bibliotheque/produits" className="pk-link">
          Mes produits nutrition
        </Link>
        .
      </p>

      {error === null ? null : (
        <p className="pk-field-error" role="alert">
          {error}
        </p>
      )}
      <p className="nu-dialog-note">
        {selected.size === 0
          ? 'Aucun produit choisi'
          : selected.size === 1
            ? '1 produit choisi'
            : `${String(selected.size)} produits choisis`}{' '}
        · PLUKA n’ajoutera aucun autre produit de lui-même. S’il manque des apports, il te le
        signalera.
      </p>
    </div>
  );
}

/**
 * Enrichir « Mes produits nutrition » : un produit du catalogue PLUKA, ou un
 * produit personnel. Dans la modale Nutrition d'une course ou d'une sortie, le
 * panneau s'ouvre sous les produits — pas de modale dans la modale. La
 * bibliothèque ouvre les mêmes composants dans ses propres modales.
 */
export function ProductAdder({
  scope,
  onAdded,
  createLabel,
}: {
  readonly scope: NutritionScope;
  readonly onAdded: (product: PickableProduct) => void;
  readonly createLabel: string;
}) {
  const [panel, setPanel] = useState<
    { readonly kind: 'none' } | { readonly kind: 'search' | 'create'; readonly text: string }
  >({ kind: 'none' });
  // Chaque ouverture repart d'un panneau neuf, avec le texte passé de l'un à l'autre.
  const [session, setSession] = useState(0);
  const open = (kind: 'search' | 'create', text = '') => {
    setSession((current) => current + 1);
    setPanel(panel.kind === kind && text === '' ? { kind: 'none' } : { kind, text });
  };

  return (
    <>
      <div className="nu-chips">
        <button
          type="button"
          className="pk-btn pk-button-secondary"
          aria-expanded={panel.kind === 'search'}
          onClick={() => open('search')}
        >
          <Icon name="MagnifyingGlass" size={16} /> Ajouter un produit
        </button>
        <button
          type="button"
          className="pk-btn pk-button-ghost"
          aria-expanded={panel.kind === 'create'}
          onClick={() => open('create')}
        >
          <Icon name="Plus" size={16} /> Créer un produit personnel
        </button>
      </div>

      {panel.kind === 'search' ? (
        <div className="nu-panel pc-inline">
          <CatalogueBrowser
            key={session}
            scope={scope}
            onAdded={onAdded}
            initialQuery={panel.text}
            autoFocus
            onCreateInstead={(text) => open('create', text)}
          />
        </div>
      ) : null}

      {panel.kind === 'create' ? (
        <div className="nu-panel pc-inline">
          <CustomProductForm
            key={session}
            scope={scope}
            createLabel={createLabel}
            initialName={panel.text.trim()}
            onCreated={(product) => {
              onAdded(product);
              setPanel({ kind: 'none' });
            }}
            onSearchInstead={(text) => open('search', text)}
          />
        </div>
      ) : null}
    </>
  );
}

/**
 * Une boisson en poudre ne dit pas son volume : sans lui, sa concentration est
 * inconnue et elle ne compte pas (NUTRITION_ENGINE §29). Le coureur le donne
 * une fois, il est gardé dans « Mes produits nutrition ».
 */
export function VolumeField({
  product,
  onSave,
}: {
  readonly product: Omit<PickableProduct, 'imageUrl'>;
  readonly onSave: (milliliters: number) => void;
}) {
  const [value, setValue] = useState('500');
  const id = useId();
  return (
    <div className="nu-volume">
      <label className="pk-field-label" htmlFor={`${id}-volume`}>
        Une portion de {product.name}, diluée dans combien de ml ?
      </label>
      <div className="as-inline-form">
        <input
          id={`${id}-volume`}
          className="pk-input"
          inputMode="numeric"
          value={value}
          onChange={(event) => setValue(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') onSave(Math.round(Number(value)));
          }}
        />
        <button
          type="button"
          className="pk-btn pk-button-secondary"
          onClick={() => onSave(Math.round(Number(value)))}
        >
          Enregistrer
        </button>
      </div>
    </div>
  );
}
