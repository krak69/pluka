import { randomUUID } from 'node:crypto';

import { expect, test, type Page } from '@playwright/test';

import { readStackEnv } from './support/env';
import { onePagePdf } from './support/pdf';
import {
  parisDatePlus,
  prepareRace,
  serviceClient,
  signInExisting,
  signInNewRunner,
} from './support/runner';
import { buildOrganization, buildRace } from './support/world';

/**
 * ACCEPTANCE_CRITERIA §48, E2E-S01 et S02 — une source change.
 *
 * La chaîne réelle : l'organisateur dépose un PDF, le worker l'ingère, le lit,
 * en extrait les candidats (extraction déterministe : la pile e2e n'a pas
 * d'IA), puis l'organisateur publie. Une seconde source qui dit autre chose
 * devient une contradiction, jamais une publication.
 *
 * Organisation et épreuve à part, à J+30 ; un coureur y a déjà son Plan, pour
 * que l'impact d'une publication ait quelqu'un à toucher.
 */

test.describe.configure({ mode: 'serial' });

const suffix = randomUUID().slice(0, 6);
const EVENT = `Trail des Forts ${suffix}`;

let organizationId = '';
let organizerEmail = '';
let raceId = '';
let racePath = '';
let participantRaceId = '';

test.beforeAll(async ({ browser }) => {
  const stack = readStackEnv();
  const owner = await buildOrganization(stack, {
    name: `Forts Organisation ${suffix}`,
    slug: `forts-${suffix}`,
    ownerEmail: `orga-forts-${suffix}@e2e.pluka.test`,
  });
  organizationId = owner.organizationId;
  organizerEmail = owner.organizerEmail;
  const startDate = parisDatePlus(30);
  const race = await buildRace(stack, owner, {
    eventName: EVENT,
    eventSlug: `trail-des-forts-${suffix}`,
    year: Number(startDate.slice(0, 4)),
    startDate,
    startAt: `${startDate}T06:00:00Z`,
    raceName: 'Trail des Forts 30K',
    raceSlug: '30k',
  });
  raceId = race.raceId;
  racePath = race.racePath;

  const context = await browser.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  await signInNewRunner(context, 'forts');
  participantRaceId = await prepareRace(await context.newPage(), '5:30', racePath);
  await context.close();
});

/** Dépose un PDF depuis Ma course › Sources, et attend que PLUKA l'ait analysé. */
async function addDocument(page: Page, fileName: string, lines: readonly string[]): Promise<void> {
  await page.goto(`/org/${organizationId}`);
  await page.getByRole('link', { name: 'Ma course' }).first().click();
  await page.getByRole('link', { name: 'Sources', exact: true }).click();
  await page.waitForURL(/\/course\/sources/);

  const summary = page.getByText('Déposer un PDF');
  if (!(await page.getByLabel('Fichier PDF').isVisible())) await summary.click();
  await page.getByLabel('Fichier PDF').setInputFiles({
    name: fileName,
    mimeType: 'application/pdf',
    buffer: onePagePdf(lines),
  });
  await page.getByRole('button', { name: 'Déposer le PDF' }).click();

  // Le titre affiché est le nom du fichier sans son extension.
  const row = page.getByRole('listitem').filter({ hasText: fileName.replace(/\.pdf$/, '') });
  await expect(row).toBeVisible();
  await expect(async () => {
    await page.reload();
    await expect(row.getByText('Analysé', { exact: true })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 90_000 });
}

async function openInformation(page: Page, panel: 'a-verifier' | 'publiees'): Promise<void> {
  await page.goto(`/org/${organizationId}/course/informations?volet=${panel}`);
}

async function currentDistance(): Promise<{ version: number; value: number }[]> {
  const { data: fact } = await serviceClient()
    .from('race_facts')
    .select('id')
    .eq('race_id', raceId)
    .eq('fact_key', 'course/distance')
    .single();
  const { data } = await serviceClient()
    .from('race_fact_versions')
    .select('version_number, value_number')
    .eq('fact_id', String(fact?.id))
    .order('version_number');
  return (data ?? []).map((row) => ({
    version: row.version_number,
    value: Number(row.value_number),
  }));
}

test('E2E-S01 — source déposée, analysée, candidat publié : fait versionné, provenance, impact', async ({
  page,
  context,
}) => {
  await signInExisting(context, organizerEmail);
  await addDocument(page, 'reglement-forts.pdf', [
    'Reglement',
    'Parcours',
    'Le parcours mesure 31 km pour 1800 m D+.',
  ]);

  // Les candidats attendent l'organisateur : rien n'est publié sans lui.
  await openInformation(page, 'a-verifier');
  const distance = page.getByRole('listitem').filter({ hasText: '31 km' });
  await expect(distance.getByText(/^À vérifier/)).toBeVisible();
  await expect(distance.getByText('« parcours mesure 31 km » — page 1')).toBeVisible();
  expect(await currentDistance()).toEqual([]);

  await distance.getByRole('button', { name: /^Publier/ }).click();
  await expect(page.getByRole('listitem').filter({ hasText: '31 km' })).toHaveCount(0);

  // Publiée, avec sa provenance : le document d'où elle vient.
  await openInformation(page, 'publiees');
  const published = page.locator('li.cr-fact').filter({ hasText: '31 km' });
  await expect(published).toBeVisible();
  await expect(published.getByText(/reglement-forts/)).toBeVisible();

  // Le fait est versionné.
  expect(await currentDistance()).toEqual([{ version: 1, value: 31 }]);

  // L'impact se calcule pour le coureur qui a un Plan : signalé, pas recalculé.
  await expect(async () => {
    const { data } = await serviceClient()
      .from('participant_change_impacts')
      .select('impacted_module')
      .eq('participant_race_id', participantRaceId);
    expect((data ?? []).map((row) => row.impacted_module)).toContain('plan');
  }).toPass({ timeout: 60_000 });
});

test('E2E-S02 — une nouvelle source contredit le fait : contradiction, aucune publication automatique', async ({
  page,
  context,
}) => {
  await signInExisting(context, organizerEmail);
  await addDocument(page, 'guide-coureur-forts.pdf', [
    'Guide coureur',
    'Parcours',
    'Le parcours mesure 33 km pour 1800 m D+.',
  ]);

  await openInformation(page, 'a-verifier');
  const conflict = page.getByRole('listitem').filter({ hasText: '33 km' });
  await expect(conflict.getByText(/^Contradiction/)).toBeVisible();
  await expect(conflict.getByText('Publié aujourd’hui : 31 km')).toBeVisible();

  // Rien n'a bougé : la version publiée reste la première.
  expect(await currentDistance()).toEqual([{ version: 1, value: 31 }]);
  await openInformation(page, 'publiees');
  await expect(page.locator('li.cr-fact').filter({ hasText: '31 km' })).toBeVisible();
  await expect(page.locator('li.cr-fact').filter({ hasText: '33 km' })).toHaveCount(0);

  // L'organisateur tranche : une version 2, la première reste telle quelle.
  await openInformation(page, 'a-verifier');
  await conflict.getByRole('button', { name: /^Remplacer la valeur publiée/ }).click();
  await expect(page.getByRole('listitem').filter({ hasText: '33 km' })).toHaveCount(0);
  expect(await currentDistance()).toEqual([
    { version: 1, value: 31 },
    { version: 2, value: 33 },
  ]);
});
