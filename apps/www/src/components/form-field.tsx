import type { ReactNode } from 'react';

/**
 * Un champ des formulaires du site public : libellé, contrôle, et l'erreur
 * rattachée par `aria-describedby` (06 §35 : une bordure rouge seule ne porte
 * pas l'erreur).
 */
export function FormField({
  id,
  label,
  error,
  children,
}: {
  readonly id: string;
  readonly label: string;
  readonly error: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div className="pk-field">
      <label className="pk-field-label" htmlFor={id}>
        {label}
      </label>
      {children}
      {error === undefined ? null : (
        <p className="pk-field-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

export function inputClass(error: string | undefined): string {
  return error === undefined ? 'pk-input' : 'pk-input pk-input-invalid';
}

export function describedBy(id: string, error: string | undefined) {
  return error === undefined
    ? {}
    : { 'aria-invalid': true as const, 'aria-describedby': `${id}-error` };
}

/** Les deux pièges à robots lus par `looksAutomated`. */
export function BotTraps({ id, renderedAt }: { readonly id: string; readonly renderedAt: string }) {
  return (
    <>
      <input type="hidden" name="renderedAt" value={renderedAt} />
      <div className="lp-honeypot" aria-hidden="true">
        <label htmlFor={`${id}-website`}>Ne pas remplir</label>
        <input id={`${id}-website`} name="website" tabIndex={-1} autoComplete="off" />
      </div>
    </>
  );
}
