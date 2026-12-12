import { expect, test } from '@playwright/test';

import { buyRacePass, prepareRace, signInNewRunner } from './support/runner';

/**
 * ACCEPTANCE_CRITERIA §42, E2E-C04 — Nutrition.
 *
 *   Plan → Nutrition → cibles → produits → génération → édition → À préparer
 *
 * Les produits viennent du catalogue, ajoutés depuis la modale même ; la
 * stratégie est relue après rechargement (persistée), et les cibles modifiées
 * sont celles que le coureur a saisies, jamais d'autres.
 */
test('E2E-C04 — la stratégie Nutrition se génère, se modifie et dit quoi préparer', async ({
  page,
  context,
}) => {
  await signInNewRunner(context, 'nutrition');
  const participantRaceId = await prepareRace(page, '05:30');
  await buyRacePass(page, participantRaceId);

  await page.goto(`/courses/${participantRaceId}/plan`);
  await page.getByRole('button', { name: 'Activer la nutrition' }).click();
  const dialog = page.locator('dialog[open]');

  // Les cibles : celles du coureur.
  await dialog.locator('input[name="carbsGPerHour"]').fill('60');
  await dialog.locator('input[name="hydrationMlPerHour"]').fill('500');
  await dialog.locator('input[name="sodiumMgPerHour"]').fill('400');
  await dialog.locator('input[name="caffeineTotalMg"]').fill('0');
  await dialog.getByRole('button', { name: 'Choisir mes produits' }).click();

  // Les produits : ajoutés depuis le catalogue, ils sont choisis d'office.
  await dialog.getByRole('button', { name: 'Ajouter un produit' }).click();
  await dialog.getByPlaceholder('Marque, produit ou saveur').fill('e2e');
  await dialog.getByRole('button', { name: /Ajouter .*Gel Endurance.* à mes produits/ }).click();
  await dialog.getByRole('button', { name: /Ajouter .*Boisson Effort.* à mes produits/ }).click();
  await expect(dialog.getByRole('button', { name: /Gel Endurance/, pressed: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: /Boisson Effort/, pressed: true })).toBeVisible();

  await dialog.getByRole('button', { name: 'Générer ma stratégie' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);

  // Persistée : relue après rechargement, avec sa couverture.
  await page.reload();
  await expect(page.getByText('Couverture').first()).toBeVisible();
  await expect(page.getByText('Gel Endurance').filter({ visible: true }).first()).toBeVisible();

  // Édition : une cible change, la stratégie est recalculée sur elle.
  await page.getByRole('button', { name: 'Mes paramètres' }).click();
  await dialog.locator('input[name="carbsGPerHour"]').fill('70');
  await dialog.getByRole('button', { name: 'Choisir mes produits' }).click();
  await dialog.getByRole('button', { name: 'Recalculer ma stratégie' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await page.reload();
  await page.getByRole('button', { name: 'Mes paramètres' }).click();
  await expect(dialog.locator('input[name="carbsGPerHour"]')).toHaveValue('70');
  await dialog.getByRole('button', { name: 'Fermer sans enregistrer' }).click();

  // À préparer : ce qu'il faut emporter, produit par produit.
  await page.getByRole('button', { name: 'À préparer' }).first().click();
  await expect(page.getByText('À préparer pour cette course')).toBeVisible();
  await expect(page.getByText('Gel Endurance').filter({ visible: true }).last()).toBeVisible();
});
