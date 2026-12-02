'use client';

import { useActionState } from 'react';

import {
  moderateCommunityContentAction,
  type ModerationGesture,
  type ModerationState,
} from '@/app/(shell)/communaute/moderation-actions';
import { Icon, type IconName } from '@/components/icon';

const INITIAL: ModerationState = {};

const LABELS: Readonly<
  Record<
    ModerationGesture,
    { readonly idle: string; readonly busy: string; readonly icon: IconName }
  >
> = {
  hide: { idle: 'Masquer', busy: 'Masquage…', icon: 'EyeSlash' },
  restore: { idle: 'Rétablir', busy: 'Rétablissement…', icon: 'Eye' },
  keep: { idle: 'Garder en ligne', busy: 'Classement…', icon: 'Check' },
};

/**
 * Un geste de modération (0116) : un bouton, sans confirmation — masquer se
 * rétablit, garder en ligne ne touche pas au contenu. Le refus s'affiche sous
 * le bouton ; un succès recharge l'écran, où le contenu a changé de liste.
 */
export function ModerationButton({
  gesture,
  threadId,
  postId,
  label,
  variant = 'secondary',
}: {
  readonly gesture: ModerationGesture;
  readonly threadId: string;
  readonly postId?: string | null | undefined;
  /** Un libellé propre au contexte : « Clore les signalements » pour un contenu supprimé. */
  readonly label?: string;
  readonly variant?: 'secondary' | 'quiet';
}) {
  const [state, act, pending] = useActionState(moderateCommunityContentAction, INITIAL);
  const text = LABELS[gesture];

  return (
    <form action={act} className="md-gesture">
      <input type="hidden" name="gesture" value={gesture} />
      <input type="hidden" name="threadId" value={threadId} />
      {postId === null || postId === undefined ? null : (
        <input type="hidden" name="postId" value={postId} />
      )}
      <button
        type="submit"
        className={
          variant === 'quiet' ? 'cm-gesture md-quiet' : 'pk-btn pk-button-secondary md-button'
        }
        disabled={pending}
      >
        <Icon name={text.icon} size={16} />
        {pending ? text.busy : (label ?? text.idle)}
      </button>
      {state.error === undefined ? null : (
        <p className="pk-field-error md-error" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
