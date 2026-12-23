import { defineRepository } from '../repository.js';
import { unwrapMaybe } from '../results.js';

/*
 * « Mes produits nutrition » dans la bibliothèque — migration 0122 ;
 * 00_PRODUCT_SPEC §20 ; 04_ENTITLEMENTS §48.
 *
 * Les produits eux-mêmes se lisent par `myProductsRepository` (0104). Ce dépôt
 * ajoute ce que seule la bibliothèque montre : les favoris, où sert chaque
 * produit, et le retrait. Sous la session du coureur : la RLS de 0005 borne
 * chaque ligne à son propriétaire ; le droit de modifier (Pass Saison) se décide
 * dans le domaine.
 */

export interface NutritionProductUsageRecord {
  readonly userProductId: string;
  readonly kind: 'race' | 'outing';
  /** La participation, ou la sortie. */
  readonly targetId: string;
  /** Le nom de la course, ou celui de la sortie. */
  readonly label: string;
}

export interface NutritionLibraryRepository {
  favoriteIds(userId: string): Promise<readonly string[]>;
  setFavorite(userId: string, userProductId: string, favorite: boolean): Promise<void>;
  /** Les stratégies activées du coureur de la session, produit par produit. */
  usage(): Promise<readonly NutritionProductUsageRecord[]>;
  /** Retire un produit de la banque et de toutes ses stratégies (0122). */
  remove(userProductId: string): Promise<void>;
}

export const nutritionLibraryRepository = defineRepository<NutritionLibraryRepository>(
  (context) => ({
    async favoriteIds(userId) {
      const rows = unwrapMaybe(
        await context.client
          .from('user_nutrition_products')
          .select('id')
          .eq('user_id', userId)
          .eq('favorite', true),
        'user_nutrition_products.favorites',
      );
      return (rows ?? []).map((row) => row.id);
    },

    async setFavorite(userId, userProductId, favorite) {
      unwrapMaybe(
        await context.client
          .from('user_nutrition_products')
          .update({ favorite, updated_at: new Date().toISOString() })
          .eq('id', userProductId)
          .eq('user_id', userId),
        'user_nutrition_products.setFavorite',
      );
    },

    async usage() {
      const rows = unwrapMaybe(
        await context.client.rpc('my_nutrition_product_usage'),
        'my_nutrition_product_usage',
      );
      return (rows ?? []).flatMap((row) =>
        row.kind === 'race' || row.kind === 'outing'
          ? [
              {
                userProductId: row.user_product_id,
                kind: row.kind,
                targetId: row.target_id,
                label: row.label,
              },
            ]
          : [],
      );
    },

    async remove(userProductId) {
      unwrapMaybe(
        await context.client.rpc('remove_my_nutrition_product', {
          p_user_product_id: userProductId,
        }),
        'remove_my_nutrition_product',
      );
    },
  }),
);
