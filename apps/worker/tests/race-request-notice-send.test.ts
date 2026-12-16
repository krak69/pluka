import type { EmailMessage, EmailProvider } from '@pluka/contracts';
import { describe, expect, it } from 'vitest';

import {
  handleRaceRequestNoticeMessage,
  isRaceRequestNoticeMessage,
} from '../src/jobs/race-request-notice-send.js';
import type { QueueMessage, RaceRequestNoticeClaim, WorkerPorts } from '../src/ports.js';

/**
 * L'e-mail « ta course est sur PLUKA » — migration 0167.
 *
 * Il part au coureur avec un lien vers la recherche préremplie ; un avis sans
 * objet ne part pas ; une panne se retente, une adresse inexploitable
 * s'abandonne. Le journal ne porte ni adresse ni nom de course.
 */

const NOTICE_ID = '00000000-0000-4000-8000-000000000167';

const CLAIM: RaceRequestNoticeClaim = {
  sendable: true,
  recipientEmail: 'camille@test.pluka',
  firstName: 'Camille',
  raceName: 'SaintéLyon',
  eventName: 'SaintéLyon',
  attempt: 1,
};

function setup(
  claim: RaceRequestNoticeClaim,
  options: { failSend?: boolean; noEmail?: boolean } = {},
) {
  const sent: EmailMessage[] = [];
  const completed: string[] = [];
  const failed: { id: string; abandon: boolean }[] = [];
  const logs: unknown[] = [];
  const provider: EmailProvider = {
    name: 'test',
    send: (message) => {
      if (options.failSend === true) return Promise.reject(new Error('panne'));
      sent.push(message);
      return Promise.resolve({ providerMessageId: 'm', acceptedAt: '2026-12-16T10:00:00Z' });
    },
  };
  const log = (...args: unknown[]) => void logs.push(args);

  const ports = {
    email: options.noEmail === true ? null : provider,
    appUrl: 'https://app.pluka.test',
    siteUrl: 'https://pluka.test',
    raceRequestNotices: {
      claim: () => Promise.resolve(claim),
      complete: (id: string) => {
        completed.push(id);
        return Promise.resolve();
      },
      fail: (id: string, _error: string, abandon: boolean) => {
        failed.push({ id, abandon });
        return Promise.resolve();
      },
    },
    logger: { info: log, warn: log, error: log },
  } as unknown as WorkerPorts;

  return { ports, sent, completed, failed, logs };
}

const message = {
  msgId: 1,
  readCount: 1,
  payload: { raceRequestNoticeId: NOTICE_ID },
} as QueueMessage;

describe('l’avis « ta course est sur PLUKA »', () => {
  it('se reconnaît parmi les messages de la file e-mail', () => {
    expect(isRaceRequestNoticeMessage(message)).toBe(true);
    expect(isRaceRequestNoticeMessage({ ...message, payload: { communityNoticeId: 'x' } })).toBe(
      false,
    );
  });

  it('part au coureur avec la recherche préremplie sur la fiche', async () => {
    const { ports, sent, completed, logs } = setup(CLAIM);

    await expect(handleRaceRequestNoticeMessage(ports, message)).resolves.toEqual({
      kind: 'sent',
      noticeId: NOTICE_ID,
    });

    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toEqual([{ address: 'camille@test.pluka', name: 'Camille' }]);
    expect(sent[0]?.idempotencyKey).toBe(`race-request-ready:${NOTICE_ID}`);
    expect(sent[0]?.textBody).toContain('https://app.pluka.test/recherche?q=Saint%C3%A9Lyon');
    expect(completed).toEqual([NOTICE_ID]);
    expect(JSON.stringify(logs)).not.toMatch(/camille@test\.pluka|SaintéLyon/u);
  });

  it('un avis sans objet : rien n’est envoyé', async () => {
    const { ports, sent, completed } = setup({ ...CLAIM, sendable: false });

    await expect(handleRaceRequestNoticeMessage(ports, message)).resolves.toEqual({
      kind: 'already_done',
      noticeId: NOTICE_ID,
    });
    expect(sent).toEqual([]);
    expect(completed).toEqual([]);
  });

  it('une panne du fournisseur se retente ; sans fournisseur aussi', async () => {
    const down = setup(CLAIM, { failSend: true });
    await expect(handleRaceRequestNoticeMessage(down.ports, message)).resolves.toMatchObject({
      kind: 'retry',
    });
    expect(down.failed).toEqual([{ id: NOTICE_ID, abandon: false }]);

    const none = setup(CLAIM, { noEmail: true });
    await expect(handleRaceRequestNoticeMessage(none.ports, message)).resolves.toMatchObject({
      kind: 'retry',
      code: 'EMAIL_NOT_CONFIGURED',
    });
  });

  it('une adresse inexploitable s’abandonne ; la cinquième tentative aussi', async () => {
    const invalid = setup({ ...CLAIM, recipientEmail: 'pas-une-adresse' });
    await expect(handleRaceRequestNoticeMessage(invalid.ports, message)).resolves.toMatchObject({
      kind: 'abandoned',
    });
    expect(invalid.failed).toEqual([{ id: NOTICE_ID, abandon: true }]);

    const last = setup({ ...CLAIM, attempt: 5 }, { failSend: true });
    await expect(handleRaceRequestNoticeMessage(last.ports, message)).resolves.toMatchObject({
      kind: 'abandoned',
    });
  });

  it('une charge utile illisible s’abandonne sans rien réclamer', async () => {
    const { ports, sent } = setup(CLAIM);

    await expect(
      handleRaceRequestNoticeMessage(ports, { ...message, payload: { raceRequestNoticeId: 7 } }),
    ).resolves.toEqual({ kind: 'abandoned', code: 'PAYLOAD_INVALID' });
    expect(sent).toEqual([]);
  });
});
