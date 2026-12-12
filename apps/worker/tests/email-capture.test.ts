import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { createEmail } from '../src/email/index.js';

/**
 * Le fournisseur `capture` des tests de bout en bout : il écrit les emails
 * dans un dossier au lieu de les envoyer, et n'existe jamais en production.
 */

const BASE = { EMAIL_PROVIDER: 'capture', EMAIL_API_KEY: 'capture', EMAIL_FROM: 'e2e@pluka.test' };
const dirs: string[] = [];

function directory(): string {
  const dir = mkdtempSync(join(tmpdir(), 'pluka-capture-'));
  dirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('fournisseur email capture', () => {
  it('n’existe pas en production', () => {
    expect(
      createEmail({ ...BASE, EMAIL_CAPTURE_DIR: directory(), NODE_ENV: 'production' }),
    ).toBeNull();
  });

  it('n’existe pas sans dossier', () => {
    expect(createEmail({ ...BASE, NODE_ENV: 'development' })).toBeNull();
  });

  it('écrit chaque email dans le dossier, sans rien envoyer', async () => {
    const dir = directory();
    const provider = createEmail({ ...BASE, EMAIL_CAPTURE_DIR: dir, NODE_ENV: 'development' });
    expect(provider?.name).toBe('capture');

    const result = await provider?.send({
      to: [{ address: 'coureur@e2e.pluka.test' }],
      subject: 'Invitation',
      textBody: 'Ton lien : http://localhost:3101/invitation/abc',
      idempotencyKey: 'participant-invitation:1:1',
    });

    expect(result?.providerMessageId).toEqual(expect.any(String));
    const files = readdirSync(dir);
    expect(files).toHaveLength(1);
    expect(JSON.parse(readFileSync(join(dir, files[0] ?? ''), 'utf8'))).toMatchObject({
      to: ['coureur@e2e.pluka.test'],
      subject: 'Invitation',
      textBody: 'Ton lien : http://localhost:3101/invitation/abc',
    });
  });
});
