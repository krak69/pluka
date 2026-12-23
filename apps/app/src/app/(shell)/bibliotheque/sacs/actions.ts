'use server';

import {
  addBagTemplateItems,
  createBagTemplate,
  DomainError,
  EntitlementError,
  removeBagTemplate,
  removeBagTemplateItem,
  renameBagTemplate,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';

import { bagTemplatesContext } from '@/lib/library';
import { requireSession } from '@/lib/session';

/**
 * Gestes de « Mes sacs » (0147). Le domaine nettoie les pièces (vides,
 * doublons) et décide du droit (Pass Saison) ; la RLS borne chaque modèle à son
 * propriétaire.
 */

export interface BagTemplateActionState {
  readonly error?: string;
  readonly saved?: boolean;
}

const PATH = '/bibliotheque/sacs';

function field(form: FormData, name: string): string {
  return String(form.get(name) ?? '');
}

function lines(value: string): string[] {
  return value.split(/\r?\n/u);
}

function messageOf(error: unknown): string {
  if (error instanceof EntitlementError) {
    return 'Tes modèles de sacs font partie du Pass Saison.';
  }
  if (error instanceof DomainError && error.code === 'validation') {
    return 'Donne un nom au modèle (80 caractères au plus) et une pièce par ligne.';
  }
  console.error('modèles de sacs : geste refusé', {
    code: error instanceof DomainError ? error.code : 'inconnu',
  });
  return 'Ce changement n’a pas pu être enregistré. Réessaie dans un instant.';
}

async function context() {
  return bagTemplatesContext(await requireSession(PATH));
}

async function run(gesture: () => Promise<unknown>): Promise<void> {
  await gesture().catch((error: unknown) => {
    messageOf(error);
  });
  revalidatePath(PATH);
}

export async function createBagTemplateAction(
  _previous: BagTemplateActionState,
  form: FormData,
): Promise<BagTemplateActionState> {
  try {
    await createBagTemplate(await context(), {
      name: field(form, 'name'),
      labels: lines(field(form, 'labels')),
    });
  } catch (error) {
    return { error: messageOf(error) };
  }
  revalidatePath(PATH);
  return { saved: true };
}

export async function addBagTemplateItemsAction(form: FormData): Promise<void> {
  const quantity = Number(field(form, 'quantity') || '1');
  await run(async () =>
    addBagTemplateItems(await context(), {
      templateId: field(form, 'templateId'),
      labels: [field(form, 'label')],
      quantity: Number.isInteger(quantity) ? quantity : 1,
    }),
  );
}

export async function removeBagTemplateItemAction(form: FormData): Promise<void> {
  await run(async () =>
    removeBagTemplateItem(await context(), {
      templateId: field(form, 'templateId'),
      label: field(form, 'label'),
    }),
  );
}

export async function renameBagTemplateAction(form: FormData): Promise<void> {
  await run(async () =>
    renameBagTemplate(await context(), {
      templateId: field(form, 'templateId'),
      name: field(form, 'name'),
    }),
  );
}

export async function removeBagTemplateAction(form: FormData): Promise<void> {
  await run(async () =>
    removeBagTemplate(await context(), { templateId: field(form, 'templateId') }),
  );
}
