import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { E2E_DIR } from './support/env';

/** Arrête le worker lancé par `global-setup`, et lui seul. */
export default function globalTeardown(): void {
  const pidFile = join(E2E_DIR, '.stack', 'worker.pid');
  if (!existsSync(pidFile)) return;
  const pid = Number(readFileSync(pidFile, 'utf8'));
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/pid', String(pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      process.kill(pid, 'SIGTERM');
    }
  } catch {
    // Déjà arrêté.
  }
  rmSync(pidFile, { force: true });
}
