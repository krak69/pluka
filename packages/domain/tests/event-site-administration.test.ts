import { describe, expect, it } from 'vitest';

import {
  DomainError,
  getEventSiteAdministration,
  liftEventSiteSuspension,
  suspendEventSite,
  type EventSiteAdministrationContext,
} from '../src/index.js';

/**
 * Le site de l'événement vu par PLUKA (0049). La base refuse la suspension à
 * tout autre qu'un admin PLUKA (pgTAP 34) ; ici, la garde du use case et la
 * décision du 2026-12-16 : lever la suspension ramène en brouillon.
 */

const EVENT = '83d04db4-76f3-4d5d-ab38-5fe59e77cbc2';

function contextWith(
  status: 'draft' | 'published' | 'suspended' | null,
  staffRole: 'super_admin' | 'admin' | 'support' = 'admin',
) {
  const writes: string[] = [];
  const context = {
    repositories: {
      eventSiteEditing: {
        findSite: () =>
          Promise.resolve(status === null ? null : { status, publishedAt: '2026-12-01T10:00:00Z' }),
        setStatus: (_eventId: string, next: string) => {
          writes.push(next);
          return Promise.resolve();
        },
      },
      identity: {
        findPlatformIdentity: () => Promise.resolve({ platformRole: 'pluka_admin', staffRole }),
      },
    },
    actor: { userId: 'u-1' },
  } as unknown as EventSiteAdministrationContext;
  return { context, writes };
}

describe('site de l’événement dans l’admin', () => {
  it('lit « pas encore créé » quand l’organisation n’a rien enregistré', async () => {
    const { context } = contextWith(null);

    expect(await getEventSiteAdministration(context, { eventId: EVENT })).toEqual({
      status: 'none',
      publishedAt: null,
    });
  });

  it('suspend un site en ligne', async () => {
    const { context, writes } = contextWith('published');

    await suspendEventSite(context, { eventId: EVENT });

    expect(writes).toEqual(['suspended']);
  });

  it('lever la suspension ramène le site en brouillon, jamais en ligne', async () => {
    const { context, writes } = contextWith('suspended');

    await liftEventSiteSuspension(context, { eventId: EVENT });

    expect(writes).toEqual(['draft']);
  });

  it('Support ne lit pas le site — la base ne le lui ouvre pas — et ne le suspend pas', async () => {
    const { context, writes } = contextWith('published', 'support');

    await expect(getEventSiteAdministration(context, { eventId: EVENT })).rejects.toMatchObject({
      code: 'forbidden',
    });

    await expect(suspendEventSite(context, { eventId: EVENT })).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(writes).toEqual([]);
  });

  it('refuse de lever une suspension qui n’existe pas, et de suspendre deux fois', async () => {
    await expect(
      liftEventSiteSuspension(contextWith('draft').context, { eventId: EVENT }),
    ).rejects.toBeInstanceOf(DomainError);
    await expect(
      suspendEventSite(contextWith('suspended').context, { eventId: EVENT }),
    ).rejects.toBeInstanceOf(DomainError);
  });
});
