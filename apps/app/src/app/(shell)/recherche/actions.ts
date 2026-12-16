'use server';

import { DbError } from '@pluka/db';
import { DomainError, requestCatalogueRace, requestUnlistedRace } from '@pluka/domain';
import { redirect } from 'next/navigation';

import { raceCatalogueContext } from '@/lib/race-catalogue';
import { requireSession } from '@/lib/session';

/**
 * Demandes de course — 00_PRODUCT_SPEC §4.2, migration 0166.
 *
 * Deux formulaires sans JavaScript. Le résultat revient dans l'adresse de la
 * recherche (`demande=ok|limite|invalide`) : la page se relit avec le même
 * terme, et le message dit ce qui s'est passé.
 */

function back(term: string, outcome: 'ok' | 'limite' | 'invalide'): never {
  const params = new URLSearchParams({ demande: outcome });
  if (term !== '') params.set('q', term);
  redirect(`/recherche?${params.toString()}#demande`);
}

export async function requestCatalogueRaceAction(form: FormData): Promise<void> {
  const session = await requireSession('/recherche');
  const term = String(form.get('q') ?? '').slice(0, 120);
  let outcome: 'ok' | 'limite' | 'invalide';

  try {
    const result = await requestCatalogueRace(raceCatalogueContext(session), {
      entryId: String(form.get('entryId') ?? ''),
    });
    outcome = result === 'limited' ? 'limite' : 'ok';
  } catch (error) {
    // Une entrée retirée du catalogue entre-temps répond « introuvable » :
    // c'est une réponse, pas une panne.
    if (
      !(error instanceof DomainError) &&
      !(error instanceof DbError && error.code === 'not_found')
    ) {
      throw error;
    }
    outcome = 'invalide';
  }

  back(term, outcome);
}

export async function requestUnlistedRaceAction(form: FormData): Promise<void> {
  const session = await requireSession('/recherche');
  const term = String(form.get('q') ?? '').slice(0, 120);
  let outcome: 'ok' | 'limite' | 'invalide';

  try {
    const result = await requestUnlistedRace(raceCatalogueContext(session), {
      name: String(form.get('name') ?? ''),
      websiteUrl: String(form.get('websiteUrl') ?? ''),
      month: String(form.get('month') ?? ''),
    });
    outcome = result === 'limited' ? 'limite' : 'ok';
  } catch (error) {
    if (!(error instanceof DomainError)) throw error;
    outcome = 'invalide';
  }

  back(term, outcome);
}
