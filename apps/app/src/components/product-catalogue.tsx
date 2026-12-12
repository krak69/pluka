'use client';

import { Fragment, useEffect, useId, useRef, useState, useTransition, type ReactNode } from 'react';

import {
  addCatalogueProductAction,
  createProductAction,
  searchCatalogueAction,
  type CatalogueResult,
  type NutritionScope,
  type PickableProduct,
} from '@/app/(shell)/courses/[participantRaceId]/plan/nutrition-actions';
import { Icon } from '@/components/icon';
import { ProductPhoto } from '@/components/product-photo';
import {
  NUTRITION_CATEGORY_LABELS,
  nutritionCategoryLabel,
  productValueChips,
} from '@/lib/nutrition-products';

/**
 * Le catalogue PLUKA et le produit personnel — décisions produit du
 * 2026-12-12. Un seul composant pour la bibliothèque (en modale) et la
 * Nutrition d'une course ou d'une sortie (dans sa modale) : le droit vient de
 * `scope`, et se revérifie côté serveur à chaque geste.
 *
 * La recherche part au fil de la frappe, sans bouton ; sans texte, elle montre
 * un aperçu du catalogue. Chaque mot tapé doit se retrouver dans la marque, le
 * nom ou la saveur, sans accents ni casse : « na » trouve Näak, mais aussi
 * « Banane ». La partie qui correspond est surlignée.
 */

const FILTERS = [
  { value: 'gel', label: 'Gels et purées' },
  { value: 'drink', label: 'Boissons' },
  { value: 'bar', label: 'Barres et solides' },
  { value: 'chew', label: 'Gommes' },
  { value: 'sodium', label: 'Sodium' },
  { value: 'caffeine', label: 'Caféinés' },
] as const;

type Filter = (typeof FILTERS)[number]['value'];

/** Le délai avant de chercher : une requête par pause, pas une par touche. */
const DEBOUNCE_MS = 180;

/** Même repli que la recherche en base (0105) : casse et accents, lettre à lettre. */
function foldChar(char: string): string {
  const lower = char.toLowerCase();
  const special: Readonly<Record<string, string>> = { œ: 'oe', æ: 'ae', ß: 'ss', ł: 'l', ø: 'o' };
  return special[lower] ?? lower.normalize('NFD').replace(/\p{M}/gu, '');
}

function words(query: string): readonly string[] {
  return [...query]
    .map(foldChar)
    .join('')
    .split(/\s+/u)
    .filter((word) => word !== '');
}

/** Le texte, avec en gras les passages qui répondent à la recherche. */
export function Highlight({ text, query }: { readonly text: string; readonly query: string }) {
  const terms = words(query);
  if (terms.length === 0 || text === '') return <>{text}</>;

  let folded = '';
  const origin: number[] = [];
  [...text].forEach((char, index) => {
    for (const piece of foldChar(char)) {
      folded += piece;
      origin.push(index);
    }
  });

  const marked = new Array<boolean>(text.length).fill(false);
  for (const term of terms) {
    let from = folded.indexOf(term);
    while (from !== -1) {
      for (let offset = 0; offset < term.length; offset += 1) {
        marked[origin[from + offset] ?? 0] = true;
      }
      from = folded.indexOf(term, from + term.length);
    }
  }

  const chars = [...text];
  const parts: { text: string; on: boolean }[] = [];
  chars.forEach((char, index) => {
    const on = marked[index] ?? false;
    const last = parts.at(-1);
    if (last !== undefined && last.on === on) last.text += char;
    else parts.push({ text: char, on });
  });

  return (
    <>
      {parts.map((part, index) =>
        part.on ? (
          <mark key={index} className="pc-mark">
            {part.text}
          </mark>
        ) : (
          <Fragment key={index}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}

function countLine(count: number, limited: boolean, searching: boolean): string {
  if (limited) return `Les ${String(count)} premiers — précise ta recherche pour voir les autres.`;
  if (count === 0) return 'Aucun produit';
  const noun = count === 1 ? '1 produit' : `${String(count)} produits`;
  return searching ? noun : `${noun} du catalogue`;
}

/** Une fiche du catalogue : photo, marque, nom, saveur, valeurs, et l'ajout. */
function CatalogueCard({
  product,
  query,
  added,
  pending,
  onAdd,
}: {
  readonly product: CatalogueResult;
  readonly query: string;
  readonly added: boolean;
  readonly pending: boolean;
  readonly onAdd: () => void;
}) {
  const label = [product.brand, product.productName, product.variant]
    .filter((part) => part !== null && part !== '')
    .join(' ');
  const owned = product.owned || added;

  return (
    <li className={owned ? 'pc-card pc-card-owned' : 'pc-card'}>
      <ProductPhoto url={product.imageUrl} className="pc-photo" />
      <div className="pc-card-text">
        {product.brand === null ? null : (
          <span className="pc-brand">
            <Highlight text={product.brand} query={query} />
          </span>
        )}
        <span className="pc-name">
          <Highlight text={product.productName} query={query} />
        </span>
        {product.variant === null ? null : (
          <span className="pc-variant">
            <Highlight text={product.variant} query={query} />
          </span>
        )}
        <span className="pc-values">
          {nutritionCategoryLabel(product.category)} · {productValueChips(product).join(' · ')}
        </span>
      </div>
      {owned ? (
        <span className="pc-owned" role="status">
          <Icon name="Check" size={14} /> Dans tes produits
        </span>
      ) : (
        <button
          type="button"
          className="pk-btn pk-button-secondary pc-add"
          disabled={pending}
          aria-label={`Ajouter ${label} à mes produits`}
          onClick={onAdd}
        >
          <Icon name="Plus" size={14} /> Ajouter
        </button>
      )}
    </li>
  );
}

/**
 * Chercher dans le catalogue et ajouter. Reste ouvert après un ajout : on en
 * ajoute plusieurs d'affilée. `head` reçoit le champ et les filtres, pour
 * qu'une modale les garde fixes au-dessus des résultats qui défilent.
 */
export function CatalogueBrowser({
  scope,
  onAdded,
  initialQuery = '',
  autoFocus = false,
  onCreateInstead,
  layout = ({ controls, results }) => (
    <>
      {controls}
      {results}
    </>
  ),
}: {
  readonly scope: NutritionScope;
  readonly onAdded: (product: PickableProduct) => void;
  readonly initialQuery?: string;
  readonly autoFocus?: boolean;
  /** « Créer un produit personnel » quand rien ne correspond, avec le texte tapé. */
  readonly onCreateInstead?: (query: string) => void;
  readonly layout?: (parts: { controls: ReactNode; results: ReactNode }) => ReactNode;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<Filter | undefined>(undefined);
  const [results, setResults] = useState<readonly CatalogueResult[] | null>(null);
  const [limited, setLimited] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const request = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  useEffect(() => {
    if (autoFocus) input.current?.focus();
  }, [autoFocus]);

  // Une recherche par pause dans la frappe ; seule la dernière répond.
  useEffect(() => {
    const ticket = request.current + 1;
    request.current = ticket;
    setLoading(true);
    const timer = setTimeout(
      () => {
        void searchCatalogueAction(scope, query, filter).then((outcome) => {
          if (request.current !== ticket) return;
          setResults(outcome.products);
          setLimited(outcome.limited);
          setFailed(outcome.failed === true);
          setLoading(false);
        });
      },
      results === null ? 0 : DEBOUNCE_MS,
    );
    return () => clearTimeout(timer);
    // `results` ne relance pas la recherche : seul le premier appel part sans délai.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scope, query, filter]);

  const add = (result: CatalogueResult) =>
    startTransition(async () => {
      const outcome = await addCatalogueProductAction(scope, result.catalogueId);
      if (outcome.id === undefined) {
        setError(outcome.error ?? 'Ce produit n’a pas pu être ajouté.');
        return;
      }
      setError(null);
      setAdded((current) => new Set(current).add(result.catalogueId));
      onAdded({
        id: outcome.id,
        name: result.name,
        category: result.category,
        carbsG: result.carbsG,
        sodiumMg: result.sodiumMg,
        caffeineMg: result.caffeineMg,
        hydrationMl: result.hydrationMl,
        imageUrl: result.imageUrl,
      });
    });

  const searching = query.trim() !== '' || filter !== undefined;

  const controls = (
    <div className="pc-controls">
      <label className="pk-visually-hidden" htmlFor={`${id}-query`}>
        Chercher dans le catalogue PLUKA
      </label>
      <div className="pc-search">
        <Icon name="MagnifyingGlass" size={18} />
        <input
          ref={input}
          id={`${id}-query`}
          type="search"
          className="pc-search-input"
          value={query}
          placeholder="Marque, produit ou saveur : naak, gel, citron…"
          autoComplete="off"
          spellCheck={false}
          maxLength={80}
          aria-describedby={`${id}-count`}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            // Entrée ne soumet aucun formulaire parent (la modale Nutrition en est un).
            if (event.key === 'Enter') event.preventDefault();
          }}
        />
        {query === '' ? null : (
          <button
            type="button"
            className="pc-search-clear"
            aria-label="Effacer la recherche"
            onClick={() => {
              setQuery('');
              input.current?.focus();
            }}
          >
            <Icon name="X" size={16} />
          </button>
        )}
      </div>
      <ul className="pc-filters" aria-label="Filtrer par famille">
        <li>
          <button
            type="button"
            className="pc-filter"
            aria-pressed={filter === undefined}
            onClick={() => setFilter(undefined)}
          >
            Tous
          </button>
        </li>
        {FILTERS.map((option) => (
          <li key={option.value}>
            <button
              type="button"
              className="pc-filter"
              aria-pressed={filter === option.value}
              onClick={(event) => {
                setFilter(filter === option.value ? undefined : option.value);
                event.currentTarget.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              }}
            >
              {option.label}
            </button>
          </li>
        ))}
      </ul>
      <p id={`${id}-count`} className="pc-count" role="status" aria-live="polite">
        {results === null || loading
          ? 'Recherche…'
          : failed
            ? 'La recherche n’a pas pu se faire. Réessaie dans un instant.'
            : countLine(results.length, limited, searching)}
      </p>
    </div>
  );

  const body =
    results === null ? null : !failed && results.length === 0 ? (
      <div className="pc-empty">
        <p>
          Rien dans le catalogue pour «&nbsp;{query.trim()}&nbsp;»
          {filter === undefined ? '' : ' dans cette famille'}. Essaie la marque seule ou un autre
          mot.
        </p>
        {onCreateInstead === undefined ? null : (
          <button
            type="button"
            className="pk-btn pk-button-secondary"
            onClick={() => onCreateInstead(query.trim())}
          >
            Créer un produit personnel
          </button>
        )}
      </div>
    ) : (
      <ul className={loading ? 'pc-grid pc-grid-loading' : 'pc-grid'}>
        {results.map((result) => (
          <CatalogueCard
            key={result.catalogueId}
            product={result}
            query={query}
            added={added.has(result.catalogueId)}
            pending={pending}
            onAdd={() => add(result)}
          />
        ))}
      </ul>
    );

  const results_ = (
    <>
      {error === null ? null : (
        <p className="pk-field-error" role="alert">
          {error}
        </p>
      )}
      {body}
    </>
  );

  return <>{layout({ controls, results: results_ })}</>;
}

const EMPTY_DRAFT = {
  name: '',
  brand: '',
  category: 'gel',
  carbsG: '',
  sodiumMg: '',
  caffeineMg: '',
  hydrationMl: '',
};

function toNumber(value: string): number {
  const parsed = Number(value.replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Un produit personnel : nom, marque, type, et ce qu'apporte une portion. La
 * fiche se dessine pendant la saisie. Sans valeur saisie, c'est 0 — le coureur
 * le voit sur l'aperçu avant d'enregistrer.
 */
export function CustomProductForm({
  scope,
  onCreated,
  createLabel,
  initialName = '',
  onSearchInstead,
}: {
  readonly scope: NutritionScope;
  readonly onCreated: (product: PickableProduct) => void;
  readonly createLabel: string;
  readonly initialName?: string;
  /** « Vérifie d'abord le catalogue », avec le nom déjà tapé. */
  readonly onSearchInstead?: (name: string) => void;
}) {
  const [draft, setDraft] = useState({ ...EMPTY_DRAFT, name: initialName });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const id = useId();

  const values = {
    carbsG: toNumber(draft.carbsG),
    sodiumMg: Math.round(toNumber(draft.sodiumMg)),
    caffeineMg: Math.round(toNumber(draft.caffeineMg)),
    hydrationMl: Math.round(toNumber(draft.hydrationMl)),
  };

  const create = () =>
    startTransition(async () => {
      const product = {
        name: draft.name.trim(),
        brand: draft.brand.trim(),
        category: draft.category,
        ...values,
      };
      const outcome = await createProductAction(scope, product);
      if (outcome.id === undefined) {
        setError(outcome.error ?? 'Ce produit n’a pas pu être créé.');
        return;
      }
      setError(null);
      setDraft(EMPTY_DRAFT);
      onCreated({
        id: outcome.id,
        name: product.brand === '' ? product.name : `${product.brand} ${product.name}`,
        category: product.category,
        ...values,
        imageUrl: null,
      });
    });

  const field = (
    key: keyof typeof EMPTY_DRAFT,
    label: string,
    inputMode?: 'decimal' | 'numeric',
    placeholder?: string,
  ) => (
    <div className="pk-field">
      <label className="pk-field-label" htmlFor={`${id}-${key}`}>
        {label}
      </label>
      <input
        id={`${id}-${key}`}
        className="pk-input"
        value={draft[key]}
        inputMode={inputMode}
        placeholder={placeholder}
        autoComplete="off"
        onChange={(event) => setDraft({ ...draft, [key]: event.target.value })}
      />
    </div>
  );

  return (
    <div
      className="pc-create"
      onKeyDown={(event) => {
        // Entrée dans un champ crée le produit, sans soumettre un formulaire parent.
        if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
          event.preventDefault();
          if (!pending && draft.name.trim() !== '') create();
        }
      }}
    >
      {onSearchInstead === undefined ? null : (
        <p className="pc-create-hint">
          Ton produit est peut-être déjà dans le catalogue PLUKA, avec sa photo et ses valeurs.{' '}
          <button
            type="button"
            className="pk-link pc-link-button"
            onClick={() => onSearchInstead(draft.name.trim())}
          >
            Vérifie d’abord le catalogue
          </button>
        </p>
      )}

      <div className="pc-create-layout">
        <div className="pc-create-fields">
          {field('name', 'Nom', undefined, 'Gel maison, compote…')}
          {field('brand', 'Marque (facultatif)')}
          <div className="pk-field">
            <label className="pk-field-label" htmlFor={`${id}-category`}>
              Type
            </label>
            <select
              id={`${id}-category`}
              className="pk-input"
              value={draft.category}
              onChange={(event) => setDraft({ ...draft, category: event.target.value })}
            >
              {NUTRITION_CATEGORY_LABELS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="pc-create-values">
            {field('carbsG', 'Glucides (g)', 'decimal', '0')}
            {field('sodiumMg', 'Sodium (mg)', 'numeric', '0')}
            {field('caffeineMg', 'Caféine (mg)', 'numeric', '0')}
            {field('hydrationMl', 'Volume (ml)', 'numeric', 'boissons')}
          </div>
          <p className="pk-field-hint">Les valeurs d’une portion, telles que tu la prends.</p>
        </div>

        <div className="pc-preview" aria-label="Aperçu de la fiche">
          <p className="pc-preview-title">Aperçu</p>
          <div className="pc-card pc-card-preview">
            <ProductPhoto url={null} className="pc-photo" />
            <div className="pc-card-text">
              {draft.brand.trim() === '' ? null : (
                <span className="pc-brand">{draft.brand.trim()}</span>
              )}
              <span className="pc-name">
                {draft.name.trim() === '' ? 'Ton produit' : draft.name.trim()}
              </span>
              <span className="pc-values">
                {nutritionCategoryLabel(draft.category)} · {productValueChips(values).join(' · ')}
              </span>
            </div>
            <span className="pc-owned">Mon produit</span>
          </div>
        </div>
      </div>

      {error === null ? null : (
        <p className="pk-field-error" role="alert">
          {error}
        </p>
      )}
      <button
        type="button"
        className="pk-btn pk-button-primary pc-create-submit"
        onClick={create}
        disabled={pending || draft.name.trim() === ''}
      >
        {createLabel}
      </button>
    </div>
  );
}
