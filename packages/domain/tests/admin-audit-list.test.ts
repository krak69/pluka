import type { AdminConsoleRepository } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import { DomainError, listAdminAudit, type AdminConsoleContext } from '../src/index.js';

/**
 * Journal de l'admin — pagination et filtre par famille (0160). La garde et
 * le tri sont prouvés en base (pgTAP 128) ; ici, ce que le use case transmet.
 */

function contextWith() {
  const calls: unknown[][] = [];
  const adminConsole = {
    listAudit: (...args: unknown[]) => {
      calls.push(args);
      return Promise.resolve([]);
    },
  } as unknown as AdminConsoleRepository;
  const context = {
    repositories: { adminConsole },
    actor: { userId: 'u-1' },
  } as unknown as AdminConsoleContext;
  return { context, calls };
}

describe('journal de l’admin', () => {
  it('sans paramètre : la première page, toutes familles', async () => {
    const { context, calls } = contextWith();

    await listAdminAudit(context, {});

    expect(calls[0]).toEqual([200, 0, null]);
  });

  it('transmet le décalage et les familles demandées', async () => {
    const { context, calls } = contextWith();

    await listAdminAudit(context, { limit: 101, offset: 100, families: ['fact', 'event_site'] });

    expect(calls[0]).toEqual([101, 100, ['fact', 'event_site']]);
  });

  it('refuse une famille qui n’a pas la forme d’un préfixe de code', async () => {
    const { context } = contextWith();

    await expect(listAdminAudit(context, { families: ["fact' or 1=1"] })).rejects.toBeInstanceOf(
      DomainError,
    );
  });
});
