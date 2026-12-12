import { expect, test } from '@playwright/test';

import { buyRacePass, prepareRace, signInNewRunner } from './support/runner';

/**
 * ACCEPTANCE_CRITERIA §42, E2E-C05 — Assistance.
 *
 *   Assistance → ajouter un assistant → rendez-vous → partager → ouvrir le lien privé
 *
 * Le lien s'ouvre dans un navigateur sans session : aucun compte n'est
 * demandé à l'assistant. Il montre le rendez-vous et l'heure tirée du Plan,
 * et rien de privé du coureur (son email, ses cibles). Révoqué, il se ferme.
 */
test('E2E-C05 — un assistant reçoit un lien privé qui montre ses rendez-vous, sans compte', async ({
  page,
  context,
  browser,
}) => {
  const runner = await signInNewRunner(context, 'assistance');
  const participantRaceId = await prepareRace(page, '05:30');
  await buyRacePass(page, participantRaceId);

  await page.goto(`/courses/${participantRaceId}/assistance`);
  await page.getByRole('button', { name: 'Avec assistance' }).click();
  const add = page.locator('form.as-add-person');
  await add.getByLabel('Prénom').fill('Camille');
  await add.getByRole('button', { name: 'Ajouter cette personne' }).click();

  const point = page.getByLabel('Point du rendez-vous avec Camille');
  await point.selectOption({
    label: await point.locator('option', { hasText: 'Col des Fées' }).innerText(),
  });
  await page.getByRole('button', { name: 'Ajouter ce rendez-vous' }).click();
  await expect(page.getByText('Col des Fées').first()).toBeVisible();

  await page.getByRole('button', { name: 'Créer son lien' }).click();
  const link = await page.getByLabel('Lien privé de Camille').inputValue();
  expect(link).toMatch(/\/a\/[^/]+$/);

  // L'assistant : un autre navigateur, sans session.
  const assistant = await browser.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  const view = await assistant.newPage();
  await view.goto(link);
  await expect(view.getByText('Lien privé · Assistance')).toBeVisible();
  await expect(view.getByRole('heading', { name: 'Col des Fées' })).toBeVisible();
  await expect(view.getByText('Passage estimé')).toBeVisible();
  await expect(view).not.toHaveURL(/connexion/);
  const body = (await view.locator('body').innerText()).toLowerCase();
  expect(body).not.toContain(runner.email.toLowerCase());
  expect(body).not.toContain('glucides');

  // Révoqué : le même lien ne montre plus rien.
  await page.getByRole('button', { name: 'Révoquer le lien' }).click();
  await expect(page.getByRole('button', { name: 'Créer son lien' })).toBeVisible();
  await view.reload();
  await expect(view.getByRole('heading', { name: 'Col des Fées' })).toHaveCount(0);
  await assistant.close();
});
