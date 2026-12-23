'use server';

import {
  addCatalogueProduct,
  addLibraryCatalogueProduct,
  addOutingCatalogueProduct,
  applyNutritionToActivePlan,
  createLibraryNutritionProduct,
  createMyNutritionProduct,
  createOutingNutritionProduct,
  placeNutritionOrphan,
  disableNutrition,
  DomainError,
  EntitlementError,
  saveNutritionSettings,
  resetNutritionMilestone,
  searchLibraryNutritionCatalogue,
  searchNutritionCatalogue,
  searchOutingNutritionCatalogue,
  setNutritionMilestoneItems,
  setLibraryNutritionProductVolume,
  setNutritionProductVolume,
  setOutingNutritionProductVolume,
  setNutritionRefillPoint,
  setNutritionReserve,
  setNutritionSupplyPoint,
  sendNutritionToAssistant,
  setAidNote,
  setNutritionAidDrink,
  type CatalogueFilter,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';

import type { ActionState } from '@/app/actions';
import { assistanceContext } from '@/lib/assistance';
import { nutritionLibraryContext } from '@/lib/library';
import { nutritionContext, outingNutritionContext } from '@/lib/nutrition';
import { CONDITION_PROBLEMS, conditionsFromForm } from '@/lib/nutrition-conditions';
import { requireSession } from '@/lib/session';

/**
 * Nutrition sur la page Plan — prototype `activateNut`, `nutStepConfig`.
 * Le client n'envoie que des nombres et des choix ; le droit (Race Pass), la
 * propriété et le Plan actif se décident dans le domaine et la base (0102, 0103).
 */

function number(form: FormData, name: string): number {
  const raw = String(form.get(name) ?? '')
    .trim()
    .replace(',', '.');
  return raw === '' ? Number.NaN : Number(raw);
}

function pathOf(participantRaceId: string): string {
  return `/courses/${participantRaceId}/plan`;
}

/**
 * D'où l'on enrichit « Mes produits nutrition » : la modale d'une course ou
 * d'une sortie (00 §19.3), ou la bibliothèque (00 §20). La banque est la même ;
 * le droit d'y ajouter vient du contexte — le Race Pass de la course, le droit
 * de modifier la sortie, ou le Pass Saison dans la bibliothèque (04 §48).
 */
export type NutritionScope = StrategyScope | { readonly library: true };

/** La course ou la sortie dont une stratégie Nutrition se règle. */
export type StrategyScope = { readonly participantRaceId: string } | { readonly outingId: string };

const LIBRARY_PATH = '/bibliotheque/produits';

function scopePath(scope: NutritionScope): string {
  if ('library' in scope) return LIBRARY_PATH;
  return 'outingId' in scope
    ? `/sorties/${scope.outingId}/nutrition`
    : pathOf(scope.participantRaceId);
}

/** Ce qu'un refus de droit dit au coureur, selon d'où il ajoute. */
function productRightMessage(scope: NutritionScope, verb: 'Ajouter' | 'Créer'): string {
  if ('library' in scope) {
    return `${verb} des produits depuis ta bibliothèque fait partie du Pass Saison. Avec le Race Pass, fais-le depuis la Nutrition de ta course.`;
  }
  return 'outingId' in scope
    ? `${verb} des produits sur une sortie demande le Race Pass de sa course, ou le Pass Saison.`
    : `${verb} des produits fait partie de la stratégie Nutrition, avec le Race Pass.`;
}

export async function saveNutritionAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const participantRaceId = String(form.get('participantRaceId') ?? '');
  const session = await requireSession(pathOf(participantRaceId));
  const caffeine = String(form.get('caffeineTotalMg') ?? '').trim();
  const mode = String(form.get('placementMode') ?? 'smart');
  // Temps chaud, froid, nuit (0112) : lus et convertis ici, côté serveur.
  const conditions = form.has('conditionsStep') ? conditionsFromForm(form) : null;
  if (conditions !== null && 'error' in conditions) return { error: conditions.error };

  try {
    await saveNutritionSettings(nutritionContext(session), {
      participantRaceId,
      carbsGPerHour: number(form, 'carbsGPerHour'),
      hydrationMlPerHour: Math.round(number(form, 'hydrationMlPerHour')),
      sodiumMgPerHour: Math.round(number(form, 'sodiumMgPerHour')),
      caffeineTotalMg: caffeine === '' ? null : Math.round(number(form, 'caffeineTotalMg')),
      waterSharePercent: number(form, 'waterSharePercent'),
      density: String(form.get('density') ?? 'auto'),
      aidBuffer: form.get('aidBuffer') === 'on',
      placementMode: mode,
      intervalMinutes: mode === 'interval' ? Math.round(number(form, 'intervalMinutes')) : null,
      // L'étape « produits » de la modale envoie toujours sa sélection, même vide.
      ...(form.has('productsStep')
        ? { productIds: form.getAll('productIds').map((value) => String(value)) }
        : {}),
      ...(form.has('flaskCount')
        ? {
            containers: {
              flaskCount: Math.round(number(form, 'flaskCount')),
              flaskCapacityMl: Math.round(number(form, 'flaskCapacityMl')),
              bladderMl:
                form.get('bladder') === 'on' ? Math.round(number(form, 'bladderMl')) : null,
            },
          }
        : {}),
      ...(conditions === null
        ? {}
        : { conditions: conditions.conditions, caffeineSpread: conditions.caffeineSpread }),
    });
  } catch (error) {
    if (error instanceof EntitlementError) {
      return {
        error: 'Ta stratégie Nutrition fait partie de la préparation complète, avec le Race Pass.',
      };
    }
    const problem =
      error instanceof DomainError ? CONDITION_PROBLEMS[error.details['reason'] ?? ''] : undefined;
    if (problem !== undefined) return { error: problem };
    if (error instanceof DomainError && error.code === 'validation') {
      return { error: 'Vérifie tes objectifs : des nombres positifs, sans unité.' };
    }
    if (error instanceof DomainError && error.code === 'invalid_state') {
      return { error: 'Construis d’abord ton Plan : la Nutrition se cale sur lui.' };
    }
    console.error('nutrition : réglage refusé', {
      code: error instanceof DomainError ? error.code : 'inconnu',
    });
    return { error: 'Tes objectifs n’ont pas pu être enregistrés. Réessaie dans un instant.' };
  }

  revalidatePath(pathOf(participantRaceId));
  return {};
}

export async function disableNutritionAction(form: FormData): Promise<void> {
  const participantRaceId = String(form.get('participantRaceId') ?? '');
  const session = await requireSession(pathOf(participantRaceId));
  await disableNutrition(nutritionContext(session), { participantRaceId }).catch(
    (error: unknown) => {
      console.error('nutrition : désactivation refusée', {
        code: error instanceof DomainError ? error.code : 'inconnu',
      });
    },
  );
  revalidatePath(pathOf(participantRaceId));
}

/**
 * Étape « Quels produits veux-tu utiliser ? » — prototype `nutStepProducts`.
 * Pas de stock : « Mes produits nutrition » est une liste, sans quantités.
 */

export interface PickableProduct {
  readonly id: string;
  readonly name: string;
  readonly category: string;
  readonly carbsG: number;
  readonly sodiumMg: number;
  readonly caffeineMg: number;
  readonly hydrationMl: number;
  /** La photo de sa fiche du catalogue, pour le reconnaître ; nulle pour un produit personnel. */
  readonly imageUrl: string | null;
}

/** Un résultat du catalogue, avec la photo de sa fiche quand elle en a une. */
export interface CatalogueResult extends PickableProduct {
  readonly catalogueId: string;
  readonly brand: string | null;
  /** Le nom seul et la saveur seule, pour la fiche de la recherche. */
  readonly productName: string;
  readonly variant: string | null;
  /** Déjà dans « Mes produits nutrition ». */
  readonly owned: boolean;
}

export interface CatalogueSearch {
  readonly products: readonly CatalogueResult[];
  /** Plus de fiches que la limite : préciser la recherche. */
  readonly limited: boolean;
  /** La recherche n'a pas pu se faire (droit, réseau) : l'écran le dit. */
  readonly failed?: boolean;
}

/**
 * Le catalogue validé : un aperçu sans texte, sinon chaque mot tapé dans la
 * marque, le nom ou la saveur, sans accents ni casse. Un filtre borne à une
 * famille ; une valeur inconnue est ignorée par le domaine (Zod).
 */
export async function searchCatalogueAction(
  scope: NutritionScope,
  query: string,
  filter?: CatalogueFilter,
): Promise<CatalogueSearch> {
  const session = await requireSession(scopePath(scope));
  const search = { query, ...(filter === undefined ? {} : { filter }) };
  try {
    const result =
      'library' in scope
        ? await searchLibraryNutritionCatalogue(nutritionLibraryContext(session), search)
        : 'outingId' in scope
          ? await searchOutingNutritionCatalogue(outingNutritionContext(session), {
              outingId: scope.outingId,
              ...search,
            })
          : await searchNutritionCatalogue(nutritionContext(session), {
              participantRaceId: scope.participantRaceId,
              ...search,
            });
    return {
      limited: result.limited,
      products: result.products.map((row) => ({
        id: row.id,
        catalogueId: row.id,
        name: row.brand === null ? row.name : `${row.brand} ${row.name}`,
        brand: row.brand,
        productName: row.productName,
        variant: row.variant,
        owned: row.owned,
        category: row.category,
        carbsG: row.carbsG,
        sodiumMg: row.sodiumMg,
        caffeineMg: row.caffeineMg,
        hydrationMl: row.hydrationMl,
        imageUrl: row.imageUrl,
      })),
    };
  } catch {
    return { products: [], limited: false, failed: true };
  }
}

export async function addCatalogueProductAction(
  scope: NutritionScope,
  catalogueProductId: string,
): Promise<{ readonly id?: string; readonly error?: string }> {
  const session = await requireSession(scopePath(scope));
  try {
    const id =
      'library' in scope
        ? await addLibraryCatalogueProduct(nutritionLibraryContext(session), {
            catalogueProductId,
          })
        : 'outingId' in scope
          ? await addOutingCatalogueProduct(outingNutritionContext(session), {
              outingId: scope.outingId,
              catalogueProductId,
            })
          : await addCatalogueProduct(nutritionContext(session), {
              participantRaceId: scope.participantRaceId,
              catalogueProductId,
            });
    if ('library' in scope) revalidatePath(LIBRARY_PATH);
    return { id };
  } catch (error) {
    return {
      error:
        error instanceof EntitlementError
          ? productRightMessage(scope, 'Ajouter')
          : 'Ce produit n’a pas pu être ajouté. Réessaie dans un instant.',
    };
  }
}

export async function createProductAction(
  scope: NutritionScope,
  product: {
    readonly name: string;
    readonly brand: string;
    readonly category: string;
    readonly carbsG: number;
    readonly sodiumMg: number;
    readonly caffeineMg: number;
    readonly hydrationMl: number;
  },
): Promise<{ readonly id?: string; readonly error?: string }> {
  const session = await requireSession(scopePath(scope));
  try {
    const id =
      'library' in scope
        ? await createLibraryNutritionProduct(nutritionLibraryContext(session), product)
        : 'outingId' in scope
          ? await createOutingNutritionProduct(outingNutritionContext(session), {
              outingId: scope.outingId,
              ...product,
            })
          : await createMyNutritionProduct(nutritionContext(session), {
              participantRaceId: scope.participantRaceId,
              ...product,
            });
    if ('library' in scope) revalidatePath(LIBRARY_PATH);
    return { id };
  } catch (error) {
    if (error instanceof DomainError && error.code === 'validation') {
      return { error: 'Donne un nom et des valeurs positives par portion.' };
    }
    return {
      error:
        error instanceof EntitlementError
          ? productRightMessage(scope, 'Créer')
          : 'Ce produit n’a pas pu être créé. Réessaie dans un instant.',
    };
  }
}

export async function setProductVolumeAction(
  scope: NutritionScope,
  userProductId: string,
  hydrationMl: number,
): Promise<{ readonly error?: string }> {
  const session = await requireSession(scopePath(scope));
  try {
    if ('library' in scope) {
      await setLibraryNutritionProductVolume(nutritionLibraryContext(session), {
        userProductId,
        hydrationMl,
      });
      revalidatePath(LIBRARY_PATH);
    } else if ('outingId' in scope) {
      await setOutingNutritionProductVolume(outingNutritionContext(session), {
        outingId: scope.outingId,
        userProductId,
        hydrationMl,
      });
    } else {
      await setNutritionProductVolume(nutritionContext(session), {
        participantRaceId: scope.participantRaceId,
        userProductId,
        hydrationMl,
      });
    }
    return {};
  } catch {
    return { error: 'Indique un volume entre 50 et 3000 ml.' };
  }
}

/**
 * Modifier les produits d'une prise — NUTRITION_ENGINE §57, §58 (0106).
 * Les produits choisis par le coureur sont gardés ; le reste s'ajuste.
 */
export async function setMilestoneItemsAction(
  participantRaceId: string,
  stableKey: string,
  items: readonly { readonly userProductId: string; readonly quantity: number }[],
): Promise<{ readonly error?: string }> {
  const session = await requireSession(pathOf(participantRaceId));
  try {
    await setNutritionMilestoneItems(nutritionContext(session), {
      participantRaceId,
      stableKey,
      items: items.map((item) => ({ userProductId: item.userProductId, quantity: item.quantity })),
    });
  } catch (error) {
    if (error instanceof EntitlementError) {
      return {
        error: 'Modifier tes prises fait partie de la stratégie Nutrition, avec le Race Pass.',
      };
    }
    if (error instanceof DomainError && error.code === 'invalid_state') {
      return { error: 'Cette prise a changé avec ton Plan : recharge la page.' };
    }
    console.error('nutrition : prise non modifiée', {
      code: error instanceof DomainError ? error.code : 'inconnu',
    });
    return { error: 'Cette prise n’a pas pu être modifiée. Réessaie dans un instant.' };
  }
  revalidatePath(pathOf(participantRaceId));
  return {};
}

export async function resetMilestoneAction(
  participantRaceId: string,
  stableKey: string,
): Promise<{ readonly error?: string }> {
  const session = await requireSession(pathOf(participantRaceId));
  try {
    await resetNutritionMilestone(nutritionContext(session), { participantRaceId, stableKey });
  } catch {
    return { error: 'La proposition PLUKA n’a pas pu revenir. Réessaie dans un instant.' };
  }
  revalidatePath(pathOf(participantRaceId));
  return {};
}

/**
 * « Appliquer au nouveau Plan » — §61, §66 (0111) : le coureur a vu ce qui
 * change, sa stratégie passe sur la version active du Plan.
 */
export async function applyNutritionAction(
  participantRaceId: string,
): Promise<{ readonly error?: string }> {
  const session = await requireSession(pathOf(participantRaceId));
  try {
    await applyNutritionToActivePlan(nutritionContext(session), { participantRaceId });
  } catch (error) {
    if (error instanceof EntitlementError) {
      return {
        error: 'Valider ta stratégie fait partie de la stratégie Nutrition, avec le Race Pass.',
      };
    }
    console.error('nutrition : validation refusée', {
      code: error instanceof DomainError ? error.code : 'inconnu',
    });
    return { error: 'Ta stratégie n’a pas pu être validée. Recharge la page, puis réessaie.' };
  }
  revalidatePreparation(participantRaceId);
  return {};
}

/** « Placer à une prise » — N27 (0111) : les produits d'une prise sans place vont sur une autre. */
export async function placeOrphanAction(
  participantRaceId: string,
  stableKey: string,
  targetKey: string,
): Promise<{ readonly error?: string }> {
  const session = await requireSession(pathOf(participantRaceId));
  try {
    await placeNutritionOrphan(nutritionContext(session), {
      participantRaceId,
      stableKey,
      targetKey,
    });
  } catch (error) {
    if (error instanceof EntitlementError) {
      return {
        error: 'Modifier tes prises fait partie de la stratégie Nutrition, avec le Race Pass.',
      };
    }
    if (error instanceof DomainError && error.code === 'invalid_state') {
      return {
        error:
          'Ces produits ne tiennent pas sur cette prise (5 portions et 6 produits au plus), ou elle a changé : choisis-en une autre, ou recharge la page.',
      };
    }
    console.error('nutrition : prise non replacée', {
      code: error instanceof DomainError ? error.code : 'inconnu',
    });
    return { error: 'Ces produits n’ont pas pu être replacés. Réessaie dans un instant.' };
  }
  revalidatePreparation(participantRaceId);
  return {};
}

/** « Je remplis ici » ou non, à un ravitaillement — §33, §34 (0107). */
export async function setRefillPointAction(
  participantRaceId: string,
  raceWaypointId: string,
  refill: boolean,
): Promise<{ readonly error?: string }> {
  const session = await requireSession(pathOf(participantRaceId));
  try {
    await setNutritionRefillPoint(nutritionContext(session), {
      participantRaceId,
      raceWaypointId,
      refill,
    });
  } catch (error) {
    if (error instanceof EntitlementError) {
      return {
        error: 'Régler tes flasques fait partie de la stratégie Nutrition, avec le Race Pass.',
      };
    }
    return { error: 'Ce point n’a pas pu être modifié. Réessaie dans un instant.' };
  }
  revalidatePath(pathOf(participantRaceId));
  return {};
}

/** Les écrans qui montrent ce qui est réparti : le Plan, les sacs, l'Assistance. */
function revalidatePreparation(participantRaceId: string): void {
  revalidatePath(pathOf(participantRaceId));
  revalidatePath(`/courses/${participantRaceId}/preparation/sacs`);
  revalidatePath(`/courses/${participantRaceId}/assistance`);
}

const PREPARATION_LOCKED =
  'Préparer tes produits fait partie de la stratégie Nutrition, avec le Race Pass.';

/** La réserve de sécurité — §49 (0108). */
export async function setReserveAction(
  participantRaceId: string,
  reservePercent: number,
): Promise<{ readonly error?: string }> {
  const session = await requireSession(pathOf(participantRaceId));
  try {
    await setNutritionReserve(nutritionContext(session), { participantRaceId, reservePercent });
  } catch (error) {
    if (error instanceof EntitlementError) return { error: PREPARATION_LOCKED };
    if (error instanceof DomainError) return { error: 'Indique une réserve entre 0 et 100 %.' };
    return { error: 'La réserve n’a pas pu être enregistrée. Réessaie dans un instant.' };
  }
  revalidatePreparation(participantRaceId);
  return {};
}

/** D'où viennent les produits après un ravitaillement ; nul, automatique — §53 (0108). */
export async function setSupplyPointAction(
  participantRaceId: string,
  raceWaypointId: string,
  source: 'start' | 'bag' | 'assistance' | null,
): Promise<{ readonly error?: string }> {
  const session = await requireSession(pathOf(participantRaceId));
  try {
    await setNutritionSupplyPoint(nutritionContext(session), {
      participantRaceId,
      raceWaypointId,
      source,
    });
  } catch (error) {
    if (error instanceof EntitlementError) return { error: PREPARATION_LOCKED };
    return { error: 'Ce point n’a pas pu être modifié. Réessaie dans un instant.' };
  }
  revalidatePreparation(participantRaceId);
  return {};
}

/**
 * « Envoyer à mon accompagnant » : fige sur sa page la liste Nutrition de ce
 * rendez-vous, telle que la stratégie la calcule maintenant (0109, §55).
 */
export async function sendNutritionAction(
  participantRaceId: string,
  rendezvousId: string,
): Promise<{ readonly error?: string }> {
  const session = await requireSession(pathOf(participantRaceId));
  try {
    await sendNutritionToAssistant(assistanceContext(session), { participantRaceId, rendezvousId });
  } catch (error) {
    if (error instanceof EntitlementError) {
      return { error: 'Préparer ton Assistance fait partie du Race Pass.' };
    }
    return { error: 'La liste n’a pas pu être envoyée. Réessaie dans un instant.' };
  }
  revalidatePreparation(participantRaceId);
  return {};
}

/** « Je prends la boisson du ravito ici », ou non — §32 (0110). */
export async function setAidDrinkAction(
  participantRaceId: string,
  raceWaypointId: string,
  use: boolean,
): Promise<{ readonly error?: string }> {
  const session = await requireSession(pathOf(participantRaceId));
  try {
    await setNutritionAidDrink(nutritionContext(session), {
      participantRaceId,
      raceWaypointId,
      use,
    });
  } catch (error) {
    if (error instanceof EntitlementError) return { error: PREPARATION_LOCKED };
    return { error: 'Ce point n’a pas pu être modifié. Réessaie dans un instant.' };
  }
  revalidatePreparation(participantRaceId);
  return {};
}

/** La note du coureur sur un ravitaillement qui n'annonce rien — §32 (0110). */
export async function setAidNoteAction(
  participantRaceId: string,
  raceWaypointId: string,
  kinds: readonly string[],
  note: string,
): Promise<{ readonly error?: string }> {
  const session = await requireSession(pathOf(participantRaceId));
  try {
    await setAidNote(nutritionContext(session), {
      participantRaceId,
      raceWaypointId,
      kinds,
      note: note.trim() === '' ? null : note.trim(),
    });
  } catch (error) {
    if (error instanceof EntitlementError) return { error: PREPARATION_LOCKED };
    if (error instanceof DomainError) return { error: 'Ta note fait 200 caractères au plus.' };
    return { error: 'Ta note n’a pas pu être enregistrée. Réessaie dans un instant.' };
  }
  revalidatePreparation(participantRaceId);
  revalidatePath(`/courses/${participantRaceId}/course`);
  return {};
}
