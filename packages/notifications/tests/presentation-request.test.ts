import type { EmailMessage, EmailProvider } from '@pluka/contracts';
import { describe, expect, it } from 'vitest';

import {
  NotificationError,
  renderPresentationRequest,
  sendPresentationRequest,
} from '../src/index.js';

/**
 * La demande de présentation d'un organisateur — migration 0152.
 *
 * Elle arrive à la boîte PLUKA ; répondre répond à l'organisateur ; ce qu'il a
 * écrit arrive tel quel ; un nom saisi n'ouvre aucun en-tête de plus.
 */

const NOTICE = {
  recipientEmail: 'hello@pluka.test',
  eventName: 'Trail des Essais',
  contactName: 'Alex Martin, responsable coureurs',
  contactEmail: 'alex@orga.test',
  eventDate: '12 juin 2027',
  expectedParticipants: '1 200',
  body: 'Trois épreuves,\nédition en juin.',
};

function provider(sent: EmailMessage[]): EmailProvider {
  return {
    name: 'fake',
    send: (message) => {
      sent.push(message);
      return Promise.resolve({ providerMessageId: 'm-1', acceptedAt: '2026-12-13T10:00:00Z' });
    },
  } as EmailProvider;
}

describe('la demande de présentation', () => {
  it('dit quel événement, qui écrit, et garde le texte tel quel', () => {
    const rendered = renderPresentationRequest(NOTICE);

    expect(rendered.subject).toBe('Demande de présentation — Trail des Essais');
    expect(rendered.textBody).toContain('Contact : Alex Martin, responsable coureurs');
    expect(rendered.textBody).toContain('Date de l’édition : 12 juin 2027');
    expect(rendered.textBody).toContain('Participants attendus : 1 200');
    expect(rendered.textBody).toContain('Trois épreuves,\nédition en juin.');
  });

  it('n’invente pas un nombre de participants absent', () => {
    const rendered = renderPresentationRequest({ ...NOTICE, expectedParticipants: null });
    expect(rendered.textBody).not.toContain('Participants attendus');
  });

  it('n’invente ni date ni message absents (0177)', () => {
    const rendered = renderPresentationRequest({ ...NOTICE, eventDate: null, body: null });
    expect(rendered.textBody).not.toContain('Date de l’édition');
    expect(rendered.textBody).toContain('Événement : Trail des Essais');
    expect(rendered.textBody).not.toContain('null');
  });

  it('garde l’objet sur une ligne', () => {
    const rendered = renderPresentationRequest({ ...NOTICE, eventName: 'Trail\r\nBcc: x@y' });
    expect(rendered.subject).not.toMatch(/[\r\n]/u);
  });

  it('part à la boîte PLUKA, la réponse va à l’organisateur', async () => {
    const sent: EmailMessage[] = [];
    await sendPresentationRequest(provider(sent), { idempotencyKey: 'pres:1', notice: NOTICE });

    expect(sent[0]?.to).toEqual([{ address: 'hello@pluka.test' }]);
    expect(sent[0]?.replyTo).toEqual({
      address: 'alex@orga.test',
      name: 'Alex Martin, responsable coureurs',
    });
    expect(sent[0]?.idempotencyKey).toBe('pres:1');
  });

  it('nettoie le nom avant de l’écrire dans `Reply-To`', async () => {
    const sent: EmailMessage[] = [];
    await sendPresentationRequest(provider(sent), {
      idempotencyKey: 'pres:2',
      notice: { ...NOTICE, contactName: 'Alex "le boss" <x@y>\r\nBcc: z@w' },
    });

    expect(sent[0]?.replyTo?.name).not.toMatch(/[\r\n"<>]/u);
  });

  it('refuse un destinataire inexploitable, sans rien envoyer', async () => {
    const sent: EmailMessage[] = [];
    await expect(
      sendPresentationRequest(provider(sent), {
        idempotencyKey: 'pres:3',
        notice: { ...NOTICE, recipientEmail: 'personne' },
      }),
    ).rejects.toBeInstanceOf(NotificationError);
    expect(sent).toEqual([]);
  });
});
