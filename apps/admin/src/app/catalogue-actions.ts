'use server';

import { importRaceCatalogue, parseRaceCatalogueFile } from '@pluka/domain';
import { revalidatePath } from 'next/cache';

import type { ActionState } from '@/app/actions';
import { actionFailure, adminRaceCatalogueContext } from '@/lib/admin';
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
