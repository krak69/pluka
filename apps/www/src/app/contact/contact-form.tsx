'use client';

import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckCircleIcon,
  LockSimpleIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react/ssr';
import Link from 'next/link';
import { useActionState, useState } from 'react';

import { sendContactMessage } from '@/app/contact/actions';
import { initialContactMessageOutcome } from '@/app/contact/contact-outcome';
import { BotTraps, FormField, describedBy, inputClass } from '@/components/form-field';
import { form, topics } from '@/content/contact';

/**
 * Formulaire de /contact (0153).
 *
 * Le sujet se choisit dans une liste fermée, en boutons radio : tous les
 * choix restent visibles, au clavier comme à la souris. L'aide du sujet
 * choisi s'affiche sous la liste, avec un lien quand une autre porte répond
 * mieux. Le message part en file ; le worker l'envoie à la boîte PLUKA.
 *
 * `useActionState` garde la soumission fonctionnelle sans JavaScript.
 */
export function ContactMessageForm() {
  const [outcome, action, pending] = useActionState(
    sendContactMessage,
    initialContactMessageOutcome,
  );
  const [renderedAt] = useState(() => String(Date.now()));
  const values = outcome.state === 'error' || outcome.state === 'limited' ? outcome.values : {};
  const errors = outcome.state === 'error' ? (outcome.fieldErrors ?? {}) : {};
  // Le sujet coché à la main prime sur celui rendu par l'action.
  const [picked, setPicked] = useState<string | null>(null);
  const chosen = topics.find((option) => option.value === (picked ?? values['topic']));

  return (
    <div className="lp-form-card">
      <div className="lp-form-head lp-topo-dark">
        <p className="pk-label lp-label-lichen">{form.label}</p>
        <p className="lp-h3 lp-on-dark">{form.title}</p>
      </div>

      <div className="lp-form-body">
        {outcome.state === 'sent' ? (
          <div className="lp-form-outcome lp-form-outcome-ok" role="status">
            <div className="lp-form-outcome-head">
              <CheckCircleIcon size={26} className="lp-icon-success" aria-hidden="true" />
              <span className="pk-label lp-label-forest">{form.sent.label}</span>
            </div>
            <h2 className="lp-h3">{form.sent.title}</h2>
            <p className="lp-p">{form.sent.text}</p>
          </div>
        ) : (
          <form action={action} className="lp-form-fields" noValidate>
            <BotTraps id="contact" renderedAt={renderedAt} />

            <fieldset
              className="lp-topics"
              aria-describedby={errors['topic'] === undefined ? undefined : 'contact-topic-error'}
            >
              <legend className="pk-field-label">{form.topicLegend}</legend>
              <div className="lp-topic-list">
                {topics.map((option) => (
                  <label key={option.value} className="lp-topic">
                    <input
                      type="radio"
                      name="topic"
                      value={option.value}
                      defaultChecked={values['topic'] === option.value}
                      onChange={() => setPicked(option.value)}
                      required
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
              {errors['topic'] === undefined ? null : (
                <p className="pk-field-error" id="contact-topic-error">
                  {errors['topic']}
                </p>
              )}
              {chosen?.hint === undefined ? null : (
                <div className="lp-topic-hint" aria-live="polite">
                  <p>{chosen.hint}</p>
                  {chosen.link === undefined ? null : (
                    <Link href={chosen.link.href} className="lp-topic-link">
                      {chosen.link.text}
                      <ArrowUpRightIcon size={14} aria-hidden="true" />
                    </Link>
                  )}
                </div>
              )}
            </fieldset>

            <div className="lp-form-grid">
              <FormField
                id="contact-name"
                label="Votre nom · facultatif"
                error={errors['senderName']}
              >
                <input
                  id="contact-name"
                  name="name"
                  defaultValue={values['name']}
                  className={inputClass(errors['senderName'])}
                  autoComplete="name"
                  maxLength={120}
                  {...describedBy('contact-name', errors['senderName'])}
                />
              </FormField>

              <FormField id="contact-mail" label="Votre e-mail" error={errors['senderEmail']}>
                <input
                  id="contact-mail"
                  name="email"
                  type="email"
                  defaultValue={values['email']}
                  className={inputClass(errors['senderEmail'])}
                  placeholder="vous@exemple.fr"
                  autoComplete="email"
                  maxLength={254}
                  required
                  {...describedBy('contact-mail', errors['senderEmail'])}
                />
              </FormField>
            </div>

            <FormField id="contact-msg" label="Votre message" error={errors['body']}>
              <textarea
                id="contact-msg"
                name="message"
                defaultValue={values['message']}
                className={inputClass(errors['body'])}
                rows={6}
                maxLength={5000}
                required
                {...describedBy('contact-msg', errors['body'])}
              />
            </FormField>

            {outcome.state === 'limited' ? (
              <p className="lp-form-alert" role="alert">
                <WarningCircleIcon size={18} aria-hidden="true" />
                Plusieurs messages sont déjà partis depuis cette connexion. Réessayez dans une
                heure.
              </p>
            ) : null}
            {outcome.state === 'error' ? (
              <p className="lp-form-alert" role="alert">
                <WarningCircleIcon size={18} aria-hidden="true" />
                {outcome.message}
              </p>
            ) : null}

            <button
              type="submit"
              className="pk-btn pk-button-primary lp-btn-block"
              disabled={pending}
            >
              {pending ? 'Envoi…' : form.submit}
              <ArrowRightIcon size={20} aria-hidden="true" />
            </button>

            <div className="lp-form-privacy">
              <LockSimpleIcon size={15} className="lp-ico-muted" aria-hidden="true" />
              <p className="lp-inset-note">{form.privacyNote}</p>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
