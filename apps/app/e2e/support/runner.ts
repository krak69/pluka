import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { createServerClient, createServiceRoleClient } from '@pluka/db/server';
import { expect, type BrowserContext, type Page } from '@playwright/test';

import { readStackEnv, WORLD_FILE } from './env';
import { createUser, PASSWORD, type World } from './world';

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
  const stack = readStackEnv();
  const email = `${label}-${randomUUID().slice(0, 8)}@e2e.pluka.test`;
  const userId = await createUser(serviceClient(), email);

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

  return { userId, email };
}

/**
 * Le chemin commun : fiche épreuve → « Je prépare cette course » → premier
 * objectif. Rend l'identifiant de la participation, Plan créé.
 */
export async function prepareRace(page: Page, target: string): Promise<string> {
  const world = readWorld();
  await page.goto(world.racePath);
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
