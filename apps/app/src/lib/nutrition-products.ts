/**
 * Les produits nutrition du coureur, mis en mots — partagé par la modale
 * Nutrition et la bibliothèque (« Mes produits nutrition », 0104, 0122).
 */

/** Les types qu'un coureur choisit pour un produit personnel, dans cet ordre. */
export const NUTRITION_CATEGORY_LABELS: readonly (readonly [string, string])[] = [
  ['gel', 'Gel'],
  ['drink', 'Boisson'],
  ['bar', 'Barre'],
  ['chew', 'Pâte de fruits'],
  ['puree', 'Purée'],
  ['solid', 'Solide'],
  ['salty', 'Salé'],
  ['capsule', 'Capsule de sel'],
  ['electrolyte', 'Électrolytes'],
  ['other', 'Autre'],
];

const LABELS = new Map<string, string>([
  ...NUTRITION_CATEGORY_LABELS,
  ['generic_aid', 'Ravitaillement'],
]);

export function nutritionCategoryLabel(category: string): string {
  return LABELS.get(category) ?? 'Autre';
}

export interface ProductValues {
  readonly carbsG: number;
  readonly sodiumMg: number;
  readonly caffeineMg: number;
  readonly hydrationMl: number;
}

/** Ce qu'apporte une portion, comme les puces du prototype : « 25 g glucides ». */
export function productValueChips(product: ProductValues): readonly string[] {
  const chips: string[] = [];
  if (product.carbsG > 0) chips.push(`${String(Math.round(product.carbsG))} g glucides`);
  if (product.sodiumMg > 0) chips.push(`${String(product.sodiumMg)} mg sodium`);
  if (product.caffeineMg > 0) chips.push(`${String(product.caffeineMg)} mg caféine`);
  if (product.hydrationMl > 0) chips.push(`pour ${String(product.hydrationMl)} ml`);
  return chips.length === 0 ? ['Aucune valeur renseignée'] : chips;
}
