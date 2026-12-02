import type { EmailMessage, EmailProvider } from '@pluka/contracts';
import { describe, expect, it } from 'vitest';

import {
  handleCommunityNoticeMessage,
  isCommunityNoticeMessage,
} from '../src/jobs/community-notice-send.js';
import type { CommunityNoticeClaim, QueueMessage, WorkerPorts } from '../src/ports.js';

/**
 * L'e-mail à l'auteur d'un contenu masqué — migration 0119 ; DSA art. 17.
 *
 * Il part à l'auteur avec le motif, la précision, le lien vers sa discussion
 * et la voie de recours ; un avis sans objet ne part pas ; une panne se
 * retente, une adresse inexploitable s'abandonne. Le journal ne porte ni
 * adresse ni contenu.
 */

const NOTICE_ID = '00000000-0000-4000-8000-000000000119';

const CLAIM: CommunityNoticeClaim = {
  sendable: true,
  recipientEmail: 'bruno@test.pluka',
  firstName: 'Bruno',
  kind: 'post',
  threadId: 't-1',
  postId: 'p-1',
  threadTitle: 'Descente du col',
  excerpt: 'Achetez mes **bâtons** sur ma boutique.',
  reason: 'spam',
  note: 'Publicité pour une boutique.',
  attempt: 1,
};

function setup(
  claim: CommunityNoticeClaim,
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
      return Promise.resolve({ providerMessageId: 'm', acceptedAt: '2026-12-02T10:00:00Z' });
    },
  };
  const log = (...args: unknown[]) => void logs.push(args);

  const ports = {
    email: options.noEmail === true ? null : provider,
    appUrl: 'https://app.pluka.test',
    siteUrl: 'https://pluka.test',
    communityNotices: {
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
  payload: { communityNoticeId: NOTICE_ID },
} as QueueMessage;

describe('l’avis de contenu masqué', () => {
  it('se reconnaît parmi les messages de la file e-mail', () => {
    expect(isCommunityNoticeMessage(message)).toBe(true);
    expect(isCommunityNoticeMessage({ ...message, payload: { accountNoticeUserId: 'x' } })).toBe(
      false,
    );
  });

  it('part à l’auteur avec le motif, le lien vers sa réponse et le recours', async () => {
    const { ports, sent, completed, logs } = setup(CLAIM);

    await expect(handleCommunityNoticeMessage(ports, message)).resolves.toEqual({
      kind: 'sent',
      noticeId: NOTICE_ID,
    });

    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toEqual([{ address: 'bruno@test.pluka', name: 'Bruno' }]);
    expect(sent[0]?.idempotencyKey).toBe(`community-hidden:${NOTICE_ID}`);
    expect(sent[0]?.textBody).toContain('Motif : Publicité ou spam.');
    expect(sent[0]?.textBody).toContain('https://app.pluka.test/communaute/sujets/t-1#reponse-p-1');
    expect(sent[0]?.textBody).toContain('hello@pluka.run');
    expect(sent[0]?.textBody).toContain('https://pluka.test/cgu#communaute');
    expect(completed).toEqual([NOTICE_ID]);
    // Ni adresse, ni contenu dans le journal.
    expect(JSON.stringify(logs)).not.toMatch(/bruno@test\.pluka|bâtons|boutique/u);
  });

  it('un sujet mène à sa discussion ; un motif inconnu se dit « non précisé »', async () => {
    const { ports, sent } = setup({ ...CLAIM, kind: 'thread', postId: null, reason: 'bizarre' });

    await handleCommunityNoticeMessage(ports, message);

    expect(sent[0]?.textBody).toContain('https://app.pluka.test/communaute/sujets/t-1\n');
    expect(sent[0]?.textBody).toContain('Motif : non précisé.');
  });

  it('un avis sans objet (rétabli, déjà parti) : rien n’est envoyé', async () => {
    const { ports, sent, completed } = setup({ ...CLAIM, sendable: false });

    await expect(handleCommunityNoticeMessage(ports, message)).resolves.toEqual({
      kind: 'already_done',
      noticeId: NOTICE_ID,
    });
    expect(sent).toEqual([]);
    expect(completed).toEqual([]);
  });

  it('une panne du fournisseur se retente ; sans fournisseur aussi', async () => {
    const down = setup(CLAIM, { failSend: true });
    await expect(handleCommunityNoticeMessage(down.ports, message)).resolves.toMatchObject({
      kind: 'retry',
    });
    expect(down.failed).toEqual([{ id: NOTICE_ID, abandon: false }]);

    const none = setup(CLAIM, { noEmail: true });
    await expect(handleCommunityNoticeMessage(none.ports, message)).resolves.toMatchObject({
      kind: 'retry',
      code: 'EMAIL_NOT_CONFIGURED',
    });
  });

  it('une adresse inexploitable s’abandonne ; la cinquième tentative aussi', async () => {
    const invalid = setup({ ...CLAIM, recipientEmail: 'pas-une-adresse' });
    await expect(handleCommunityNoticeMessage(invalid.ports, message)).resolves.toMatchObject({
      kind: 'abandoned',
    });
    expect(invalid.failed).toEqual([{ id: NOTICE_ID, abandon: true }]);

    const last = setup({ ...CLAIM, attempt: 5 }, { failSend: true });
    await expect(handleCommunityNoticeMessage(last.ports, message)).resolves.toMatchObject({
      kind: 'abandoned',
    });
  });

  it('une charge utile illisible s’abandonne sans rien réclamer', async () => {
    const { ports, sent } = setup(CLAIM);

    await expect(
      handleCommunityNoticeMessage(ports, { ...message, payload: { communityNoticeId: 42 } }),
    ).resolves.toEqual({ kind: 'abandoned', code: 'PAYLOAD_INVALID' });
    expect(sent).toEqual([]);
  });
});
