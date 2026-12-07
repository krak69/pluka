'use server';

import { DomainError, publishRaceAnswer } from '@pluka/domain';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { questionInsightsContext } from '@/lib/question-insights';
import { requireSession } from '@/lib/session';

/**
 * Réponse officielle depuis « Ce que vos participants cherchent » — 00 §34.2 ;
 * AC-B2B-Q-05 ; migration 0140. L'action transmet une intention : la base lit
 * l'acteur dans le jeton et juge son rôle (éditeur ou plus).
 */

export interface AnswerActionState {
  readonly error?: string;
  readonly fieldErrors?: Readonly<Record<string, string>>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SEARCH = /^[a-z0-9=&-]*$/iu;

function text(form: FormData, field: string): string {
  const value = form.get(field);
  return typeof value === 'string' ? value : '';
}

function participantsPath(form: FormData): string {
  const organizationId = text(form, 'organizationId');
  if (!UUID.test(organizationId)) return '/org';
  const search = text(form, 'selection');
  const base = `/org/${organizationId}/participants`;
  return SEARCH.test(search) && search !== '' ? `${base}?${search}` : base;
}

export async function publishAnswerAction(
  _previous: AnswerActionState,
  form: FormData,
): Promise<AnswerActionState> {
  const path = participantsPath(form);
  try {
    await publishRaceAnswer(questionInsightsContext(await requireSession(path)), {
      raceId: text(form, 'raceId'),
      theme: text(form, 'theme'),
      text: text(form, 'answer'),
    });
  } catch (error) {
    if (error instanceof DomainError && error.code === 'forbidden') {
      return { error: 'Votre rôle permet de voir ces questions, pas de publier une réponse.' };
    }
    if (error instanceof DomainError && error.code === 'validation') {
      const answer = error.details['text'];
      return answer === undefined
        ? { error: 'Cette réponse ne peut pas être publiée.' }
        : { error: 'À corriger.', fieldErrors: { answer } };
    }
    console.error('réponse officielle : erreur non traduite', {
      name: error instanceof Error ? error.name : 'inconnu',
    });
    return { error: 'Une erreur est survenue. Réessayez dans un instant.' };
  }

  revalidatePath(`/org/${text(form, 'organizationId')}/participants`);
  redirect(`${path}${path.includes('?') ? '&' : '?'}fait=reponse-publiee#participants-questions`);
}
