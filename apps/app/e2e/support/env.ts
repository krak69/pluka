import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { FAKE_OPEN_METEO_URL } from './fake-open-meteo';

/**
 * L'environnement des tests de bout en bout : la pile jetable de
 * `e2e/stack.mjs`, un serveur Next sur le port 3101, un worker.
 *
 * Tout est passé explicitement, sans lire `.env.local` : les clés d'IA,
 * d'email ou de météo du développement ne servent jamais pendant un test.
 * Le paiement passe par le prestataire de test, qui ne débite rien.
 */

const here = dirname(fileURLToPath(import.meta.url));

export const E2E_DIR = join(here, '..');
export const STACK_ENV_FILE = join(E2E_DIR, '.stack', 'env.json');
export const WORLD_FILE = join(E2E_DIR, '.stack', 'world.json');
/** Les emails du worker, écrits par le fournisseur `capture` au lieu d'être envoyés. */
export const EMAIL_DIR = join(E2E_DIR, '.stack', 'emails');

export const APP_PORT = 3101;
export const APP_URL = `http://localhost:${APP_PORT}`;

/** Le secret de signature du prestataire de paiement de test. Local, sans valeur. */
const TEST_BILLING_SECRET = 'e2e-test-billing-secret';

export interface StackEnv {
  readonly apiUrl: string;
  readonly dbUrl: string;
  readonly anonKey: string;
  readonly serviceRoleKey: string;
}

export function readStackEnv(): StackEnv {
  if (!existsSync(STACK_ENV_FILE)) {
    throw new Error('Pile e2e absente : lance d’abord `pnpm --filter @pluka/app e2e:stack up`.');
  }
  return JSON.parse(readFileSync(STACK_ENV_FILE, 'utf8')) as StackEnv;
}

/**
 * Les flags tels qu'en bêta : tout ce qui existe est allumé. Race Intelligence
 * l'est aussi, et reste réservée aux organisations pilotes, que l'admin PLUKA
 * active une par une (E2E-O04).
 */
const FLAGS = {
  FLAG_REPERE_PLUKA: 'true',
  FLAG_RACE_INTELLIGENCE: 'true',
  FLAG_ADVANCED_OFFLINE: 'true',
  FLAG_PARTICIPANT_INVITATIONS: 'true',
  FLAG_WEATHER_CONDITIONS: 'true',
  FLAG_COMMUNITY: 'true',
};

/** Les fournisseurs externes sont coupés : vides, ils ne sont pas configurés. */
const NO_PROVIDERS = {
  AI_PROVIDER: '',
  AI_API_KEY: '',
  AI_MODEL: '',
  WEATHER_PROVIDER: '',
  WEATHER_API_KEY: '',
  EMAIL_PROVIDER: '',
  EMAIL_API_KEY: '',
  EMAIL_FROM: '',
  SENTRY_DSN: '',
  NEXT_PUBLIC_SENTRY_DSN: '',
};

const BILLING = {
  BILLING_PROVIDER: 'test',
  BILLING_API_KEY: '',
  BILLING_WEBHOOK_SECRET: TEST_BILLING_SECRET,
};

export function appEnv(stack: StackEnv): Record<string, string> {
  return {
    NEXT_PUBLIC_SUPABASE_URL: stack.apiUrl,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: stack.anonKey,
    SUPABASE_SERVICE_ROLE_KEY: stack.serviceRoleKey,
    DATABASE_URL: stack.dbUrl,
    NEXT_PUBLIC_SITE_URL: 'http://localhost:3100',
    NEXT_PUBLIC_APP_URL: APP_URL,
    NEXT_PUBLIC_ADMIN_URL: 'http://localhost:3102',
    ...NO_PROVIDERS,
    ...BILLING,
    ...FLAGS,
    // La sortie de ce serveur vit à part de celle du serveur de dev.
    PLUKA_NEXT_DIST_DIR: '.next-e2e',
    NEXT_TELEMETRY_DISABLED: '1',
  };
}

export function workerEnv(stack: StackEnv): Record<string, string> {
  return {
    SUPABASE_URL: stack.apiUrl,
    SUPABASE_SERVICE_ROLE_KEY: stack.serviceRoleKey,
    NEXT_PUBLIC_SUPABASE_URL: stack.apiUrl,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: stack.anonKey,
    DATABASE_URL: stack.dbUrl,
    APP_URL,
    ADMIN_URL: 'http://localhost:3102',
    SITE_URL: 'http://localhost:3100',
    ...NO_PROVIDERS,
    ...BILLING,
    ...FLAGS,
    // La météo vient du faux Open-Meteo de `fake-open-meteo.ts`, jamais du réseau.
    OPEN_METEO_BASE_URL: FAKE_OPEN_METEO_URL,
    // Les emails sont écrits dans `.stack/emails`, jamais envoyés.
    EMAIL_PROVIDER: 'capture',
    EMAIL_API_KEY: 'capture',
    EMAIL_FROM: 'PLUKA <e2e@pluka.test>',
    EMAIL_CAPTURE_DIR: EMAIL_DIR,
  };
}
