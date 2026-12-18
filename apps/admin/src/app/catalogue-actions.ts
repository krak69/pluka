'use server';

import {
  createRaceRequestDraftEvent,
  declineRaceRequests,
  launchRaceRequestDiscovery,
  importRaceCatalogue,
  parseRaceCatalogueFile,
  resolveRaceRequests,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import type { ActionState } from '@/app/actions';
import { actionFailure, adminRaceCatalogueContext } from '@/lib/admin';
import { createEventWithEditionCommand } from '@/lib/form';
import { requireSession } from '@/lib/session';

/**
 * Import du catalogue des courses — migration 0166. Le fichier est lu ici,
 * découpé par le domaine, puis oublié ; la base réserve le geste au
 * `pluka_admin`, ignore les courses déjà connues et l'inscrit au journal.
 */

const PAGE = '/evenements/catalogue';

function plural(value: number, one: string, many: string): string {
  return `${String(value)} ${value > 1 ? many : one}`;
}

export async function importRaceCatalogueAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = adminRaceCatalogueContext(await requireSession(PAGE));
  const upload = form.get('file');
  const label = form.get('label');

  if (!(upload instanceof File) || upload.size === 0) {
    return { error: 'Choisis un fichier.', fieldErrors: { file: 'Fichier vide ou absent.' } };
  }
  if (upload.size > 2_000_000) {
    return { error: 'Fichier trop lourd.', fieldErrors: { file: '2 Mo au plus.' } };
  }

  const parsed = parseRaceCatalogueFile(await upload.text());
  if (parsed.rows.length === 0) {
    const first = parsed.errors[0];
    return {
      error:
        first === undefined
          ? 'Aucune course dans ce fichier.'
          : `Ligne ${String(first.line)} : ${first.message}.`,
    };
  }

  try {
    const outcome = await importRaceCatalogue(context, {
      rows: parsed.rows,
      label: typeof label === 'string' ? label : '',
    });
    revalidatePath(PAGE);

    const parts = [
      plural(outcome.inserted, 'course ajoutée', 'courses ajoutées'),
      ...(outcome.skipped === 0
        ? []
        : [
            plural(
              outcome.skipped,
              'déjà connue laissée telle quelle',
              'déjà connues laissées telles quelles',
            ),
          ]),
      ...(parsed.errors.length === 0
        ? []
        : [
            `${plural(parsed.errors.length, 'ligne écartée', 'lignes écartées')} (${parsed.errors
              .slice(0, 5)
              .map((error) => `ligne ${String(error.line)} : ${error.message}`)
              .join(' ; ')}${parsed.errors.length > 5 ? ' ; …' : ''})`,
          ]),
    ];
    return { done: `${parts.join(', ')}.` };
  } catch (error) {
    return actionFailure(error);
  }
}

/*
 * File des courses demandées — migration 0167. La base exige un événement
 * publié, passe les demandes prêtes et met un avis par coureur dans l'outbox.
 */

const QUEUE = '/evenements/demandes';

function field(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === 'string' ? value : '';
}

export async function resolveRaceRequestsAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = adminRaceCatalogueContext(await requireSession(QUEUE));
  const eventId = field(form, 'eventId');
  if (eventId === '') {
    return { error: 'Choisis la fiche publiée.', fieldErrors: { eventId: 'Choisis une fiche.' } };
  }

  try {
    const count = await resolveRaceRequests(context, {
      groupKey: field(form, 'groupKey'),
      eventId,
    });
    revalidatePath(QUEUE);
    revalidatePath(PAGE);
    return {
      done: `${plural(count, 'coureur prévenu', 'coureurs prévenus')} par e-mail.`,
    };
  } catch (error) {
    return actionFailure(error);
  }
}

export async function declineRaceRequestsAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = adminRaceCatalogueContext(await requireSession(QUEUE));

  try {
    const count = await declineRaceRequests(context, { groupKey: field(form, 'groupKey') });
    revalidatePath(QUEUE);
    return { done: `${plural(count, 'demande refusée', 'demandes refusées')}.` };
  } catch (error) {
    return actionFailure(error);
  }
}

/**
 * La fiche à valider (0168) : la création classique, liée à la course
 * demandée. L'étape suivante est celle des documents, comme après la création.
 */
export async function createRaceRequestDraftEventAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const groupKey = field(form, 'requestGroupKey');
  const context = adminRaceCatalogueContext(
    await requireSession(`${QUEUE}/fiche?groupe=${encodeURIComponent(groupKey)}`),
  );
  let eventId: string;

  try {
    ({ eventId } = await createRaceRequestDraftEvent(context, {
      groupKey,
      event: createEventWithEditionCommand(form),
    }));
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(QUEUE);
  revalidatePath('/evenements');
  redirect(`/evenements/${eventId}/documents?creation=1`);
}

/** Relancer la lecture du site par l'IA (0169) — ou la lancer avec l'adresse donnée. */
export async function launchRaceDiscoveryAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = adminRaceCatalogueContext(await requireSession(QUEUE));

  try {
    await launchRaceRequestDiscovery(context, {
      groupKey: field(form, 'groupKey'),
      siteUrl: field(form, 'siteUrl'),
    });
    revalidatePath(QUEUE);
    // 0174 : une course préparée depuis le catalogue y suit sa lecture.
    revalidatePath('/evenements/catalogue');
    const eventId = field(form, 'eventId');
    if (eventId !== '') revalidatePath(`/evenements/${eventId}`);
    return { done: 'Lecture du site lancée. La proposition arrive dans quelques minutes.' };
  } catch (error) {
    return actionFailure(error);
  }
}
