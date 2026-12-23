/**
 * Événements Umami du site public — brief SEO du 2026-12-22, §5 et « Contact ».
 *
 * Deux événements, et rien d'autre : `cta-course` (pages de course) et
 * `contact-organisateur` (chaque accès au formulaire organisateur). Ils ne
 * portent que la position du bouton et, si elle est connue, la course
 * d'origine — jamais une donnée saisie dans un formulaire.
 */

export type UmamiEvent = 'cta-course' | 'contact-organisateur';

export type UmamiAttributes = Readonly<Record<`data-umami-event${string}`, string>>;

export function umamiEvent(
  event: UmamiEvent,
  data: { readonly position: string; readonly course?: string },
): UmamiAttributes {
  return {
    'data-umami-event': event,
    'data-umami-event-position': data.position,
    ...(data.course === undefined ? {} : { 'data-umami-event-course': data.course }),
  };
}
