'use client';

import { useId, useRef, useState, useTransition } from 'react';

import { setProductVolumeAction } from '@/app/(shell)/courses/[participantRaceId]/plan/nutrition-actions';
import { VolumeField } from '@/app/(shell)/courses/[participantRaceId]/plan/nutrition-products-step';
import { Icon } from '@/components/icon';
import { CatalogueBrowser, CustomProductForm } from '@/components/product-catalogue';

type Modal = { readonly kind: 'search' | 'create'; readonly text: string } | null;

/**
 * « Ajouter un produit » et « Créer un produit personnel », en haut de la
 * bibliothèque, chacun dans sa modale (décisions produit du 2026-12-12). Les
 * actions revalident la page : les produits ajoutés apparaissent derrière la
 * modale, qui reste ouverte pour en ajouter d'autres.
 */
export function LibraryProductActions() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [session, setSession] = useState(0);
  const [added, setAdded] = useState<readonly string[]>([]);
  const titleId = useId();

  const open = (kind: 'search' | 'create', text = '') => {
    setSession((current) => current + 1);
    setAdded([]);
    setModal({ kind, text });
    if (dialog.current?.open !== true) dialog.current?.showModal();
  };
  const close = () => dialog.current?.close();

  const title = modal?.kind === 'create' ? 'Créer un produit personnel' : 'Ajouter un produit';
  const summary =
    added.length === 0
      ? null
      : added.length === 1
        ? `${added[0] ?? ''} est dans tes produits.`
        : `${String(added.length)} produits ajoutés à tes produits.`;

  return (
    <>
      <div className="lp-actions">
        <button type="button" className="pk-btn pk-button-primary" onClick={() => open('search')}>
          <Icon name="MagnifyingGlass" size={16} /> Ajouter un produit
        </button>
        <button type="button" className="pk-btn pk-button-secondary" onClick={() => open('create')}>
          <Icon name="Plus" size={16} /> Créer un produit personnel
        </button>
      </div>

      <dialog
        ref={dialog}
        className="nu-dialog pc-dialog"
        aria-labelledby={titleId}
        onClose={() => setModal(null)}
      >
        {modal === null ? null : (
          <div className="nu-dialog-form">
            {modal.kind === 'search' ? (
              <CatalogueBrowser
                key={session}
                scope={{ library: true }}
                initialQuery={modal.text}
                autoFocus
                onAdded={(product) => setAdded((current) => [...current, product.name])}
                onCreateInstead={(text) => open('create', text)}
                layout={({ controls, results }) => (
                  <>
                    <header className="nu-dialog-head pc-dialog-head">
                      <div className="pc-dialog-top">
                        <div className="nu-dialog-heading">
                          <p className="nu-dialog-eyebrow">Catalogue PLUKA</p>
                          <h2 id={titleId} className="nu-dialog-title">
                            {title}
                          </h2>
                        </div>
                        <button
                          type="button"
                          className="ap-drawer-close nu-dialog-close"
                          aria-label="Fermer"
                          onClick={close}
                        >
                          <Icon name="X" size={18} />
                        </button>
                      </div>
                      {controls}
                    </header>
                    <div className="nu-dialog-scroll">{results}</div>
                    <footer className="nu-dialog-foot pc-dialog-foot">
                      <p className="nu-dialog-note" role="status">
                        {summary ?? 'Ajoute autant de produits que tu veux, puis ferme.'}
                      </p>
                      <button type="button" className="pk-btn pk-button-secondary" onClick={close}>
                        Terminé
                      </button>
                    </footer>
                  </>
                )}
              />
            ) : (
              <>
                <header className="nu-dialog-head">
                  <div className="nu-dialog-heading">
                    <p className="nu-dialog-eyebrow">Mes produits nutrition</p>
                    <h2 id={titleId} className="nu-dialog-title">
                      {title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    className="ap-drawer-close nu-dialog-close"
                    aria-label="Fermer sans créer"
                    onClick={close}
                  >
                    <Icon name="X" size={18} />
                  </button>
                </header>
                <div className="nu-dialog-scroll">
                  <CustomProductForm
                    key={session}
                    scope={{ library: true }}
                    createLabel="Créer ce produit"
                    initialName={modal.text}
                    onCreated={close}
                    onSearchInstead={(text) => open('search', text)}
                  />
                </div>
              </>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}

/** Une boisson en poudre sans volume ne compte pas (NUTRITION_ENGINE §29) : on le demande ici. */
export function LibraryVolume({
  product,
}: {
  readonly product: {
    readonly id: string;
    readonly name: string;
    readonly category: string;
    readonly carbsG: number;
    readonly sodiumMg: number;
    readonly caffeineMg: number;
    readonly hydrationMl: number;
  };
}) {
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  return (
    <>
      <VolumeField
        product={product}
        onSave={(milliliters) =>
          startTransition(async () => {
            const outcome = await setProductVolumeAction(
              { library: true },
              product.id,
              milliliters,
            );
            setError(outcome.error ?? null);
          })
        }
      />
      {error === null ? null : (
        <p className="pk-field-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
