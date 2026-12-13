/**
 * Résultat d'un message de contact.
 *
 * Dans un module à part : un fichier `'use server'` ne peut exporter que des
 * fonctions asynchrones, et l'état initial est une valeur.
 */
export type ContactMessageOutcome =
  | { readonly state: 'idle' }
  /** Le message est en file : le worker l'envoie à la boîte PLUKA (0153). */
  | { readonly state: 'sent' }
  /** Trop de messages depuis cette adresse, pour l'heure. */
  | { readonly state: 'limited'; readonly values: Readonly<Record<string, string>> }
  | {
      readonly state: 'error';
      readonly message: string;
      readonly fieldErrors?: Readonly<Record<string, string>>;
      /** La saisie, rendue au formulaire : React le vide après chaque envoi. */
      readonly values: Readonly<Record<string, string>>;
    };

export const initialContactMessageOutcome: ContactMessageOutcome = { state: 'idle' };
