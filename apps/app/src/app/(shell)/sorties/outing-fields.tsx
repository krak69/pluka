'use client';

import { useState } from 'react';

import { OUTING_CONDITION_CHOICES } from '@/lib/outing-format';

export interface OutingScheduleDefaults {
  readonly plannedDate: string;
  readonly startTime: string;
  readonly hours: string;
  readonly minutes: string;
  readonly hot: boolean;
  readonly cold: boolean;
  readonly night: boolean;
}

const EMPTY: OutingScheduleDefaults = {
  plannedDate: '',
  startTime: '',
  hours: '',
  minutes: '',
  hot: false,
  cold: false,
  night: false,
};

type ConditionKey = (typeof OUTING_CONDITION_CHOICES)[number]['value'];

/**
 * Jour, heure de départ, durée visée et conditions — 00_PRODUCT_SPEC §19.1 ;
 * prototype, `sortieNew`.
 *
 * Partagés par la création et la modification. Le jour et l'heure sont
 * facultatifs, mais une heure sans jour n'a pas de sens (0120) : le champ
 * d'heure attend qu'un jour soit choisi. La durée est obligatoire : c'est elle
 * que le moteur répartit sur le relief. Les conditions sont celles que le
 * coureur attend, jamais déduites ; « Normal » est l'absence des trois autres.
 */
export function OutingScheduleFields({
  fieldErrors,
  idPrefix,
  defaults = EMPTY,
}: {
  readonly fieldErrors: Readonly<Record<string, string>>;
  readonly idPrefix: string;
  readonly defaults?: OutingScheduleDefaults;
}) {
  const [day, setDay] = useState(defaults.plannedDate);
  const [conditions, setConditions] = useState<Readonly<Record<ConditionKey, boolean>>>({
    hot: defaults.hot,
    cold: defaults.cold,
    night: defaults.night,
  });
  const normal = !conditions.hot && !conditions.cold && !conditions.night;

  const dateError = fieldErrors.plannedDate;
  const durationError = fieldErrors.plannedDurationMinutes;
  const startHint = `${idPrefix}-start-hint`;

  return (
    <>
      <div className="so-field-row">
        <div className="so-field">
          <label htmlFor={`${idPrefix}-date`} className="pk-label">
            Jour <span className="so-optional">facultatif</span>
          </label>
          <input
            id={`${idPrefix}-date`}
            name="plannedDate"
            type="date"
            className="lb-input"
            defaultValue={defaults.plannedDate}
            onChange={(event) => setDay(event.currentTarget.value)}
            aria-invalid={dateError === undefined ? undefined : true}
            aria-describedby={dateError === undefined ? undefined : `${idPrefix}-date-error`}
          />
        </div>
        <div className="so-field">
          <label htmlFor={`${idPrefix}-start`} className="pk-label">
            Départ <span className="so-optional">facultatif</span>
          </label>
          <input
            id={`${idPrefix}-start`}
            name="startTime"
            type="time"
            className="lb-input"
            defaultValue={defaults.startTime}
            disabled={day === ''}
            aria-describedby={day === '' ? startHint : undefined}
          />
          {day === '' ? (
            <p id={startHint} className="so-hint">
              Choisis d’abord un jour.
            </p>
          ) : null}
        </div>
      </div>
      {dateError === undefined ? null : (
        <p id={`${idPrefix}-date-error`} className="pk-field-error">
          {dateError}
        </p>
      )}

      <fieldset className="so-fieldset">
        <legend className="pk-label">Durée visée</legend>
        <div className="so-duration">
          <label className="so-duration-part">
            <input
              name="hours"
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              placeholder="0"
              className="lb-input so-duration-input"
              defaultValue={defaults.hours}
              aria-label="Heures"
              aria-invalid={durationError === undefined ? undefined : true}
              aria-describedby={
                durationError === undefined
                  ? `${idPrefix}-duration-hint`
                  : `${idPrefix}-duration-error`
              }
            />
            <span aria-hidden="true">h</span>
          </label>
          <label className="so-duration-part">
            <input
              name="minutes"
              type="number"
              inputMode="numeric"
              min={0}
              max={59}
              step={5}
              placeholder="00"
              className="lb-input so-duration-input"
              defaultValue={defaults.minutes}
              aria-label="Minutes"
              aria-invalid={durationError === undefined ? undefined : true}
            />
            <span aria-hidden="true">min</span>
          </label>
        </div>
        {durationError === undefined ? (
          <p id={`${idPrefix}-duration-hint`} className="so-hint">
            Le temps que tu prévois, arrêts compris. PLUKA le répartit sur le relief pour tes heures
            de passage.
          </p>
        ) : (
          <p id={`${idPrefix}-duration-error`} className="pk-field-error">
            {durationError}
          </p>
        )}
      </fieldset>

      <fieldset className="so-fieldset">
        <legend className="pk-label">Conditions prévues</legend>
        <div className="so-chips">
          <label className="so-chip">
            <input
              type="checkbox"
              checked={normal}
              onChange={() => setConditions({ hot: false, cold: false, night: false })}
            />
            <span>Normal</span>
          </label>
          {OUTING_CONDITION_CHOICES.map((choice) => (
            <label key={choice.value} className="so-chip">
              <input
                type="checkbox"
                name={choice.value}
                checked={conditions[choice.value]}
                onChange={(event) => {
                  const checked = event.currentTarget.checked;
                  setConditions((current) => ({ ...current, [choice.value]: checked }));
                }}
              />
              <span>{choice.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
