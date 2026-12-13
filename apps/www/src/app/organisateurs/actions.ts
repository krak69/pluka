'use server';

import { presentationRequestRepository } from '@pluka/db';
import { createServerClient } from '@pluka/db/server';
import { DomainError, submitPresentationRequest } from '@pluka/domain';
import { headers } from 'next/headers';

import type { ContactOutcome } from '@/app/organisateurs/contact-outcome';
import { publicEnv } from '@/lib/env';

/**
 * Demande de présentation organisateur — migration 0152.
 *
 * La demande est mise en file par `submit_presentation_request` ; le worker
 * l'envoie à la boîte PLUKA, `Reply-To` à l'organisateur, puis l'efface.
 *
 * `apps/www` ne lit pas la base (01_ARCHITECTURE §4.1) : cette fonction est
 * la seule qu'il appelle, sous la clé publiable, sans session. Elle écrit et
 * ne rend que `sent` ou `limited`.
 *
 * Anti-abus, sans service tiers, comme le formulaire d'un site (EVENT_SITE §6) :
 * un champ que seuls les robots remplissent, une durée minimale entre
 * l'affichage et l'envoi, la limite de débit en base. Un robot démasqué reçoit
 * la même réponse qu'un envoi réussi.
 */

/* Un humain met plus de trois secondes à remplir quatre champs. */
const MIN_FILL_MS = 3000;

function text(form: FormData, field: string): string {
  const value = form.get(field);
  return typeof value === 'string' ? value : '';
}

/** La première adresse de `X-Forwarded-For`, posée par l'hébergeur. */
function clientIp(list: Headers): string | null {
  const forwarded = list.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (forwarded !== undefined && forwarded !== '') return forwarded.slice(0, 64);
  return list.get('x-real-ip')?.slice(0, 64) ?? null;
}

export async function requestPresentation(
  _previous: ContactOutcome,
  form: FormData,
): Promise<ContactOutcome> {
  const renderedAt = Number.parseInt(text(form, 'renderedAt'), 10);
  const tooFast = !Number.isFinite(renderedAt) || Date.now() - renderedAt < MIN_FILL_MS;
  if (text(form, 'website') !== '' || tooFast) return { state: 'sent' };

  const values = Object.fromEntries(
    ['event', 'name', 'participants', 'email', 'message'].map((field) => [
      field,
      text(form, field),
    ]),
  );
  const env = publicEnv();
  const context = {
    repositories: {
      presentationRequests: presentationRequestRepository({
        client: createServerClient({
          url: env.NEXT_PUBLIC_SUPABASE_URL,
          publishableKey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
        }),
      }),
    },
  };

  try {
    const state = await submitPresentationRequest(context, {
      clientIp: clientIp(await headers()),
      eventName: text(form, 'event'),
      contactName: text(form, 'name'),
      contactEmail: text(form, 'email'),
      expectedParticipants: text(form, 'participants'),
      body: text(form, 'message'),
    });
    return { state };
  } catch (error) {
    if (error instanceof DomainError && error.code === 'validation') {
      return {
        state: 'error',
        message: 'Certaines informations sont à corriger.',
        fieldErrors: error.details,
        values,
      };
    }
    console.error('demande de présentation : erreur non traduite', {
      name: error instanceof Error ? error.name : 'inconnu',
    });
    return {
      state: 'error',
      message: 'Votre demande n’est pas partie. Réessayez dans un instant.',
      values,
    };
  }
}
