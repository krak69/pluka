import type { EmailMessage, EmailProvider } from '@pluka/contracts';
import { describe, expect, it } from 'vitest';

import {
  PRESENTATION_INBOX,
  handlePresentationRequestMessage,
  isPresentationRequestMessage,
} from '../src/jobs/presentation-request-send.js';
import type { PresentationRequestClaim, QueueMessage, WorkerPorts } from '../src/ports.js';

/**
 * Job d'envoi d'une demande de présentation organisateur — migration 0152.
 *
 * La demande part à la boîte PLUKA, réponse à l'organisateur ; elle est
 * effacée une fois partie ou abandonnée ; le journal ne porte que son
 * identifiant.
 */

const REQUEST_ID = '00000000-0000-4000-8000-000000000152';

const CLAIM: PresentationRequestClaim = {
  sendable: true,
  eventName: 'Trail des Essais',
  contactName: 'Alex',
  contactEmail: 'alex@orga.test',
  eventDate: null,
  expectedParticipants: null,
  body: 'Une présentation très confidentielle.',
  attempt: 1,
};

function setup(
  claim: PresentationRequestClaim,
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
    presentationRequests: {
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
  payload: { presentationRequestId: REQUEST_ID },
} as QueueMessage;

describe('la demande de présentation', () => {
  it('se reconnaît parmi les messages de la file e-mail', () => {
    expect(isPresentationRequestMessage(message)).toBe(true);
    expect(isPresentationRequestMessage({ ...message, payload: { contactMessageId: 'x' } })).toBe(
      false,
    );
  });

  it('part à la boîte PLUKA, réponse à l’organisateur, puis elle est effacée', async () => {
    const { ports, sent, completed, logs } = setup(CLAIM);

    await expect(handlePresentationRequestMessage(ports, message)).resolves.toEqual({
      kind: 'sent',
      requestId: REQUEST_ID,
    });
    expect(PRESENTATION_INBOX).toBe('hello@pluka.run');
    expect(sent[0]?.to).toEqual([{ address: PRESENTATION_INBOX }]);
    expect(sent[0]?.replyTo?.address).toBe('alex@orga.test');
    expect(completed).toEqual([REQUEST_ID]);

    // Ni le contenu, ni l'adresse au journal.
    const written = JSON.stringify(logs);
    expect(written).not.toContain('confidentielle');
    expect(written).not.toContain('alex@orga.test');
  });

  it('déjà partie : rien ne repart', async () => {
    const { ports, sent } = setup({ ...CLAIM, sendable: false });

    await expect(handlePresentationRequestMessage(ports, message)).resolves.toMatchObject({
      kind: 'already_done',
    });
    expect(sent).toEqual([]);
  });

  it('fournisseur en panne : retentée, le contenu reste le temps de la relance', async () => {
    const { ports, failed } = setup(CLAIM, { failSend: true });

    await expect(handlePresentationRequestMessage(ports, message)).resolves.toMatchObject({
      kind: 'retry',
    });
    expect(failed).toEqual([{ id: REQUEST_ID, abandon: false }]);
  });

  it('au cinquième échec : abandonnée, et le contenu effacé', async () => {
    const { ports, failed } = setup({ ...CLAIM, attempt: 5 }, { failSend: true });

    await expect(handlePresentationRequestMessage(ports, message)).resolves.toMatchObject({
      kind: 'abandoned',
    });
    expect(failed).toEqual([{ id: REQUEST_ID, abandon: true }]);
  });

  it('pas de fournisseur configuré : retentée plus tard', async () => {
    const { ports, sent } = setup(CLAIM, { noEmail: true });

    await expect(handlePresentationRequestMessage(ports, message)).resolves.toMatchObject({
      kind: 'retry',
    });
    expect(sent).toEqual([]);
  });
});
