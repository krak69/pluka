/**
 * Résultat de la demande de présentation.
 *
 * Dans un module à part : un fichier `'use server'` ne peut exporter que des
 * fonctions asynchrones, et l'état initial est une valeur.
 */
export type ContactOutcome =
  | { readonly state: 'idle' }
  /** La demande est en file : le worker l'envoie à la boîte PLUKA (0152). */
  | { readonly state: 'sent' }
  /** Trop de demandes depuis cette adresse, pour l'heure. */
  | { readonly state: 'limited' }
  | {
      readonly state: 'error';
      readonly message: string;
      readonly fieldErrors?: Readonly<Record<string, string>>;
      /** La saisie, rendue au formulaire : React le vide après chaque envoi. */
      readonly values: Readonly<Record<string, string>>;
    };

export const initialContactOutcome: ContactOutcome = { state: 'idle' };
