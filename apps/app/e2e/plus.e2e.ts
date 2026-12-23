import { expect, test } from '@playwright/test';

import {
  grantPlus,
  parisDatePlus,
  readWorld,
  serviceClient,
  signInNewRunner,
  submitOutingForm,
} from './support/runner';

/**
 * E2E-C13, C14 — Pass Saison (04_ENTITLEMENTS ; AGENTS §21, §23).
 *
 * C13 : une course ajoutée depuis Ma saison a le premium tout de suite, sans
 * nouvel achat. C14 : une sortie personnelle, sans course, avec ses Conditions
 * à J-14 et sa Nutrition.
 */

test('E2E-C13 — Pass Saison : une nouvelle course depuis Ma saison a le premium sans nouvel achat', async ({
  page,
  context,
}) => {
  const world = readWorld();
  const runner = await signInNewRunner(context, 'plus-saison');
  await grantPlus(runner.userId);

  // Ma saison → Ajouter une course → recherche → l'épreuve.
  await page.goto('/saison');
  await page.getByRole('link', { name: 'Ajouter une course' }).click();
  await page.waitForURL(/\/recherche/);
  await page.locator('#q').fill('Crêtes');
  await page.getByRole('button', { name: 'Chercher' }).click();
  await page.getByRole('link', { name: new RegExp(world.raceName) }).click();
  await page.getByRole('button', { name: 'Je prépare cette course' }).click();
  await page.waitForURL(/\/courses\/[0-9a-f-]+\/objectif/);
  const participantRaceId = /\/courses\/([0-9a-f-]+)\//.exec(page.url())?.[1] ?? '';
  await page.getByLabel('Objectif').fill('5:30');
  await page.getByRole('button', { name: 'Créer mon plan' }).click();
  await expect(page.getByText('Changer d’objectif').first()).toBeVisible();

  // Le premium est là : changer d'objectif ne demande rien.
  await expect(page.getByText('Changer d’objectif demande le Race Pass')).toHaveCount(0);
  await page.getByLabel('Objectif').fill('5:00');
  await page.getByRole('button', { name: 'Recaler mon plan' }).click();
  await expect(page.getByText('Cette modification demande le Race Pass')).toHaveCount(0);
  await expect(async () => {
    await page.reload();
    await expect(page.getByLabel('Objectif')).toHaveValue('5:00', { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });

  // La Nutrition s'active sans renvoi vers l'offre.
  await page.goto(`/courses/${participantRaceId}/plan`);
  await expect(page.getByRole('button', { name: 'Activer la nutrition' })).toBeEnabled();

  // L'offre le dit, et aucun achat n'a eu lieu.
  await page.goto(`/offre?course=${participantRaceId}`);
  await expect(page.getByText('Toutes tes courses sont couvertes.')).toBeVisible();
  const { data: rights } = await serviceClient()
    .from('entitlements')
    .select('kind')
    .eq('user_id', runner.userId);
  expect(rights).toEqual([{ kind: 'plus' }]);
  const { count: passes } = await serviceClient()
    .from('entitlements')
    .select('id', { count: 'exact', head: true })
    .eq('participant_race_id', participantRaceId);
  expect(passes).toBe(0);
});

test('E2E-C14 — Pass Saison : une sortie personnelle, ses Conditions à J-14 et sa Nutrition', async ({
  page,
  context,
}) => {
  const runner = await signInNewRunner(context, 'plus-sortie');
  await grantPlus(runner.userId);

  // Une sortie sans course associée, dans trois jours à 8 h.
  await page.goto('/sorties?nouvelle');
  const outingId = await submitOutingForm(page, {
    name: 'Reco des crêtes',
    day: parisDatePlus(3),
    start: '08:00',
  });
  await expect(page.getByText('Sortie libre', { exact: true })).toBeVisible();

  // Ses Conditions : la prévision arrive sur son parcours, à son horaire.
  await expect(page.getByText(/mise à jour le /)).toBeVisible({ timeout: 60_000 });
  await page.getByText('Voir sur le parcours').click();
  const rows = page.getByRole('list', { name: 'Conditions point par point' });
  await expect(rows.getByRole('listitem').first()).toContainText(/\d{1,2}:\d{2}/);
  await expect(rows.getByRole('listitem').first()).toContainText(/°/);

  // Sa Nutrition : les cibles du coureur, ses produits, une stratégie.
  await page.goto(`/sorties/${outingId}/nutrition`);
  await page.getByRole('button', { name: 'Activer la nutrition' }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.locator('input[name="carbsGPerHour"]').fill('60');
  await dialog.locator('input[name="hydrationMlPerHour"]').fill('500');
  await dialog.locator('input[name="sodiumMgPerHour"]').fill('400');
  await dialog.locator('input[name="caffeineTotalMg"]').fill('0');
  await dialog.getByRole('button', { name: 'Choisir mes produits' }).click();
  await dialog.getByRole('button', { name: 'Ajouter un produit' }).click();
  await dialog.getByPlaceholder('Marque, produit ou saveur').fill('e2e');
  await dialog.getByRole('button', { name: /Ajouter .*Gel Endurance.* à mes produits/ }).click();
  await dialog.getByRole('button', { name: 'Générer ma stratégie' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Ta stratégie', exact: true })).toBeVisible();
  await expect(page.locator('dl.onu-targets')).toContainText('60 g/h');
});
