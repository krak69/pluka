import { defineConfig } from '@playwright/test';

import { APP_PORT, APP_URL, appEnv, readStackEnv } from './e2e/support/env';

/**
 * Parcours critiques de bout en bout — ACCEPTANCE_CRITERIA §41 à §50,
 * AGENTS.md §54.
 *
 * Prérequis : `pnpm --filter @pluka/app e2e:stack up` (pile jetable, ports
 * 445xx). L'application tourne sur le port 3101 contre cette pile, avec sa
 * propre sortie Next : le serveur de dev (3001) et sa base ne sont pas
 * touchés. Le navigateur est le Chrome installé, aucun téléchargement.
 */
const stack = readStackEnv();

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  // Les parcours partagent le monde commun et une seule pile : un à la fois.
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  use: {
    baseURL: APP_URL,
    channel: 'chrome',
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'desktop', use: { viewport: { width: 1280, height: 900 } } }],
  webServer: {
    command: `pnpm exec next dev --port ${APP_PORT}`,
    url: `${APP_URL}/connexion`,
    env: appEnv(stack),
    reuseExistingServer: false,
    timeout: 240_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
