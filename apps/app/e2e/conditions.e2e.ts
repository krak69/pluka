import { randomUUID } from 'node:crypto';

import { expect, test } from '@playwright/test';

import { readStackEnv } from './support/env';
import {
  buyRacePass,
  prepareRace,
  readWorld,
  serviceClient,
  signInNewRunner,
} from './support/runner';
import { buildRace } from './support/world';

/**
 * E2E-C06, C07 — Conditions J-14 (WEATHER_CONDITIONS §6 à §12, AGENTS §17).
 *
 * Chaque test pose une épreuve datée par rapport à aujourd'hui, dans le fuseau
 * de la course : J-15 puis J-14. La prévision vient du faux Open-Meteo local ;
 * le worker la demande avec son vrai adaptateur.
 */

/** Le jour calendaire, à Paris, dans `days` jours. */
function parisDatePlus(days: number): string {
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

async function datedRace(days: number) {
  const world = readWorld();
  const startDate = parisDatePlus(days);
  const suffix = randomUUID().slice(0, 6);
  return buildRace(readStackEnv(), world, {
    eventName: `Trail J-${String(days)} ${suffix}`,
    eventSlug: `trail-j${String(days)}-${suffix}`,
    year: Number(startDate.slice(0, 4)),
    startDate,
    // 07:00 ou 08:00 à Paris : le même jour calendaire qu'en UTC.
    startAt: `${startDate}T06:00:00Z`,
    raceName: `Trail J-${String(days)} 30K`,
    raceSlug: '30k',
  });
}

async function forecastRuns(participantRaceId: string): Promise<number> {
  const service = serviceClient();
  const { data: plans } = await service
    .from('race_plans')
    .select('id')
    .eq('participant_race_id', participantRaceId);
  const planIds = (plans ?? []).map((plan) => plan.id as string);
  if (planIds.length === 0) return 0;
  const { count } = await service
    .from('weather_forecast_runs')
    .select('id', { count: 'exact', head: true })
    .in('race_plan_id', planIds);
  return count ?? 0;
}

test('E2E-C06 — à J-15, aucune prévision, même avec le Race Pass', async ({ page, context }) => {
  const race = await datedRace(15);
  await signInNewRunner(context, 'conditions-j15');
  const participantRaceId = await prepareRace(page, '5:30', race.racePath);
  await buyRacePass(page, participantRaceId);

  // L'Accueil n'annonce aucune condition.
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: /Trail J-15 30K/ })).toBeVisible();
  await expect(page.getByText(/Conditions disponibles ·/)).toHaveCount(0);

  // L'écran dit quand elles ouvriront, et ne montre rien d'autre.
  await page.goto(`/courses/${participantRaceId}/plan/conditions`);
  await expect(
    page.getByRole('heading', { name: /^Conditions disponibles à partir du / }),
  ).toBeVisible();
  await expect(page.getByText('Point par point · selon ton plan')).toHaveCount(0);
  await expect(page.getByText(/^Mise à jour /)).toHaveCount(0);
  await expect(page.getByText('Sur ton parcours')).toHaveCount(0);

  // Et aucune prévision n'a été demandée.
  expect(await forecastRuns(participantRaceId)).toBe(0);
});

test('E2E-C07 — à J-14, Accueil → Conditions : point par point, passage, altitude, mise à jour', async ({
  page,
  context,
}) => {
  const race = await datedRace(14);
  await signInNewRunner(context, 'conditions-j14');
  const participantRaceId = await prepareRace(page, '5:30', race.racePath);
  await buyRacePass(page, participantRaceId);

  await page.goto('/');
  await page.getByRole('link', { name: /Conditions disponibles ·/ }).click();
  await page.waitForURL(`**/courses/${participantRaceId}/plan/conditions`);

  // La première prévision est demandée à l'ouverture ; l'écran se relit seul.
  const list = page.getByRole('region', { name: 'Point par point · selon ton plan' });
  await expect(list).toBeVisible({ timeout: 60_000 });

  const col = list.getByRole('button', { name: /Col des Fées/ });
  await expect(col).toBeVisible();
  // Heure de passage du Plan, altitude du parcours, température.
  await expect(col).toContainText(/\d{1,2}:\d{2}/);
  await expect(col).toContainText(/\d[\d\s ]* m/);
  await expect(col).toContainText(/°/);
  for (const name of ['Départ', 'Refuge du Lac', 'Arrivée']) {
    await expect(list.getByRole('button', { name: new RegExp(name) })).toBeVisible();
  }

  // La fiche du point choisi.
  await col.click();
  const selected = page.locator('.cd-selected');
  await expect(selected.getByRole('heading', { name: 'Col des Fées' })).toBeVisible();
  await expect(selected).toContainText(/passage prévu .*\d{1,2}:\d{2}/);

  // La date de la prévision et sa source.
  await expect(page.getByText(/^Mise à jour /)).toBeVisible();
  await expect(page.getByRole('link', { name: 'Weather data by Open-Meteo.com' })).toBeVisible();

  expect(await forecastRuns(participantRaceId)).toBeGreaterThan(0);
});
