/**
 * Garde-fous communs aux formulaires du site public (/contact, /organisateurs).
 *
 * Sans service tiers, comme le formulaire d'un site d'événement (EVENT_SITE §6) :
 * un champ que seuls les robots remplissent, une durée minimale entre
 * l'affichage et l'envoi. La limite de débit, elle, est en base.
 */

/* Un humain met plus de trois secondes à remplir un formulaire. */
const MIN_FILL_MS = 3000;

export function formText(form: FormData, field: string): string {
  const value = form.get(field);
  return typeof value === 'string' ? value : '';
}

/** Vrai si l'envoi vient manifestement d'un robot : il recevra un faux succès. */
export function looksAutomated(form: FormData, now: number): boolean {
  const renderedAt = Number.parseInt(formText(form, 'renderedAt'), 10);
  const tooFast = !Number.isFinite(renderedAt) || now - renderedAt < MIN_FILL_MS;
  return formText(form, 'website') !== '' || tooFast;
}

/** La première adresse de `X-Forwarded-For`, posée par l'hébergeur. */
export function clientIp(list: Headers): string | null {
  const forwarded = list.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded !== undefined && forwarded !== '') return forwarded.slice(0, 64);
  return list.get('x-real-ip')?.slice(0, 64) ?? null;
}
