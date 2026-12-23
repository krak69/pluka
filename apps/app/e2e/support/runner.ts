import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { createServerClient, createServiceRoleClient } from '@pluka/db/server';
import { expect, type BrowserContext, type Page } from '@playwright/test';

import { readStackEnv, WORLD_FILE } from './env';
import { buildRace, createUser, PASSWORD, syntheticGpx, type World } from './world';

export function readWorld(): World {
  return JSON.parse(readFileSync(WORLD_FILE, 'utf8')) as World;
}

export function serviceClient() {
  const stack = readStackEnv();
  return createServiceRoleClient({ url: stack.apiUrl, secretKey: stack.serviceRoleKey });
}

/** La taille d'un morceau de cookie de session, celle de `@supabase/ssr`. */
const CHUNK = 3180;

/**
 * Un coureur neuf, connecté dans ce contexte de navigateur.
 *
 * L'application se connecte par lien email ; un test n'a pas de boîte mail.
 * Le compte a donc un mot de passe, la session est ouverte auprès de l'Auth
 * de la pile, et elle est posée dans le cookie que lit l'application, au
 * format de `@supabase/ssr`. La session est réelle : le serveur la vérifie
 * comme n'importe quelle autre.
 */
export async function signInNewRunner(
  context: BrowserContext,
  label: string,
): Promise<{ userId: string; email: string }> {
  return signInAs(context, `${label}-${randomUUID().slice(0, 8)}@e2e.pluka.test`);
}

/** Comme `signInNewRunner`, à une adresse donnée : celle qui a reçu une invitation. */
export async function signInAs(
  context: BrowserContext,
  email: string,
): Promise<{ userId: string; email: string }> {
  await createUser(serviceClient(), email);
  return signInExisting(context, email);
}

/** Ouvre la session d'un compte qui existe déjà : un organisateur, par exemple. */
export async function signInExisting(
  context: BrowserContext,
  email: string,
): Promise<{ userId: string; email: string }> {
  const stack = readStackEnv();

  const anonymous = createServerClient({ url: stack.apiUrl, publishableKey: stack.anonKey });
  const { data, error } = await anonymous.auth.signInWithPassword({ email, password: PASSWORD });
  if (error !== null || data.session === null) {
    throw new Error(`connexion de ${email} impossible : ${error?.message ?? 'inconnu'}`);
  }

  const value = `base64-${Buffer.from(JSON.stringify(data.session)).toString('base64url')}`;
  const name = `sb-${new URL(stack.apiUrl).hostname.split('.')[0]}-auth-token`;
  const chunks =
    value.length <= CHUNK
      ? [{ name, value }]
      : Array.from({ length: Math.ceil(value.length / CHUNK) }, (_, index) => ({
          name: `${name}.${index}`,
          value: value.slice(index * CHUNK, (index + 1) * CHUNK),
        }));
  await context.addCookies(
    chunks.map((chunk) => ({ ...chunk, domain: 'localhost', path: '/', sameSite: 'Lax' as const })),
  );

  return { userId: data.session.user.id, email };
}

/**
 * Le chemin commun : fiche épreuve → « Je prépare cette course » → premier
 * objectif, sur l'épreuve du monde ou une autre. Rend l'identifiant de la
 * participation, Plan créé.
 */
export async function prepareRace(
  page: Page,
  target: string,
  racePath: string = readWorld().racePath,
): Promise<string> {
  await page.goto(racePath);
  await page.getByRole('button', { name: 'Je prépare cette course' }).click();
  await page.waitForURL(/\/courses\/[0-9a-f-]+\/objectif/);
  const participantRaceId = /\/courses\/([0-9a-f-]+)\//.exec(page.url())?.[1] ?? '';

  await page.getByLabel('Objectif').fill(target);
  await page.getByRole('button', { name: 'Créer mon plan' }).click();
  await expect(page.getByText('Changer d’objectif').first()).toBeVisible();

  return participantRaceId;
}

/**
 * Achète le Race Pass de cette course par le prestataire de test, et attend
 * que le webhook ait donné le droit. E2E-C03 vérifie ce chemin en détail ; ici
 * il n'est qu'un préalable.
 */
export async function buyRacePass(page: Page, participantRaceId: string): Promise<void> {
  await page.goto(`/offre?course=${participantRaceId}`);
  await page.getByRole('button', { name: 'Choisir Race Pass' }).click();
  await page.waitForURL(/\/paiement-test\//);
  await page.getByRole('button', { name: 'Débloquer ma préparation' }).click();
  await page.waitForURL(/\/offre\/merci/);
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Ton Race Pass est actif.' })).toBeVisible({
      timeout: 2_000,
    });
  }).toPass({ timeout: 60_000 });
}

/**
 * Une stratégie Nutrition générée sur la course : cibles du coureur et les
 * deux fiches « E2E » du catalogue. E2E-C04 vérifie ce chemin en détail.
 */
export async function activateRaceNutrition(
  page: Page,
  participantRaceId: string,
  carbsGPerHour: number,
): Promise<void> {
  await page.goto(`/courses/${participantRaceId}/plan`);
  await page.getByRole('button', { name: 'Activer la nutrition' }).click();
  const dialog = page.locator('dialog[open]');
  await dialog.locator('input[name="carbsGPerHour"]').fill(String(carbsGPerHour));
  await dialog.locator('input[name="hydrationMlPerHour"]').fill('500');
  await dialog.locator('input[name="sodiumMgPerHour"]').fill('400');
  await dialog.locator('input[name="caffeineTotalMg"]').fill('0');
  await dialog.getByRole('button', { name: 'Choisir mes produits' }).click();
  await dialog.getByRole('button', { name: 'Ajouter un produit' }).click();
  await dialog.getByPlaceholder('Marque, produit ou saveur').fill('e2e');
  await dialog.getByRole('button', { name: /Ajouter .*Gel Endurance.* à mes produits/ }).click();
  await dialog.getByRole('button', { name: /Ajouter .*Boisson Effort.* à mes produits/ }).click();
  await dialog.getByRole('button', { name: 'Générer ma stratégie' }).click();
  await expect(page.locator('dialog[open]')).toHaveCount(0);
}

/** La cible de glucides de la stratégie de course, relue dans « Mes paramètres ». */
export async function raceCarbsTarget(page: Page, participantRaceId: string): Promise<string> {
  await page.goto(`/courses/${participantRaceId}/plan`);
  await page.getByRole('button', { name: 'Mes paramètres' }).click();
  const dialog = page.locator('dialog[open]');
  const value = await dialog.locator('input[name="carbsGPerHour"]').inputValue();
  await dialog.getByRole('button', { name: 'Fermer sans enregistrer' }).click();
  return value;
}

/** Aujourd'hui, à Paris : « 2026-12-12 ». */
export function parisToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

/** Le jour calendaire, à Paris, dans `days` jours. */
export function parisDatePlus(days: number): string {
  return new Date(Date.parse(`${parisToday()}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

/**
 * Une épreuve de l'organisation du monde qui part dans `days` jours, dans le
 * fuseau de la course : de quoi tester la fenêtre J-14 des Conditions.
 */
export async function datedRace(days: number) {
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

/**
 * Camille, assistante au Col des Fées, et son lien privé. E2E-C05 vérifie ce
 * chemin en détail. Rend l'adresse du lien.
 */
export async function shareAssistantLink(page: Page, participantRaceId: string): Promise<string> {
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
  await page.getByRole('button', { name: 'Créer son lien' }).click();
  return page.getByLabel('Lien privé de Camille').inputValue();
}

/**
 * Remplit et envoie le formulaire de sortie déjà ouvert : la trace de 30 km,
 * un nom, le jour (et l'heure de départ si donnée), 5 h visées. Rend l'identifiant de la sortie créée.
 */
export async function submitOutingForm(
  page: Page,
  outing: { readonly name: string; readonly day: string; readonly start?: string },
): Promise<string> {
  await page.locator('#so-gpx').setInputFiles({
    name: 'sortie-e2e.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(syntheticGpx()),
  });
  await expect(page.getByText('Distance').first()).toBeVisible();
  await page.locator('#so-name').fill(outing.name);
  await page.locator('#so-new-date').fill(outing.day);
  if (outing.start !== undefined) await page.locator('#so-new-start').fill(outing.start);
  await page.getByLabel('Heures').fill('5');
  await page.getByRole('button', { name: 'Préparer cette sortie' }).click();
  await page.waitForURL(/\/sorties\/[0-9a-f-]{36}(?:[/?#]|$)/);
  return /\/sorties\/([0-9a-f-]{36})/.exec(page.url())?.[1] ?? '';
}

/**
 * Pass Saison pour ce compte. L'abonnement n'est pas encore en vente (« Bientôt
 * disponible ») et l'admin ne sait pas l'octroyer : le droit est posé tel
 * qu'un octroi le poserait. Tout le reste — résolution des droits, écrans —
 * est celui de l'application.
 */
export async function grantPlus(userId: string): Promise<void> {
  const { error } = await serviceClient().from('entitlements').insert({
    kind: 'plus',
    scope_type: 'global',
    source: 'admin',
    status: 'active',
    user_id: userId,
  });
  if (error !== null) throw new Error(`Pass Saison : ${error.message}`);
}
