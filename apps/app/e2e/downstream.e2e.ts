import { expect, test, type Locator, type Page } from '@playwright/test';

import {
  activateRaceNutrition,
  buyRacePass,
  datedRace,
  prepareRace,
  serviceClient,
  shareAssistantLink,
  signInNewRunner,
} from './support/runner';

/**
 * ACCEPTANCE_CRITERIA §44, E2E-C10 — ce qui dépend du Plan suit le Plan.
 *
 *   section modifiée → Plan vN+1 → Assistance recalée → Conditions recalées
 *   → Nutrition : revue, puis validation
 *
 * La course part à J-14 pour que les Conditions existent. Une prise modifiée
 * par le coureur avant le changement l'est toujours après : rien n'est écrasé
 * en silence (NUTRITION_ENGINE §61 à §66).
 */

/**
 * L'heure de passage au Col des Fées dans le Plan actif, au format de l'écran.
 * Le Plan fait foi : l'Assistance et les Conditions doivent la reprendre.
 */
async function planClock(participantRaceId: string): Promise<string> {
  const service = serviceClient();
  const { data: plan } = await service
    .from('race_plans')
    .select('id')
    .eq('participant_race_id', participantRaceId)
    .eq('status', 'active')
    .single();
  const { data: points } = await service
    .from('plan_waypoints')
    .select('planned_arrival_at, race_waypoints!inner(name)')
    .eq('race_plan_id', String(plan?.id))
    .eq('race_waypoints.name', 'Col des Fées');
  const at = points?.[0]?.planned_arrival_at;
  if (typeof at !== 'string') throw new Error('passage au Col des Fées introuvable');
  return new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Paris',
  }).format(new Date(at));
}

async function clockOf(locator: Locator): Promise<string> {
  const text = (await locator.innerText()).trim();
  const clock = /\d{1,2}:\d{2}/.exec(text)?.[0];
  if (clock === undefined) throw new Error(`aucune heure dans « ${text} »`);
  return clock;
}

async function activePlanVersion(participantRaceId: string): Promise<number> {
  const { data } = await serviceClient()
    .from('race_plans')
    .select('version')
    .eq('participant_race_id', participantRaceId)
    .eq('status', 'active')
    .single();
  return Number(data?.version ?? 0);
}

/** L'heure du Col des Fées sur l'écran Conditions, une fois la prévision arrivée. */
async function conditionsEta(page: Page, participantRaceId: string): Promise<string> {
  await page.goto(`/courses/${participantRaceId}/plan/conditions`);
  const row = page
    .getByRole('region', { name: 'Point par point · selon ton plan' })
    .getByRole('button', { name: /Col des Fées/ });
  await expect(row).toBeVisible({ timeout: 60_000 });
  return clockOf(row.locator('.cd-row-eta'));
}

test('E2E-C10 — une section modifiée recale Assistance, Conditions et Nutrition, sans écraser une prise modifiée', async ({
  page,
  context,
  browser,
}) => {
  const race = await datedRace(14);
  await signInNewRunner(context, 'aval');
  const participantRaceId = await prepareRace(page, '5:30', race.racePath);
  await buyRacePass(page, participantRaceId);
  await activateRaceNutrition(page, participantRaceId, 60);

  // Avant : l'assistant, les Conditions, une prise modifiée par le coureur.
  const link = await shareAssistantLink(page, participantRaceId);
  const assistant = await browser.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  const view = await assistant.newPage();
  await view.goto(link);
  const before = await planClock(participantRaceId);
  expect(await clockOf(view.locator('.ax-time').first())).toBe(before);
  expect(await conditionsEta(page, participantRaceId)).toBe(before);

  await page.goto(`/courses/${participantRaceId}/plan`);
  await page.locator('.pl-take-row').first().click();
  await page
    .getByRole('button', { name: /^Un .*Gel Endurance.* de plus$/ })
    .first()
    .click();
  await page.getByRole('button', { name: 'Garder ces produits' }).click();
  await expect(page.getByText('Modifiée par toi').first()).toBeVisible();
  const customized = await page.locator('.nu-custom').count();
  const versionBefore = await activePlanVersion(participantRaceId);

  // Le coureur ajoute trois minutes à la section Départ → Col des Fées.
  await page
    .getByRole('button', { name: 'Trois minutes de plus sur cette section' })
    .first()
    .click();
  await expect(page.getByText('Durée imposée').first()).toBeVisible();

  // Plan vN+1, et le passage au Col des Fées a bougé.
  await expect.poll(() => activePlanVersion(participantRaceId)).toBe(versionBefore + 1);
  const after = await planClock(participantRaceId);
  expect(after).not.toBe(before);

  // Nutrition : le Plan a changé, la prise modifiée est gardée et signalée.
  await page.reload();
  const review = page.getByRole('region', { name: 'Ton Plan a changé : vérifie ta Nutrition' });
  await expect(review).toBeVisible();
  await expect(review.getByText('Les prises que tu as modifiées')).toBeVisible();
  await review.getByRole('button', { name: 'Appliquer au nouveau Plan' }).click();
  await expect(review).toHaveCount(0);
  await expect(page.locator('.nu-custom')).toHaveCount(customized);

  // Assistance : le passage estimé suit le Plan.
  await expect(async () => {
    await view.reload();
    expect(await clockOf(view.locator('.ax-time').first())).toBe(after);
  }).toPass({ timeout: 30_000 });
  await assistant.close();

  // Conditions : la prévision est relue aux nouvelles heures de passage.
  await expect(async () => {
    expect(await conditionsEta(page, participantRaceId)).toBe(after);
  }).toPass({ timeout: 90_000 });
});
