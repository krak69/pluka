'use client';

import {
  COMMUNITY_CATEGORIES,
  COMMUNITY_MODERATION_NOTE_MAX,
  COMMUNITY_REPORT_REASONS,
  type CommunityCategory,
} from '@pluka/domain';
import { useActionState } from 'react';

import {
  moderateCommunityContentAction,
  setThreadCategoryAction,
  type ModerationGesture,
  type ModerationState,
} from '@/app/(shell)/communaute/moderation-actions';
import { Icon, type IconName } from '@/components/icon';
import {
  COMMUNITY_CATEGORY_LABELS,
  COMMUNITY_REPORT_REASON_LABELS,
  type CommunityReportReason,
} from '@/lib/community-format';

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

/**
 * Masquer, avec un motif (0117) : l'auteur du contenu le verra, avec la
 * précision s'il y en a une — c'est la raison qu'un hébergeur lui doit (DSA
 * art. 17). Replié tant qu'on ne l'ouvre pas ; sur un contenu signalé, le
 * motif le plus signalé est proposé.
 */
export function HideForm({
  threadId,
  postId,
  suggested,
  variant = 'secondary',
}: {
  readonly threadId: string;
  readonly postId?: string | null | undefined;
  readonly suggested?: CommunityReportReason | null | undefined;
  readonly variant?: 'secondary' | 'quiet';
}) {
  const [state, act, pending] = useActionState(moderateCommunityContentAction, INITIAL);
  const id = postId ?? threadId;
  const error = state.fieldErrors?.reason ?? state.fieldErrors?.note ?? state.error;

  return (
    <details className="cm-disclosure md-hide">
      <summary
        className={
          variant === 'quiet' ? 'cm-gesture md-quiet' : 'pk-btn pk-button-secondary md-button'
        }
      >
        <Icon name="EyeSlash" size={16} />
        Masquer
      </summary>
      <form action={act} className="cm-disclosure-body">
        <input type="hidden" name="gesture" value="hide" />
        <input type="hidden" name="threadId" value={threadId} />
        {postId === null || postId === undefined ? null : (
          <input type="hidden" name="postId" value={postId} />
        )}
        <fieldset className="cm-fieldset">
          <legend className="pk-label">Motif</legend>
          {COMMUNITY_REPORT_REASONS.map((reason) => (
            <label key={reason} className="cm-radio">
              <input
                type="radio"
                name="reason"
                value={reason}
                required
                defaultChecked={suggested === reason}
              />
              {COMMUNITY_REPORT_REASON_LABELS[reason]}
            </label>
          ))}
        </fieldset>
        <label htmlFor={`md-note-${id}`} className="pk-label">
          Une précision pour l’auteur (facultatif)
        </label>
        <textarea
          id={`md-note-${id}`}
          name="note"
          className="cm-input"
          rows={2}
          maxLength={COMMUNITY_MODERATION_NOTE_MAX}
        />
        <p className="cm-disclosure-text">
          L’auteur verra ce motif et cette précision&nbsp;; les participants ne verront plus le
          contenu.
        </p>
        {error === undefined ? null : (
          <p className="pk-field-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="pk-btn pk-button-secondary" disabled={pending}>
          {pending ? 'Masquage…' : 'Masquer ce contenu'}
        </button>
      </form>
    </details>
  );
}

/**
 * Corriger la catégorie d'un sujet (0118) : à côté de sa catégorie, pour la
 * modération seulement. Replié tant qu'on ne l'ouvre pas.
 */
export function CategoryForm({
  threadId,
  current,
}: {
  readonly threadId: string;
  readonly current: CommunityCategory;
}) {
  const [state, act, pending] = useActionState(setThreadCategoryAction, INITIAL);

  return (
    <details className="md-category">
      <summary className="md-category-toggle">
        <Icon name="PencilSimple" size={13} />
        Changer
        <span className="pk-visually-hidden"> la catégorie</span>
      </summary>
      <form action={act} className="cm-disclosure-body md-category-form">
        <input type="hidden" name="threadId" value={threadId} />
        <label htmlFor={`md-category-${threadId}`} className="pk-label">
          Catégorie du sujet
        </label>
        {/* La clé recrée le menu : il ne relit pas `defaultValue` après une mise à jour. */}
        <select
          key={current}
          id={`md-category-${threadId}`}
          name="category"
          className="pk-input"
          defaultValue={current}
        >
          {COMMUNITY_CATEGORIES.map((category) => (
            <option key={category} value={category}>
              {COMMUNITY_CATEGORY_LABELS[category]}
            </option>
          ))}
        </select>
        {state.error === undefined ? null : (
          <p className="pk-field-error" role="alert">
            {state.error}
          </p>
        )}
        <button type="submit" className="pk-btn pk-button-secondary" disabled={pending}>
          {pending ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </form>
    </details>
  );
}
