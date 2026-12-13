import type { EmailMessage, EmailProvider } from '@pluka/contracts';
import { describe, expect, it } from 'vitest';

import { handleContactMessage, isContactMessage } from '../src/jobs/contact-message-send.js';
import { PLUKA_INBOX } from '../src/inbox.js';
import type { ContactMessageClaim, QueueMessage, WorkerPorts } from '../src/ports.js';

/**
 * Job d'envoi d'un message du formulaire de pluka.run/contact — migration 0153.
 *
 * Le message part à la boîte PLUKA, réponse à l'expéditeur ; il est effacé une
 * fois parti ou abandonné ; le journal ne porte que son identifiant.
 */

const REQUEST_ID = '00000000-0000-4000-8000-000000000153';

const CLAIM: ContactMessageClaim = {
  sendable: true,
  topic: 'personal_data',
  senderName: null,
  senderEmail: 'alex@coureur.test',
  body: 'Une demande très confidentielle.',
  attempt: 1,
};

function setup(
  claim: ContactMessageClaim,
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
      return Promise.resolve({ providerMessageId: 'm', acceptedAt: '2026-12-13T08:00:00Z' });
    },
  };
  const log = (...args: unknown[]) => void logs.push(args);

  const ports = {
    email: options.noEmail === true ? null : provider,
    contactMessages: {
      claim: () => Promise.resolve(claim),
      complete: (id: string) => {
        completed.push(id);
        return Promise.resolve();
      },
      fail: (id: string, _error: string, abandon: boolean) => {
        failed.push({ id, abandon });
        return Promise.resolve(claim.attempt);
      },
    },
    logger: { info: log, warn: log, error: log },
  } as unknown as WorkerPorts;

  return { ports, sent, completed, failed, logs };
}

const message = {
  msgId: 1,
  readCount: 1,
  payload: { siteContactMessageId: REQUEST_ID },
} as QueueMessage;

describe('le message de contact du site', () => {
  it('se reconnaît parmi les messages de la file e-mail', () => {
    expect(isContactMessage(message)).toBe(true);
    expect(isContactMessage({ ...message, payload: { contactMessageId: 'x' } })).toBe(false);
  });

  it('part à la boîte PLUKA, réponse à l’expéditeur, puis il est effacé', async () => {
    const { ports, sent, completed, logs } = setup(CLAIM);

    await expect(handleContactMessage(ports, message)).resolves.toEqual({
      kind: 'sent',
      messageId: REQUEST_ID,
    });
    expect(PLUKA_INBOX).toBe('hello@pluka.run');
    expect(sent[0]?.to).toEqual([{ address: PLUKA_INBOX }]);
    expect(sent[0]?.replyTo?.address).toBe('alex@coureur.test');
    expect(completed).toEqual([REQUEST_ID]);

    // Ni le contenu, ni l'adresse au journal.
    const written = JSON.stringify(logs);
    expect(written).not.toContain('confidentielle');
    expect(written).not.toContain('alex@coureur.test');
  });

  it('déjà parti : rien ne repart', async () => {
    const { ports, sent } = setup({ ...CLAIM, sendable: false });

    await expect(handleContactMessage(ports, message)).resolves.toMatchObject({
      kind: 'already_done',
    });
    expect(sent).toEqual([]);
  });

  it('fournisseur en panne : retenté, le contenu reste le temps de la relance', async () => {
    const { ports, failed } = setup(CLAIM, { failSend: true });

    await expect(handleContactMessage(ports, message)).resolves.toMatchObject({
      kind: 'retry',
    });
    expect(failed).toEqual([{ id: REQUEST_ID, abandon: false }]);
  });

  it('au cinquième échec : abandonné, et le contenu effacé', async () => {
    const { ports, failed } = setup({ ...CLAIM, attempt: 5 }, { failSend: true });

    await expect(handleContactMessage(ports, message)).resolves.toMatchObject({
      kind: 'abandoned',
    });
    expect(failed).toEqual([{ id: REQUEST_ID, abandon: true }]);
  });

  it('pas de fournisseur configuré : retenté plus tard', async () => {
    const { ports, sent } = setup(CLAIM, { noEmail: true });

    await expect(handleContactMessage(ports, message)).resolves.toMatchObject({
      kind: 'retry',
    });
    expect(sent).toEqual([]);
  });
});
