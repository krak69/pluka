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
let runnerEmail = '';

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
  runnerEmail = (await signInNewRunner(context, 'forts')).email;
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

test('E2E-S01/S02 côté coureur — l’Accueil et la course disent ce qui a changé, sans rien modifier', async ({
  page,
  context,
}) => {
  // Les deux publications ont touché sa préparation (S01, S02).
  await expect(async () => {
    const { count } = await serviceClient()
      .from('participant_change_impacts')
      .select('change_event_id', { count: 'exact', head: true })
      .eq('participant_race_id', participantRaceId)
      .eq('impacted_module', 'plan');
    expect(count).toBe(2);
  }).toPass({ timeout: 60_000 });
  const { data: before } = await serviceClient()
    .from('race_plans')
    .select('id, version, status')
    .eq('participant_race_id', participantRaceId);

  await signInExisting(context, runnerEmail);

  // Le Plan le dit aussi, sans rien avoir changé (§46).
  await page.goto(`/courses/${participantRaceId}/plan`);
  const notice = page
    .getByRole('status')
    .filter({ hasText: 'informations officielles ont changé' });
  await expect(notice).toContainText('2 informations officielles ont changé');
  await expect(notice).toContainText('Parcours : 31 km → 33 km');
  await expect(notice).toContainText('Rien n’a été modifié dans ton Plan');
  await expect(notice.getByRole('link', { name: 'Voir les changements' })).toHaveAttribute(
    'href',
    `/courses/${participantRaceId}/course#changements`,
  );

  // L'Accueil : une ligne, en tête de « À faire maintenant ».
  await page.goto('/');
  const todo = page.getByRole('region', { name: 'À faire maintenant' });
  const line = todo.getByRole('link', { name: /Consulter une modification officielle/ });
  await expect(line).toBeVisible();
  await expect(line).toContainText('2 informations de ta course ont changé');
  await expect(todo.getByRole('listitem').first()).toContainText(
    'Consulter une modification officielle',
  );
  await line.click();
  await page.waitForURL(/\/course#changements$/);

  // La course : l'avant, l'après, et rien de modifié à sa place.
  const changes = page.getByRole('region', { name: 'Changements officiels' });
  await expect(changes).toBeVisible();
  await expect(
    changes.getByText('Rien n’a été modifié à ta place', { exact: false }),
  ).toBeVisible();
  const revised = changes.getByRole('listitem').filter({ hasText: '33 km' });
  await expect(revised).toContainText('Parcours');
  await expect(revised.locator('.oc-before')).toHaveText('31 km');
  await expect(revised).toContainText('Nouveau');
  await expect(
    changes.getByRole('listitem').filter({ hasText: 'Nouvelle information : 31 km' }),
  ).toBeVisible();

  // La fiche de l'épreuve suit l'information publiée (0150) : un seul chiffre.
  await expect(page.getByText('33,0 km', { exact: true })).toBeVisible();
  await expect(page.getByText('30,0 km', { exact: true })).toHaveCount(0);

  // Il en prend connaissance : la ligne de l'Accueil s'en va, l'historique reste.
  await changes.getByRole('button', { name: 'J’ai pris connaissance' }).click();
  await expect(changes.getByRole('button', { name: 'J’ai pris connaissance' })).toHaveCount(0);
  await expect(changes.getByText('Nouveau', { exact: false })).toHaveCount(0);
  await expect(changes.getByRole('listitem').filter({ hasText: '33 km' })).toBeVisible();

  await page.goto('/');
  await expect(page.getByText('Consulter une modification officielle')).toHaveCount(0);
  await page.goto(`/courses/${participantRaceId}/plan`);
  await expect(page.getByText('informations officielles ont changé')).toHaveCount(0);
  await page.goto('/');
  await expect(page.getByText('33,0 km', { exact: true }).first()).toBeVisible();

  // Son Plan n'a pas bougé (§46) : même ligne, même version.
  const { data: after } = await serviceClient()
    .from('race_plans')
    .select('id, version, status')
    .eq('participant_race_id', participantRaceId);
  expect(after).toEqual(before);
});
