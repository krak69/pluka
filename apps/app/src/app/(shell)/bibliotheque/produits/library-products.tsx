'use client';

import { useState, useTransition } from 'react';

import { setProductVolumeAction } from '@/app/(shell)/courses/[participantRaceId]/plan/nutrition-actions';
import {
  ProductAdder,
  VolumeField,
} from '@/app/(shell)/courses/[participantRaceId]/plan/nutrition-products-step';

/**
 * Enrichir sa banque depuis la bibliothèque : les mêmes panneaux que la
 * modale Nutrition. L'action revalide la page, qui montre le produit ajouté.
 */
export function LibraryAdder() {
  const [added, setAdded] = useState<string | null>(null);
  return (
    <div className="lp-adder">
      <ProductAdder
        scope={{ library: true }}
        onAdded={(product) => setAdded(product.name)}
        createLabel="Créer ce produit"
      />
      {added === null ? null : (
        <p className="lb-hint" role="status">
          {added} est dans tes produits nutrition.
        </p>
      )}
    </div>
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
