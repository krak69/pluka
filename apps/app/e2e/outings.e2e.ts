import { expect, test } from '@playwright/test';

import {
  activateRaceNutrition,
  buyRacePass,
  parisToday,
  prepareRace,
  raceCarbsTarget,
  readWorld,
  signInNewRunner,
  submitOutingForm,
} from './support/runner';

/**
 * E2E-C11, C12 — sorties liées à une course (00 §19.5 ; 04_ENTITLEMENTS §27
 * à §32 ; AGENTS §23).
 *
 * C11 : « Tester ma stratégie » crée une sortie liée qui reprend les cibles
 * de la course ; le retour propose des ajustements, et la course n'est pas
 * modifiée tant que le coureur ne les applique pas.
 *
 * C12 : le Race Pass inclut deux sorties liées ; la troisième est refusée, et
 * supprimer une sortie ne rend pas sa place.
 */

test('E2E-C11 — Tester ma stratégie : sortie liée, Nutrition reprise, retour, course inchangée', async ({
  page,
  context,
}) => {
  const world = readWorld();
  await signInNewRunner(context, 'sortie-test');
  const participantRaceId = await prepareRace(page, '5:30');
  await buyRacePass(page, participantRaceId);
  await activateRaceNutrition(page, participantRaceId, 60);

  // Accueil → « Tester ma stratégie » : la sortie arrive liée à la course.
  await page.goto('/');
  await page
    .getByRole('link', { name: `Tester ma stratégie ${world.raceName} sur une sortie` })
    .click();
  await expect(
    page.getByRole('heading', { name: `Test de ta stratégie ${world.raceName}` }),
  ).toBeVisible();
  await expect(page.getByText('Ta course n’est pas modifiée.')).toBeVisible();
  const outingId = await submitOutingForm(page, {
    name: `Test stratégie ${world.raceName}`,
    day: parisToday(),
  });
  await expect(page.getByRole('link', { name: world.raceName }).first()).toBeVisible();

  // Sa Nutrition reprend les cibles de la course, à sa propre durée.
  await page.goto(`/sorties/${outingId}/nutrition`);
  await expect(
    page.getByText(`Tes réglages Nutrition de ${world.raceName} sont repris`),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Activer la nutrition' }).click();
  const dialog = page.locator('dialog[open]');
  await expect(dialog.locator('input[name="carbsGPerHour"]')).toHaveValue('60');
  await dialog.getByRole('button', { name: 'Choisir mes produits' }).click();
  await dialog.getByRole('button', { name: 'Générer ma stratégie' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Ta stratégie', exact: true })).toBeVisible();

  // Le retour, le jour venu : il propose, il n'applique rien.
  await page.goto(`/sorties/${outingId}`);
  await page.getByRole('link', { name: 'Faire mon retour' }).click();
  await page.getByRole('group', { name: 'As-tu assez mangé ?' }).getByText('Pas assez').click();
  await page.getByRole('group', { name: 'As-tu assez bu ?' }).getByText('Oui').click();
  await page.getByRole('group', { name: 'Et la digestion ?' }).getByText('Bonne').click();
  await page
    .getByRole('group', { name: 'Ta stratégie était-elle facile à suivre ?' })
    .getByText('Oui')
    .click();
  await page.locator('form.fb-form button[type="submit"]').click();
  await expect(page.getByText('Retour enregistré')).toBeVisible();
  await expect(
    page.getByRole('heading', { name: `Ajustements proposés pour ${world.raceName}` }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Garder ma stratégie telle quelle' }).click();

  // La course reste telle quelle.
  expect(await raceCarbsTarget(page, participantRaceId)).toBe('60');

  // Et ne change qu'une fois l'ajustement confirmé, à la valeur que le
  // coureur saisit : PLUKA propose de revoir la cible, il n'en invente pas.
  await page.goto(`/sorties/${outingId}`);
  const carbs = page.getByLabel('Glucides par heure, nouvelle cible');
  await expect(carbs).toHaveValue('60');
  await carbs.fill('70');
  await page.getByRole('button', { name: `Appliquer à ${world.raceName}` }).click();
  await expect(page.getByText(`Stratégie ${world.raceName} mise à jour`)).toBeVisible();
  await expect(
    page.getByRole('heading', { name: `Ajustements appliqués à ${world.raceName}` }),
  ).toBeVisible();
  expect(await raceCarbsTarget(page, participantRaceId)).toBe('70');
});

test('E2E-C12 — deux sorties incluses avec le Race Pass ; une suppression ne rend pas la place', async ({
  page,
  context,
}) => {
  const world = readWorld();
  await signInNewRunner(context, 'sortie-quota');
  const participantRaceId = await prepareRace(page, '5:30');
  await buyRacePass(page, participantRaceId);

  const quota = page.getByRole('region', { name: world.raceName });
  const ids: string[] = [];
  for (const index of [1, 2]) {
    await page.goto('/sorties?nouvelle');
    ids.push(await submitOutingForm(page, { name: `Sortie ${String(index)}`, day: parisToday() }));
  }

  // Les deux places sont prises : la course n'est plus proposée.
  await page.goto('/sorties');
  await expect(quota.getByRole('img', { name: '2 sorties utilisées sur 2' })).toBeVisible();
  await expect(
    quota.getByText('Tu as utilisé les 2 sorties incluses avec ta course.'),
  ).toBeVisible();
  await expect(quota.getByRole('link', { name: 'Découvrir le Pass Saison' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Préparer une sortie' })).toHaveCount(0);
  await page.goto('/sorties?nouvelle');
  await expect(page.getByRole('button', { name: 'Préparer cette sortie' })).toHaveCount(0);

  // Supprimer la première ne rend pas sa place.
  await page.goto(`/sorties/${ids[0] ?? ''}`);
  await page.getByText('Supprimer la sortie').click();
  await page.getByRole('button', { name: 'Supprimer définitivement' }).click();
  await page.waitForURL(/\/sorties(?:\?.*)?$/);
  await expect(page.getByRole('link', { name: /Sortie 1/ })).toHaveCount(0);
  await expect(quota.getByRole('img', { name: '2 sorties utilisées sur 2' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Préparer une sortie' })).toHaveCount(0);
  await page.goto('/sorties?nouvelle');
  await expect(page.getByRole('button', { name: 'Préparer cette sortie' })).toHaveCount(0);
});
