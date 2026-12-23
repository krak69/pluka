'use client';

import {
  ArrowRightIcon,
  CheckCircleIcon,
  LockSimpleIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react/ssr';
import { useActionState, useState } from 'react';

import { requestPresentation } from '@/app/organisateurs/actions';
import { initialContactOutcome } from '@/app/organisateurs/contact-outcome';
import { BotTraps, FormField, describedBy, inputClass } from '@/components/form-field';
import { contact } from '@/content/organisateurs';
import { umamiEvent } from '@/lib/umami';

/**
 * Formulaire « Parler de mon événement ».
 *
 * La demande part en file (0152) ; le worker l'envoie à la boîte PLUKA, et la
 * réponse arrive à l'adresse saisie. L'accusé ne dit que ça : la demande est
 * partie, PLUKA revient vers vous.
 *
 * `renderedAt` et `website` sont les deux pièges à robots de l'action : une
 * durée minimale de saisie, un champ que seul un robot remplit.
 *
 * `useActionState` conserve la soumission fonctionnelle sans JavaScript : le
 * `<form action>` d'un Server Action est soumis par le navigateur, et la page
 * revient avec l'état.
 */
export function ContactForm() {
  const [outcome, formAction, pending] = useActionState(requestPresentation, initialContactOutcome);
  const [renderedAt] = useState(() => String(Date.now()));
  const errors = outcome.state === 'error' ? (outcome.fieldErrors ?? {}) : {};
  const values = outcome.state === 'error' ? outcome.values : {};

  return (
    <div className="lp-form-card">
      <div className="lp-form-head lp-topo-dark">
        <p className="pk-label lp-label-lichen">{contact.formLabel}</p>
        <p className="lp-h3 lp-on-dark">{contact.formTitle}</p>
      </div>

      <div className="lp-form-body">
        {outcome.state === 'sent' ? (
          <div className="lp-form-outcome lp-form-outcome-ok" role="status">
            <div className="lp-form-outcome-head">
              <CheckCircleIcon size={26} className="lp-icon-success" aria-hidden="true" />
              <span className="pk-label lp-label-forest">{contact.sent.label}</span>
            </div>
            <h3 className="lp-h3">{contact.sent.title}</h3>
            <p className="lp-p">{contact.sent.text}</p>
          </div>
        ) : (
          <form action={formAction} className="lp-form-fields" noValidate>
            <BotTraps id="org" renderedAt={renderedAt} />

            <FormField id="org-event" label="Nom de l’événement" error={errors['eventName']}>
              <input
                id="org-event"
                name="event"
                defaultValue={values['event']}
                className={inputClass(errors['eventName'])}
                placeholder="Grand Trail des Crêtes"
                maxLength={160}
                required
                {...describedBy('org-event', errors['eventName'])}
              />
            </FormField>

            <div className="lp-form-grid">
              <FormField
                id="org-date"
                label="Date de l’édition · facultatif"
                error={errors['eventDate']}
              >
                <input
                  id="org-date"
                  name="date"
                  defaultValue={values['date']}
                  className={inputClass(errors['eventDate'])}
                  placeholder="12 juin 2027"
                  maxLength={40}
                  {...describedBy('org-date', errors['eventDate'])}
                />
              </FormField>

              <FormField
                id="org-count"
                label="Participants attendus · facultatif"
                error={errors['expectedParticipants']}
              >
                <input
                  id="org-count"
                  name="participants"
                  defaultValue={values['participants']}
                  className={inputClass(errors['expectedParticipants'])}
                  inputMode="numeric"
                  placeholder="1 200"
                  maxLength={40}
                  {...describedBy('org-count', errors['expectedParticipants'])}
                />
              </FormField>
            </div>

            <FormField id="org-name" label="Votre nom et fonction" error={errors['contactName']}>
              <input
                id="org-name"
                name="name"
                defaultValue={values['name']}
                className={inputClass(errors['contactName'])}
                placeholder="Responsable coureurs"
                autoComplete="name"
                maxLength={160}
                required
                {...describedBy('org-name', errors['contactName'])}
              />
            </FormField>

            <FormField id="org-mail" label="Email professionnel" error={errors['contactEmail']}>
              <input
                id="org-mail"
                name="email"
                defaultValue={values['email']}
                type="email"
                className={inputClass(errors['contactEmail'])}
                placeholder="organisation@monevenement.fr"
                autoComplete="email"
                maxLength={254}
                required
                {...describedBy('org-mail', errors['contactEmail'])}
              />
            </FormField>

            <FormField
              id="org-msg"
              label="Votre épreuve en quelques mots · facultatif"
              error={errors['body']}
            >
              <textarea
                id="org-msg"
                name="message"
                defaultValue={values['message']}
                className={inputClass(errors['body'])}
                rows={3}
                placeholder="Nombre d’épreuves, ce que vous aimeriez améliorer…"
                maxLength={5000}
                {...describedBy('org-msg', errors['body'])}
              />
            </FormField>

            {outcome.state === 'limited' ? (
              <p className="lp-form-alert" role="alert">
                <WarningCircleIcon size={18} aria-hidden="true" />
                Plusieurs demandes sont déjà parties depuis cette connexion. Réessayez dans une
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
              {...umamiEvent('contact-organisateur', { position: 'formulaire' })}
            >
              {pending ? 'Envoi…' : contact.submit}
              <ArrowRightIcon size={20} aria-hidden="true" />
            </button>

            <div className="lp-form-privacy">
              <LockSimpleIcon size={15} className="lp-ico-muted" aria-hidden="true" />
              <p className="lp-inset-note">{contact.privacyNote}</p>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
