import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { inviteParticipant, organizerClient } from './support/organizer';
import { datedRace, readWorld, serviceClient, signInAs, signInNewRunner } from './support/runner';

/**
 * ACCEPTANCE_CRITERIA §47, E2E-C15 — invitation organisateur.
 *
 *   /invitation/{jeton} → aperçu → connexion → activation → Organizer Included
 *   → objectif → Plan
 *
 * Attendu : pas de prix, une seule activation, un lien consommé, et un Plan
 * que l'organisation ne lit pas (AGENTS §19).
 */
test('E2E-C15 — une invitation s’active une fois, offre la préparation, et le Plan reste privé', async ({
  page,
  context,
  browser,
}) => {
  const world = readWorld();
  const race = await datedRace(60);
  const email = `invite-${randomUUID().slice(0, 8)}@e2e.pluka.test`;
  const link = await inviteParticipant(world.organizerEmail, race.raceId, {
    firstName: 'Lou',
    lastName: 'Martin',
    email,
  });
  const raceName = 'Trail J-60 30K';

  // L'aperçu, sans session : la course, l'accès offert, aucun prix.
  await page.goto(link);
  await expect(page.getByRole('heading', { name: `Prépare ${raceName}` })).toBeVisible();
  await expect(page.getByText('t’est offert par l’organisation')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Me connecter pour activer' })).toBeVisible();
  expect(await page.locator('body').innerText()).not.toMatch(/€|Race Pass|PLUKA\+/);

  // Connecté avec l'adresse invitée : activation.
  const runner = await signInAs(context, email);
  await page.goto(link);
  await page.getByRole('button', { name: 'Activer mon espace' }).click();
  await expect(page.getByRole('heading', { name: 'Ton espace est activé' })).toBeVisible();
  const participantRaceId = new URL(page.url()).searchParams.get('participation') ?? '';
  expect(participantRaceId).toMatch(/^[0-9a-f-]{36}$/);

  // Organizer Included, sur cette course seulement.
  const { data: rights } = await serviceClient()
    .from('entitlements')
    .select('kind, status, participant_race_id')
    .eq('participant_race_id', participantRaceId);
  expect(rights).toEqual([
    { kind: 'organizer_included', status: 'active', participant_race_id: participantRaceId },
  ]);

  // Objectif → Plan, et la préparation complète est ouverte, sans prix.
  await page.getByRole('link', { name: 'Choisir mon objectif' }).click();
  await page.getByLabel('Objectif').fill('5:30');
  await page.getByRole('button', { name: 'Créer mon plan' }).click();
  await expect(page.getByText('Changer d’objectif').first()).toBeVisible();
  await expect(page.getByText('Changer d’objectif demande le Race Pass')).toHaveCount(0);
  await page.goto(`/courses/${participantRaceId}/plan`);
  await expect(page.getByRole('button', { name: 'Activer la nutrition' })).toBeEnabled();
  expect(await page.locator('main').innerText()).not.toMatch(/€/);

  // Le lien est consommé : rouvert, il ne s'active plus.
  await page.goto(link);
  await expect(page.getByRole('heading', { name: 'Invitation indisponible' })).toBeVisible();
  await expect(page.getByText('Ce lien a déjà été utilisé')).toBeVisible();

  // Une seule activation : un autre compte n'y peut rien.
  const other = await browser.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  await signInNewRunner(other, 'intrus');
  const otherPage = await other.newPage();
  await otherPage.goto(link);
  await expect(otherPage.getByRole('button', { name: 'Activer mon espace' })).toHaveCount(0);
  await other.close();
  const { data: owner } = await serviceClient()
    .from('participant_races')
    .select('user_id')
    .eq('id', participantRaceId)
    .single();
  expect(owner?.user_id).toBe(runner.userId);

  // L'organisation, même propriétaire, ne lit pas le Plan, qui existe bien.
  const { count: existing } = await serviceClient()
    .from('race_plans')
    .select('id', { count: 'exact', head: true })
    .eq('participant_race_id', participantRaceId);
  expect(existing).toBeGreaterThan(0);
  const { client } = await organizerClient(world.organizerEmail);
  const { data: plans, error } = await client
    .from('race_plans')
    .select('id')
    .eq('participant_race_id', participantRaceId);
  expect(error === null ? plans : []).toEqual([]);
});
