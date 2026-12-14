'use client';

import { usePathname } from 'next/navigation';
import { useActionState, useEffect, useId, useRef, useState } from 'react';

import { sendAppFeedback, type FeedbackOutcome } from '@/app/feedback-actions';
import { Icon } from '@/components/icon';

/**
 * Retour bêta — bouton toujours visible en bas à droite, et son panneau
 * (migration 0155, décision du 2026-12-14).
 *
 * Le bouton se ferme pour la session de navigation ; il revient à la suivante.
 * Le coureur est tutoyé, l'organisateur vouvoyé (06_DESIGN_SYSTEM, ton).
 */

const HIDDEN_KEY = 'pluka-feedback-hidden';
const INITIAL: FeedbackOutcome = { state: 'idle' };

const KINDS = [
  { value: 'bug', label: 'Un problème' },
  { value: 'idea', label: 'Une idée' },
  { value: 'other', label: 'Autre' },
] as const;

export function FeedbackLauncher() {
  const pathname = usePathname();
  const formal = pathname.startsWith('/org');
  const [hidden, setHidden] = useState(true);
  const [open, setOpen] = useState(false);
  const [round, setRound] = useState(0);
  const titleId = useId();
  const launcherRef = useRef<HTMLButtonElement>(null);

  // Lu après le montage : sessionStorage n'existe pas côté serveur.
  useEffect(() => {
    setHidden(window.sessionStorage.getItem(HIDDEN_KEY) === '1');
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function close() {
    setOpen(false);
    launcherRef.current?.focus();
  }

  function hide() {
    window.sessionStorage.setItem(HIDDEN_KEY, '1');
    setHidden(true);
  }

  if (hidden) return null;

  return (
    <div className="fb-root">
      {open ? (
        <section className="fb-panel" role="dialog" aria-modal="false" aria-labelledby={titleId}>
          <div className="fb-head">
            <div>
              <p className="pk-label">Bêta</p>
              <h2 id={titleId} className="fb-title">
                Un retour sur PLUKA ?
              </h2>
            </div>
            <button type="button" className="fb-icon-btn" onClick={close} aria-label="Fermer">
              <Icon name="X" size={18} />
            </button>
          </div>
          {/* Une clé par envoi : « Envoyer un autre retour » repart d'un formulaire vide. */}
          <FeedbackForm
            key={round}
            formal={formal}
            page={pathname}
            onAgain={() => setRound((n) => n + 1)}
          />
        </section>
      ) : null}

      <div className="fb-launcher">
        <button
          ref={launcherRef}
          type="button"
          className="fb-launcher-main"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <Icon name="ChatCircle" size={20} />
          <span>Un retour ?</span>
        </button>
        {open ? null : (
          <button
            type="button"
            className="fb-launcher-hide"
            onClick={hide}
            aria-label="Masquer le bouton de retour jusqu’à la prochaine visite"
          >
            <Icon name="X" size={14} />
          </button>
        )}
      </div>
    </div>
  );
}

function FeedbackForm({
  formal,
  page,
  onAgain,
}: {
  readonly formal: boolean;
  readonly page: string;
  readonly onAgain: () => void;
}) {
  const [outcome, action, pending] = useActionState(sendAppFeedback, INITIAL);
  const [kind, setKind] = useState<string>('bug');
  const [body, setBody] = useState('');

  if (outcome.state === 'sent') {
    return (
      <div className="fb-sent" role="status">
        <Icon name="CheckCircle" size={24} />
        <p className="fb-sent-title">Merci, c’est reçu.</p>
        <p className="pk-body">
          {formal
            ? 'L’équipe PLUKA lit chaque retour et vous répond par e-mail si besoin.'
            : 'L’équipe PLUKA lit chaque retour et te répond par e-mail si besoin.'}
        </p>
        <button type="button" className="pk-btn pk-button-secondary" onClick={onAgain}>
          Envoyer un autre retour
        </button>
      </div>
    );
  }

  return (
    <form action={action} className="fb-form">
      <input type="hidden" name="page" value={page} />
      <fieldset className="fb-kinds">
        <legend className="pk-visually-hidden">Type de retour</legend>
        {KINDS.map((option) => (
          <label key={option.value} className="fb-kind" data-checked={kind === option.value}>
            <input
              type="radio"
              name="kind"
              value={option.value}
              checked={kind === option.value}
              onChange={() => setKind(option.value)}
            />
            {option.label}
          </label>
        ))}
      </fieldset>

      <label className="pk-field">
        <span className="pk-field-label">{formal ? 'Votre message' : 'Ton message'}</span>
        <textarea
          name="body"
          className="pk-input fb-textarea"
          rows={5}
          maxLength={4000}
          required
          value={body}
          onChange={(event) => setBody(event.target.value)}
          placeholder={placeholder(kind, formal)}
        />
      </label>

      {outcome.state === 'limited' ? (
        <p className="pk-field-error" role="alert">
          Plusieurs retours sont déjà partis cette heure-ci. Nouvel essai possible un peu plus tard.
        </p>
      ) : null}
      {outcome.state === 'error' ? (
        <p className="pk-field-error" role="alert">
          {outcome.message}
        </p>
      ) : null}

      <button
        type="submit"
        className="pk-btn pk-button-primary"
        disabled={pending || body.trim() === ''}
      >
        {pending ? 'Envoi…' : 'Envoyer'}
      </button>
      <p className="fb-note">
        {formal
          ? 'Envoyé à l’équipe PLUKA avec votre adresse e-mail et l’écran où vous êtes.'
          : 'Envoyé à l’équipe PLUKA avec ton adresse e-mail et l’écran où tu es.'}
      </p>
    </form>
  );
}

function placeholder(kind: string, formal: boolean): string {
  if (kind === 'bug') {
    return formal
      ? 'Ce que vous faisiez, ce qui s’est passé, ce que vous attendiez…'
      : 'Ce que tu faisais, ce qui s’est passé, ce que tu attendais…';
  }
  if (kind === 'idea') {
    return formal
      ? 'Ce qui vous manque, ou ce qui serait plus simple…'
      : 'Ce qui te manque, ou ce qui serait plus simple…';
  }
  return formal ? 'Votre message…' : 'Ton message…';
}
