'use client';

import { Input } from '@pluka/ui';
import { useState } from 'react';

import { PaceReadout } from '@/components/pace-readout';
import { averagePace, clockInputSeconds } from '@/lib/pace';

/** La distance et le D+ officiels de l'épreuve, sur lesquels l'objectif se lit. */
export interface RaceFigures {
  readonly distanceKm: number;
  readonly elevationGainM: number | null;
}

/**
 * Le champ de l'objectif d'une course, en `HH:MM` — 00_PRODUCT_SPEC §9.1.
 *
 * Dessous, dès que la saisie est un objectif, ce qu'il demande sur l'épreuve :
 * allure et vitesse moyennes, allure à l'effort avec le D+. Une lecture, pas
 * une recommandation : l'objectif reste la décision du coureur.
 */
export function TargetInput({
  id,
  label,
  hint,
  placeholder,
  defaultValue = '',
  error,
  race,
}: {
  readonly id: string;
  readonly label: string;
  readonly hint: string;
  readonly placeholder?: string;
  readonly defaultValue?: string;
  readonly error?: string;
  /** Nulle quand l'épreuve n'a pu être lue : le champ reste, sans lecture. */
  readonly race: RaceFigures | null;
}) {
  const [value, setValue] = useState(defaultValue);
  const pace =
    race === null
      ? null
      : averagePace(race.distanceKm, race.elevationGainM, clockInputSeconds(value));

  return (
    <>
      <Input
        id={id}
        name="target"
        label={label}
        hint={hint}
        value={value}
        onChange={(event) => setValue(event.currentTarget.value)}
        {...(placeholder === undefined ? {} : { placeholder })}
        {...(error === undefined ? {} : { error })}
      />
      {pace === null ? null : <PaceReadout pace={pace} basis="l’objectif" />}
    </>
  );
}
