'use client';

import { Button } from '@pluka/ui';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useRef } from 'react';

import {
  askPlukaAction,
  type AskFormState,
} from '@/app/(shell)/courses/[participantRaceId]/demander/actions';
import { askHref } from '@/lib/ask-href';

const INITIAL: AskFormState = {};
/** Le rythme du rafraîchissement tant qu'une réponse est attendue. */
const POLL_MS = 2500;
/** Au-delà, l'écran arrête de demander : un rechargement reprend. */
const POLL_LIMIT = 48;

/**
 * Le champ de question, et l'attente de la réponse.
 *
 * Une question posée, l'écran se relit toutes les 2,5 s tant qu'elle attend
 * sa réponse (deux minutes au plus) : la réponse est écrite par le worker,
 * l'écran n'a rien d'autre à faire que la relire.
 */
export function AskComposer({
  participantRaceId,
  conversationId,
  pending,
  inDrawer,
}: {
  readonly participantRaceId: string;
  readonly conversationId: string | null;
  readonly pending: boolean;
  readonly inDrawer: boolean;
}) {
  const router = useRouter();
  const [state, action, sending] = useActionState(askPlukaAction, INITIAL);
  const field = useRef<HTMLTextAreaElement>(null);

  // Une question envoyée : le champ se vide et l'écran passe sur sa conversation.
  useEffect(() => {
    if (state.sentAt === undefined || state.conversationId === undefined) return;
    if (field.current !== null) field.current.value = '';
    if (state.conversationId === conversationId) router.refresh();
    else router.replace(askHref(participantRaceId, { conversationId: state.conversationId }));
  }, [state.sentAt, state.conversationId, conversationId, participantRaceId, router]);

  useEffect(() => {
    if (!pending) return;
    let polls = 0;
    const timer = setInterval(() => {
      polls += 1;
      if (polls > POLL_LIMIT) clearInterval(timer);
      else router.refresh();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [pending, router]);

  const busy = sending || pending;

  return (
    <form action={action} className="ak-composer">
      <input type="hidden" name="participantRaceId" value={participantRaceId} />
      <input type="hidden" name="conversationId" value={conversationId ?? ''} />
      <label htmlFor="ak-question" className="pk-label">
        Ta question
      </label>
      <textarea
        id="ak-question"
        ref={field}
        name="question"
        rows={3}
        maxLength={500}
        required
        autoFocus={inDrawer}
        placeholder="Par exemple : les bâtons sont-ils autorisés ?"
        aria-describedby={state.error === undefined ? 'ak-hint' : 'ak-hint ak-error'}
        className="ak-field"
      />
      <p id="ak-hint" className="ak-hint">
        PLUKA répond depuis les informations publiées de ta course et leurs documents, et cite sa
        source.
      </p>
      {state.error === undefined ? null : (
        <p id="ak-error" className="pk-field-error" role="alert">
          {state.error}
        </p>
      )}
      <Button type="submit" variant="primary" className="ak-send" disabled={busy}>
        {busy ? 'PLUKA cherche…' : 'Demander'}
      </Button>
    </form>
  );
}
