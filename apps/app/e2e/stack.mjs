// La base des tests de bout en bout — une pile Supabase à part, jetable.
//
//   node e2e/stack.mjs up     monte la pile, rejoue toutes les migrations, écrit e2e/.stack/env.json
//   node e2e/stack.mjs down   l'arrête et efface ses volumes
//
// Pourquoi une pile à part : les parcours créent des comptes, des Plans, des
// achats. Les jouer sur la base de développement la salirait, et ce qu'elle
// contient déjà fausserait les tests. Cette pile n'a que les migrations et le
// seed : chaque `up` repart de zéro.
//
// Ports 445xx, projet `pluka-e2e` : elle tourne à côté de la pile de
// développement (543xx) sans la toucher. L'envoi d'emails y est coupé.
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, '../../..');
const workdir = join(here, '.stack');
const envFile = join(workdir, 'env.json');

const PORTS = {
  api: 44521,
  db: 44522,
  shadow: 44520,
  pooler: 44529,
  studio: 44523,
  inbucket: 44524,
  analytics: 44527,
};

const EXCLUDED = [
  'studio',
  'imgproxy',
  'edge-runtime',
  'logflare',
  'vector',
  'supavisor',
  'mailpit',
  'postgres-meta',
  'realtime',
].join(',');

function supabase(args, options = {}) {
  // Lancé depuis le dépôt : pnpm y trouve la bonne version et le CLI local.
  return execFileSync('pnpm', ['exec', 'supabase', ...args, '--workdir', workdir], {
    cwd: repo,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    stdio: options.quiet ? ['ignore', 'pipe', 'pipe'] : ['ignore', 'pipe', 'inherit'],
  });
}

function prepareWorkdir() {
  rmSync(join(workdir, 'supabase'), { recursive: true, force: true });
  mkdirSync(join(workdir, 'supabase'), { recursive: true });
  for (const entry of ['config.toml', 'migrations', 'seed.sql']) {
    cpSync(join(repo, 'supabase', entry), join(workdir, 'supabase', entry), { recursive: true });
  }

  const configPath = join(workdir, 'supabase', 'config.toml');
  let config = readFileSync(configPath, 'utf8').replace(
    /^project_id = .*$/m,
    'project_id = "pluka-e2e"',
  );
  const replacements = [
    ['54321', PORTS.api],
    ['54322', PORTS.db],
    ['54320', PORTS.shadow],
    ['54329', PORTS.pooler],
    ['54323', PORTS.studio],
    ['54324', PORTS.inbucket],
    ['54327', PORTS.analytics],
  ];
  for (const [from, to] of replacements) {
    config = config.replaceAll(`port = ${from}`, `port = ${to}`);
  }
  // Aucun email réel ne part d'un test : le SMTP de la pile est coupé.
  config = config.replace(/(\[auth\.email\.smtp\][^[]*?)enabled\s*=\s*true/, '$1enabled = false');
  writeFileSync(configPath, config);
}

function up() {
  prepareWorkdir();
  // Une pile restée d'un passage précédent est arrêtée d'abord : `up` repart
  // toujours d'une base vide.
  try {
    supabase(['stop', '--no-backup'], { quiet: true });
  } catch {
    // Rien ne tournait.
  }
  const output = supabase(['start', '-x', EXCLUDED]);
  const status = JSON.parse(output.slice(output.indexOf('{"')));

  writeFileSync(
    envFile,
    JSON.stringify(
      {
        apiUrl: status.API_URL,
        dbUrl: status.DB_URL,
        anonKey: status.ANON_KEY,
        serviceRoleKey: status.SERVICE_ROLE_KEY,
        jwtSecret: status.JWT_SECRET,
      },
      null,
      2,
    ),
  );
  console.log(`Pile e2e prête : ${status.API_URL} — ${envFile}`);
}

function down() {
  if (!existsSync(join(workdir, 'supabase'))) {
    console.log('Aucune pile e2e à arrêter.');
    return;
  }
  supabase(['stop', '--no-backup']);
  rmSync(workdir, { recursive: true, force: true });
  console.log('Pile e2e arrêtée et effacée.');
}

const command = process.argv[2];
if (command === 'up') up();
else if (command === 'down') down();
else {
  console.error('usage : node e2e/stack.mjs up|down');
  process.exit(2);
}
