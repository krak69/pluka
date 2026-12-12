import { randomUUID } from 'node:crypto';

import { participantImportRepository } from '@pluka/db';
import { createParticipantImport, listEditionParticipants } from '@pluka/domain';
import { expect, test, type Page } from '@playwright/test';

import { readStackEnv } from './support/env';
import {
  enableRaceIntelligencePilot,
  invitationLink,
  organizerClient,
  releaseRaceIntelligenceRequests,
} from './support/organizer';
import { parisDatePlus, serviceClient, signInAs, signInExisting } from './support/runner';
import { buildOrganization, buildRace } from './support/world';

/**
 * ACCEPTANCE_CRITERIA §49 et §50, E2E-O01 à O04 — l'espace organisateur.
 *
 * Une organisation à part, avec une épreuve dans 30 jours : ces tests
 * importent, invitent et analysent sans toucher au monde des parcours
 * coureur. Une seconde organisation sert de voisine, qui ne doit rien voir.
 * Les tests s'enchaînent : O03 invite les inscrits que O02 a importés.
 */

test.describe.configure({ mode: 'serial' });

const suffix = randomUUID().slice(0, 6);
const EVENT = `Ultra des Lacs ${suffix}`;
const RACE = 'Ultra des Lacs 30K';
const runners = {
  lou: `lou-${suffix}@e2e.pluka.test`,
  sam: `sam-${suffix}@e2e.pluka.test`,
};

let organizationId = '';
let organizerEmail = '';
let raceId = '';
let editionId = '';
let neighbourEmail = '';

test.beforeAll(async () => {
  const stack = readStackEnv();
  const owner = await buildOrganization(stack, {
    name: `Lacs Organisation ${suffix}`,
    slug: `lacs-${suffix}`,
    ownerEmail: `orga-lacs-${suffix}@e2e.pluka.test`,
  });
  organizationId = owner.organizationId;
  organizerEmail = owner.organizerEmail;
  const startDate = parisDatePlus(30);
  const race = await buildRace(stack, owner, {
    eventName: EVENT,
    eventSlug: `ultra-des-lacs-${suffix}`,
    year: Number(startDate.slice(0, 4)),
    startDate,
    startAt: `${startDate}T06:00:00Z`,
    raceName: RACE,
    raceSlug: '30k',
  });
  raceId = race.raceId;
  const { data } = await serviceClient()
    .from('races')
    .select('edition_id')
    .eq('id', raceId)
    .single();
  editionId = String(data?.edition_id);

  const neighbour = await buildOrganization(stack, {
    name: `Club Voisin ${suffix}`,
    slug: `voisin-${suffix}`,
    ownerEmail: `orga-voisin-${suffix}@e2e.pluka.test`,
  });
  neighbourEmail = neighbour.organizerEmail;
});

async function openParticipants(page: Page): Promise<void> {
  await page.goto(`/org/${organizationId}`);
  await page.getByRole('link', { name: 'Participants' }).first().click();
  await page.waitForURL(/\/participants/);
}

test('E2E-O01 — l’organisateur se connecte et parcourt Accueil, Ma course, Sources, Participants', async ({
  page,
  context,
}) => {
  await signInExisting(context, organizerEmail);

  await page.goto('/org');
  await expect(page.getByRole('heading', { name: 'Mes organisations' })).toBeVisible();
  await page.getByRole('link', { name: new RegExp(`Lacs Organisation ${suffix}`) }).click();
  await page.waitForURL(new RegExp(`/org/${organizationId}$`));
  await expect(page.getByRole('heading', { level: 1, name: EVENT })).toBeVisible();

  await page.getByRole('link', { name: 'Ma course' }).first().click();
  await page.waitForURL(/\/course\//);
  await expect(page.getByRole('heading', { level: 1, name: EVENT })).toBeVisible();

  await page.getByRole('link', { name: 'Sources', exact: true }).click();
  await page.waitForURL(/\/course\/sources/);
  await expect(page.getByRole('heading', { name: 'Vos documents' })).toBeVisible();
  await expect(page.getByText('Déposer un PDF')).toBeVisible();

  await page.getByRole('link', { name: 'Participants' }).first().click();
  await page.waitForURL(/\/participants/);
  await expect(
    page.getByText('Leur préparation reste la leur : vous n’y avez jamais accès.'),
  ).toBeVisible();
  await expect(page.getByText('0 participant · 0 sur PLUKA')).toBeVisible();
});

test('E2E-O02 — import CSV : colonnes, vérification, erreurs visibles, import, rien chez la voisine', async ({
  page,
  context,
}) => {
  await signInExisting(context, organizerEmail);
  await openParticipants(page);

  // Le fichier : deux inscrits, et une ligne à l'adresse invalide.
  const csv = [
    'Prénom;Nom;Email;Dossard',
    `Lou;Martin;${runners.lou};101`,
    `Sam;Durand;${runners.sam};102`,
    'Alex;Petit;pas-une-adresse;103',
  ].join('\n');
  await page.getByText('Fichier CSV').waitFor();
  await page.getByLabel('Fichier CSV').setInputFiles({
    name: 'inscrits.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv, 'utf8'),
  });

  // Les colonnes : PLUKA propose, l'organisateur vérifie.
  await expect(page.getByRole('heading', { name: 'Vos colonnes' })).toBeVisible();
  await expect(page.getByText('inscrits.csv : 3 lignes')).toBeVisible();
  await expect(page.locator('#column-firstName')).toHaveValue('Prénom');
  await expect(page.locator('#column-lastName')).toHaveValue('Nom');
  await expect(page.locator('#column-email')).toHaveValue('Email');
  await expect(page.locator('#column-bib')).toHaveValue('Dossard');
  await page.getByRole('button', { name: 'Vérifier les lignes' }).click();

  // La vérification : l'erreur est dite, ligne par ligne, avant l'import.
  await expect(page.getByRole('heading', { name: 'Vérification' })).toBeVisible();
  await expect(page.getByText('2 lignes prêtes, 1 à corriger.')).toBeVisible();
  await expect(page.getByText('Adresse e-mail invalide.')).toBeVisible();
  await page.getByRole('button', { name: 'Importer 2 participants' }).click();

  // Importés : deux inscrits, la ligne refusée reste signalée.
  await expect(page.getByText('2 participants · 0 sur PLUKA')).toBeVisible();
  await expect(page.getByText(/À corriger · 1 ligne non importée/)).toBeVisible();
  const list = page.getByRole('region', { name: 'Liste' });
  await expect(list.getByText('Lou Martin')).toBeVisible();
  await expect(list.getByText('Sam Durand')).toBeVisible();
  await expect(list.getByText('Alex Petit')).toHaveCount(0);

  // Aucune fuite vers une autre organisation : ni lecture, ni import.
  const { client } = await organizerClient(neighbourEmail);
  const imports = { repositories: { participantImports: participantImportRepository({ client }) } };
  const read = await listEditionParticipants(imports, { editionId }).then(
    (result) => result.participants.length,
    () => 0,
  );
  expect(read).toBe(0);
  await expect(
    createParticipantImport(imports, {
      editionId,
      fileName: 'intrus.csv',
      bytes: new Uint8Array(Buffer.from('Prénom;Nom;Email\nX;Y;x@e2e.pluka.test\n')),
    }),
  ).rejects.toThrow();
});

test('E2E-O03 — inviter : statuts, puis aucun accès au Plan après activation', async ({
  page,
  context,
  browser,
}) => {
  await signInExisting(context, organizerEmail);
  await openParticipants(page);

  await page.getByText('Inviter les participants').click();
  await page.getByRole('button', { name: 'Inviter 2 participants' }).click();
  await expect(page.getByText('2 invitations envoyées')).toBeVisible();

  // Les statuts : envoyées, puis « Invité » une fois l'email parti.
  const list = page.getByRole('region', { name: 'Liste' });
  await expect(async () => {
    await page.reload();
    await expect(list.getByText('Invité', { exact: true })).toHaveCount(2, { timeout: 2_000 });
  }).toPass({ timeout: 60_000 });

  // Lou active son espace et crée son Plan.
  const link = await invitationLink(runners.lou);
  const runner = await browser.newContext({ locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  await signInAs(runner, runners.lou);
  const runnerPage = await runner.newPage();
  await runnerPage.goto(link);
  await runnerPage.getByRole('button', { name: 'Activer mon espace' }).click();
  await expect(runnerPage.getByRole('heading', { name: 'Ton espace est activé' })).toBeVisible();
  const participantRaceId = new URL(runnerPage.url()).searchParams.get('participation') ?? '';
  expect(participantRaceId).toMatch(/^[0-9a-f-]{36}$/);
  await runnerPage.getByRole('link', { name: 'Choisir mon objectif' }).click();
  await runnerPage.getByLabel('Objectif').fill('5:30');
  await runnerPage.getByRole('button', { name: 'Créer mon plan' }).click();
  await expect(runnerPage.getByText('Changer d’objectif').first()).toBeVisible();
  await runner.close();

  // L'organisateur voit « Sur PLUKA »… et rien de la préparation.
  await page.reload();
  await expect(list.getByText('Sur PLUKA', { exact: true })).toHaveCount(1);
  await expect(page.getByText('2 participants · 1 sur PLUKA')).toBeVisible();
  expect(await page.locator('main').innerText()).not.toMatch(/5:30|objectif/i);

  const { count: plans } = await serviceClient()
    .from('race_plans')
    .select('id', { count: 'exact', head: true })
    .eq('participant_race_id', participantRaceId);
  expect(plans).toBeGreaterThan(0);
  const { client } = await organizerClient(organizerEmail);
  const { data: visible } = await client
    .from('race_plans')
    .select('id')
    .eq('participant_race_id', participantRaceId);
  expect(visible ?? []).toEqual([]);
});

test('E2E-O04 — Analyse : couverture dite, « pas assez de données », aucun faux chiffre', async ({
  page,
  context,
}) => {
  await enableRaceIntelligencePilot(organizationId);
  releaseRaceIntelligenceRequests(raceId);
  await signInExisting(context, organizerEmail);

  await page.goto(`/org/${organizationId}`);
  await page.getByRole('link', { name: 'Analyse' }).first().click();
  await page.waitForURL(/\/analyse/);
  const race = page.getByRole('region', { name: RACE });

  // Le calcul part à l'activation du pilote (créneau avancé) ; l'écran se relit jusqu'à lui.
  await expect(async () => {
    await page.reload();
    await expect(race.getByRole('region', { name: 'Peloton' })).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 90_000 });

  const peloton = race.getByRole('region', { name: 'Peloton' });
  await expect(peloton.getByText('Couverture', { exact: true })).toBeVisible();
  await expect(peloton.getByText(/^Limitée/)).toBeVisible();
  await expect(peloton.getByText('Pas encore assez de données comparables.')).toBeVisible();
  await expect(
    race.getByText('Les passages s’afficheront ici dès que l’estimation sera possible.'),
  ).toBeVisible();
  await expect(race.locator('.ri-flows')).toHaveCount(0);

  // Jamais nominative.
  const text = await page.locator('main').innerText();
  for (const name of ['Martin', 'Durand', runners.lou, runners.sam]) {
    expect(text).not.toContain(name);
  }
});
