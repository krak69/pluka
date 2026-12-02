'use server';

import {
  DomainError,
  hideCommunityContent,
  keepCommunityContent,
  restoreCommunityContent,
  setCommunityThreadCategory,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';

import { communityContext, communityEnabled } from '@/lib/community';
import { requireSession } from '@/lib/session';

/**
 * Modérer la Communauté — 03_PRIVACY_RLS §55 ; 05_ROUTES_FLOWS §6.5 ; 0116.
 *
 * Masquer, rétablir, garder en ligne : depuis l'onglet Communauté de l'espace
 * organisateur comme depuis une discussion. La base vérifie que le compte
 * modère l'édition du contenu et journalise le geste ; rien ici ne le décide.
 */

export interface ModerationState {
  readonly error?: string;
  /** Masquer : le motif ou la précision refusés, chacun sous son champ (AGENTS §61). */
  readonly fieldErrors?: Readonly<Record<string, string>>;
  readonly done?: boolean;
}

export type ModerationGesture = 'hide' | 'restore' | 'keep';

const GESTURES = {
  hide: hideCommunityContent,
  restore: restoreCommunityContent,
  keep: keepCommunityContent,
} as const;

const FALLBACK: Readonly<Record<ModerationGesture, string>> = {
  hide: 'Le contenu n’a pas pu être masqué. Réessaie.',
  restore: 'Le contenu n’a pas pu être rétabli. Réessaie.',
  keep: 'Les signalements n’ont pas pu être classés. Réessaie.',
};

function text(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

/** Une réponse quand le formulaire en nomme une, sinon le sujet ; le domaine valide les deux. */
function targetOf(form: FormData): { threadId: string } | { postId: string } {
  const postId = text(form, 'postId');
  return postId === '' ? { threadId: text(form, 'threadId') } : { postId };
}

function isGesture(value: string): value is ModerationGesture {
  return value === 'hide' || value === 'restore' || value === 'keep';
}

function failure(error: unknown, gesture: ModerationGesture): ModerationState {
  if (error instanceof DomainError) {
    switch (error.code) {
      case 'forbidden':
        return {
          error: 'Seuls l’owner et l’admin de l’organisation modèrent cette Communauté.',
        };
      case 'invalid_state':
        return { error: 'Ce contenu a été supprimé par son auteur : il ne se rétablit pas.' };
      case 'validation':
        return Object.keys(error.details).length > 0
          ? { error: 'Vérifie le motif.', fieldErrors: error.details }
          : { error: FALLBACK[gesture] };
      default:
        break;
    }
  }
  console.error('communauté : modération refusée', {
    gesture,
    code: error instanceof DomainError ? error.code : 'inconnu',
  });
  return { error: FALLBACK[gesture] };
}

export async function moderateCommunityContentAction(
  _previous: ModerationState,
  form: FormData,
): Promise<ModerationState> {
  if (!communityEnabled()) return { error: 'La Communauté n’est pas ouverte pour l’instant.' };
  const gesture = text(form, 'gesture');
  if (!isGesture(gesture)) return { error: FALLBACK.hide };

  const session = await requireSession('/communaute');
  // Masquer porte le motif montré à l'auteur et une précision facultative (0117).
  const input =
    gesture === 'hide' && text(form, 'reason') !== ''
      ? { target: targetOf(form), reason: text(form, 'reason'), note: text(form, 'note') }
      : { target: targetOf(form) };
  try {
    await GESTURES[gesture](communityContext(session), input);
  } catch (error) {
    return failure(error, gesture);
  }

  // La discussion, la liste des participants et l'onglet de l'organisation changent ensemble.
  revalidatePath('/communaute', 'layout');
  revalidatePath('/org', 'layout');
  return { done: true };
}

/** Corriger la catégorie d'un sujet mal classé (0118) : la modération seulement. */
export async function setThreadCategoryAction(
  _previous: ModerationState,
  form: FormData,
): Promise<ModerationState> {
  if (!communityEnabled()) return { error: 'La Communauté n’est pas ouverte pour l’instant.' };

  const session = await requireSession('/communaute');
  try {
    await setCommunityThreadCategory(communityContext(session), {
      threadId: text(form, 'threadId'),
      category: text(form, 'category'),
    });
  } catch (error) {
    if (error instanceof DomainError) {
      switch (error.code) {
        case 'forbidden':
          return {
            error: 'Seuls l’owner et l’admin de l’organisation modèrent cette Communauté.',
          };
        case 'invalid_state':
          return { error: 'Ce sujet a été supprimé par son auteur.' };
        case 'validation':
          return { error: 'Choisis une catégorie.', fieldErrors: error.details };
        default:
          break;
      }
    }
    console.error('communauté : catégorie non modifiée', {
      code: error instanceof DomainError ? error.code : 'inconnu',
    });
    return { error: 'La catégorie n’a pas pu être modifiée. Réessaie.' };
  }

  revalidatePath('/communaute', 'layout');
  revalidatePath('/org', 'layout');
  return { done: true };
}
