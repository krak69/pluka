import { expect, test } from '@playwright/test';

import { prepareRace, serviceClient, signInNewRunner } from './support/runner';

/**
 * ACCEPTANCE_CRITERIA §42, E2E-C03 — achat du Race Pass.
 *
 *   offre → paiement (prestataire de test) → webhook → droit → retour à la course → Plan modifiable
 *
 * Le droit ne naît que du webhook vérifié et traité par le worker, jamais du
 * bouton : le test attend qu'il existe, puis vérifie qu'il est unique.
 */
test('E2E-C03 — le Race Pass s’achète, revient à la course et ouvre le changement d’objectif', async ({
  page,
  context,
}) => {
  const runner = await signInNewRunner(context, 'racepass');
  const participantRaceId = await prepareRace(page, '05:30');

  await page.goto(`/offre?course=${participantRaceId}`);
  await page.getByRole('button', { name: 'Choisir Race Pass' }).click();

  await page.waitForURL(/\/paiement-test\//);
  await page.getByRole('button', { name: 'Débloquer ma préparation' }).click();

  // Le webhook passe par le worker : la page de retour dit d'abord « en cours ».
  await page.waitForURL(/\/offre\/merci/);
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Ton Race Pass est actif.' })).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: 60_000 });

  // Un seul droit, sur cette course.
  const { data: entitlements } = await serviceClient()
    .from('entitlements')
    .select('kind, status, participant_race_id')
    .eq('user_id', runner.userId);
  expect(entitlements).toEqual([
    { kind: expect.any(String), status: 'active', participant_race_id: participantRaceId },
  ]);

  // Retour au bon contexte, et la modification est acceptée par le serveur.
  await page.getByRole('link', { name: 'Commencer ma préparation' }).click();
  await page.waitForURL(new RegExp(`/courses/${participantRaceId}/plan`));

  await page.goto(`/courses/${participantRaceId}/objectif`);
  await expect(page.getByText('Changer d’objectif demande le Race Pass')).toHaveCount(0);
  await page.getByLabel('Objectif').fill('05:00');
  await page.getByRole('button', { name: 'Recaler mon plan' }).click();
  await expect(page.getByText('Cette modification demande le Race Pass')).toHaveCount(0);
  await expect(async () => {
    await page.reload();
    await expect(page.getByLabel('Objectif')).toHaveValue('5:00', { timeout: 2_000 });
  }).toPass({ timeout: 20_000 });
});
