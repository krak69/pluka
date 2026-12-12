import { expect, test } from '@playwright/test';

import { readWorld, signInNewRunner } from './support/runner';

/**
 * ACCEPTANCE_CRITERIA §41 — coureur gratuit.
 *
 * E2E-C01 : fiche épreuve → « Je prépare cette course » → objectif → Plan
 * initial, sans paiement ; la course et ses informations restent lisibles.
 * E2E-C02 : depuis ce Plan gratuit, changer d'objectif mène au Race Pass, et
 * le Plan reste visible.
 */
test('E2E-C01/C02 — premier Plan gratuit, puis le changement d’objectif demande le Race Pass', async ({
  page,
  context,
}) => {
  const world = readWorld();
  await signInNewRunner(context, 'free');

  await page.goto(world.racePath);
  await expect(
    page.getByRole('heading', { name: new RegExp(world.raceName) }).first(),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Je prépare cette course' }).click();

  await page.waitForURL(/\/courses\/[0-9a-f-]+\/objectif/);
  const participantRaceId = /\/courses\/([0-9a-f-]+)\//.exec(page.url())?.[1] ?? '';
  await expect(
    page.getByText('Avec l’accès gratuit, cet objectif ne se change plus'),
  ).toBeVisible();

  await page.getByLabel('Objectif').fill('05:30');
  await page.getByRole('button', { name: 'Créer mon plan' }).click();

  // Le Plan existe : l'écran passe en « Changer d'objectif », verrouillé en gratuit.
  await expect(page.getByText('Changer d’objectif demande le Race Pass')).toBeVisible();

  // Le Plan : les points de passage de l'organisateur, sans paiement demandé.
  await page.goto(`/courses/${participantRaceId}/plan`);
  for (const point of ['Col des Fées', 'Refuge du Lac', 'Arrivée']) {
    await expect(page.getByText(point).first()).toBeVisible();
  }
  await expect(page.getByText('Paiement simulé')).toHaveCount(0);

  // Les informations de course restent ouvertes en gratuit.
  await page.goto(`/courses/${participantRaceId}/course`);
  await expect(page.getByText('Col des Fées').first()).toBeVisible();

  // E2E-C02 : le changement d'objectif est verrouillé, le Plan reste là.
  await page.goto(`/courses/${participantRaceId}/objectif`);
  await expect(page.getByText('Changer d’objectif demande le Race Pass')).toBeVisible();
  await page.getByLabel('Objectif').fill('05:00');
  await page.getByRole('button', { name: 'Recaler mon plan' }).click();
  // Le serveur refuse, quel que soit l'état de l'écran : la décision n'est pas côté client.
  await expect(
    page.getByText('Cette modification demande le Race Pass sur cette course.'),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Objectif')).toHaveValue('5:30');

  await page.goto(`/courses/${participantRaceId}/plan`);
  await expect(page.getByText('Refuge du Lac').first()).toBeVisible();
});
