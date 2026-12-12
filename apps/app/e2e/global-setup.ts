import { spawn } from 'node:child_process';
import { createWriteStream, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { E2E_DIR, WORLD_FILE, readStackEnv, workerEnv } from './support/env';
import { createServiceRoleClient } from '@pluka/db/server';

import { startFakeOpenMeteo } from './support/fake-open-meteo';
import { buildWorld, ensureCatalogue, type World } from './support/world';

/**
 * Avant les parcours : le worker démarre sur la pile e2e (il traite la trace,
 * les sections, les webhooks de paiement, la météo servie par le faux
 * Open-Meteo), puis le monde commun est construit.
 * Le worker reste allumé pendant tous les tests ; `global-teardown` l'arrête.
 */
export default async function globalSetup(): Promise<void> {
  const stack = readStackEnv();
  await startFakeOpenMeteo();
  const workerDir = resolve(E2E_DIR, '../../worker');
  const log = createWriteStream(join(E2E_DIR, '.stack', 'worker.log'));

  const worker = spawn(
    process.execPath,
    [join(workerDir, 'node_modules', 'tsx', 'dist', 'cli.mjs'), 'src/main.ts'],
    {
      cwd: workerDir,
      env: {
        NODE_ENV: 'development',
        PATH: process.env.PATH ?? '',
        SystemRoot: process.env.SystemRoot ?? '',
        ...workerEnv(stack),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  worker.stdout.pipe(log);
  worker.stderr.pipe(log);
  writeFileSync(join(E2E_DIR, '.stack', 'worker.pid'), String(worker.pid));

  await ensureCatalogue(stack);

  // Le monde survit d'un passage à l'autre tant que la pile n'est pas
  // remontée : on le reprend plutôt que de le reconstruire (slugs uniques).
  if (existsSync(WORLD_FILE)) {
    const world = JSON.parse(readFileSync(WORLD_FILE, 'utf8')) as World;
    const service = createServiceRoleClient({ url: stack.apiUrl, secretKey: stack.serviceRoleKey });
    const { data } = await service.from('races').select('id').eq('id', world.raceId).maybeSingle();
    if (data !== null) return;
  }

  const world = await buildWorld(stack);
  writeFileSync(WORLD_FILE, JSON.stringify(world, null, 2));
}
