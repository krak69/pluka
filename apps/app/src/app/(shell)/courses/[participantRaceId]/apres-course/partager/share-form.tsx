'use client';

import type { PostRaceShareView } from '@pluka/domain';
import { useState } from 'react';

import { publishPostRaceAction } from '@/app/(shell)/courses/[participantRaceId]/apres-course/actions';
import { Icon } from '@/components/icon';
import { ReviewFacts } from '@/components/review-facts';

/**
 * Le retour public — prototype, `postPubOptions`, aperçu ; 00_PRODUCT_SPEC §23 ;
 * décisions du 2026-12-05.
 *
 * Un titre, un conseil, trois cases (prénom, chrono, « ce que je changerais »)
 * et un point du parcours facultatif. L'aperçu suit ce qui est coché. Sans
 * JavaScript, le formulaire s'envoie tel quel : seul l'aperçu ne bouge pas.
 */
export function ShareForm({ view }: { readonly view: PostRaceShareView }) {
  const { draft, preview } = view;
  const [title, setTitle] = useState(draft.title);
  const [advice, setAdvice] = useState(draft.advice);
  const [showFirstName, setShowFirstName] = useState(draft.showFirstName);
  const [showFinishTime, setShowFinishTime] = useState(draft.showFinishTime);
  const [showChange, setShowChange] = useState(draft.showChange);
  const [waypointId, setWaypointId] = useState('');

  const options = [
    {
      name: 'showFirstName',
      label: 'Afficher mon prénom',
      hint: showFirstName ? preview.namedLabel : preview.anonymousLabel,
      checked: showFirstName,
      set: setShowFirstName,
      available: true,
    },
    {
      name: 'showFinishTime',
      label: 'Afficher mon chrono',
      hint: 'Ton temps, tel que tu l’as noté dans ton bilan.',
      checked: showFinishTime,
      set: setShowFinishTime,
      available: preview.durationSeconds !== null,
    },
    {
      name: 'showChange',
      label: 'Publier « ce que je changerais »',
      hint: preview.changeText ?? 'Champ vide dans ton bilan.',
      checked: showChange,
      set: setShowChange,
      available: preview.changeText !== null,
    },
  ] as const;

  const point = view.points.find((item) => item.id === waypointId)?.name ?? null;

  return (
    <form action={publishPostRaceAction} className="ps-layout">
      <input type="hidden" name="participantRaceId" value={view.participantRaceId} />
      <div className="so-card so-block ps-fields">
        <label className="ps-field">
          <span className="pk-label">Titre du retour</span>
          <input
            name="title"
            className="pk-input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            minLength={3}
            maxLength={140}
            required
          />
        </label>
        <label className="ps-field">
          <span className="pk-label">Ton conseil aux futurs participants</span>
          <textarea
            name="advice"
            className="pk-input ps-advice"
            value={advice}
            onChange={(event) => setAdvice(event.target.value)}
            maxLength={2000}
            rows={6}
            required
          />
        </label>
        <fieldset className="ps-options">
          <legend className="pk-label">Ce qui sera visible</legend>
          {options
            .filter((option) => option.available)
            .map((option) => (
              <label key={option.name} className="ps-option">
                <input
                  type="checkbox"
                  name={option.name}
                  value="1"
                  checked={option.checked}
                  onChange={(event) => option.set(event.target.checked)}
                />
                <span className="ps-option-text">
                  <span>{option.label}</span>
                  <span className="ps-option-hint">{option.hint}</span>
                </span>
              </label>
            ))}
        </fieldset>
        {view.points.length === 0 ? null : (
          <label className="ps-field">
            <span className="pk-label">Un point du parcours (facultatif)</span>
            <select
              name="waypointId"
              className="pk-input"
              value={waypointId}
              onChange={(event) => setWaypointId(event.target.value)}
            >
              <option value="">Toute la course</option>
              {view.points.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <p className="pr-private">
          <Icon name="LockSimple" size={14} /> Ta note privée, ta Nutrition, ton Assistance et ton
          matériel ne sont jamais publiés.
        </p>
      </div>

      <aside className="so-card so-block ps-preview" aria-labelledby="ps-preview-title">
        <h2 id="ps-preview-title" className="pk-label">
          Aperçu
        </h2>
        <p className="ps-preview-author">
          {showFirstName ? preview.namedLabel : preview.anonymousLabel}
        </p>
        <p className="ps-preview-title">{title.trim() === '' ? 'Titre du retour' : title}</p>
        <ReviewFacts
          review={{
            resultStatus: preview.resultStatus,
            durationSeconds: showFinishTime ? preview.durationSeconds : null,
            overallFeeling: preview.overallFeeling,
            planAccuracy: preview.planAccuracy,
            changeText: showChange ? preview.changeText : null,
          }}
        />
        {advice.trim() === '' ? null : <p className="ps-preview-advice">{advice}</p>}
        {point === null ? null : (
          <p className="ps-preview-point">
            <Icon name="MapPin" size={14} /> {point}
          </p>
        )}
        <p className="ps-preview-note">
          Visible dans la communauté de {view.raceName} {view.editionYear}, et pour les éditions
          suivantes. Tu pourras le retirer quand tu veux.
        </p>
        <button type="submit" className="pk-btn pk-button-primary">
          Publier dans la communauté
        </button>
      </aside>
    </form>
  );
}
