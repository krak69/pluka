import type { EmailMessage, EmailProvider } from '@pluka/contracts';
import { describe, expect, it } from 'vitest';

import { NotificationError, renderContactMessage, sendContactMessage } from '../src/index.js';

/**
 * Le message du formulaire de pluka.run/contact — migration 0153.
 *
 * Le sujet ouvre l'objet ; répondre répond à l'expéditeur ; le nom est
 * facultatif et n'ouvre aucun en-tête de plus.
 */

const NOTICE = {
  recipientEmail: 'hello@pluka.test',
  topic: 'app_issue',
  senderName: 'Alex Martin',
  senderEmail: 'alex@coureur.test',
  body: 'Mon plan ne s’affiche plus\ndepuis hier.',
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

describe('le message de contact', () => {
  it('met le sujet en tête de l’objet et garde le texte tel quel', () => {
    const rendered = renderContactMessage(NOTICE);

    expect(rendered.subject).toBe('[Contact · Problème dans l’application] Alex Martin');
    expect(rendered.textBody).toContain('De : Alex Martin (alex@coureur.test)');
    expect(rendered.textBody).toContain('Mon plan ne s’affiche plus\ndepuis hier.');
  });

  it('sans nom : l’adresse le remplace', () => {
    const rendered = renderContactMessage({ ...NOTICE, senderName: null });
    expect(rendered.subject).toBe('[Contact · Problème dans l’application] alex@coureur.test');
  });

  it('annonce un retour bêta venu de l’app', () => {
    const rendered = renderContactMessage({ ...NOTICE, topic: 'app_feedback' });
    expect(rendered.subject).toContain('[Contact · Retour bêta]');
  });

  it('garde l’objet sur une ligne', () => {
    const rendered = renderContactMessage({ ...NOTICE, senderName: 'Alex\r\nBcc: x@y' });
    expect(rendered.subject).not.toMatch(/[\r\n]/u);
  });

  it('part à la boîte PLUKA, la réponse va à l’expéditeur', async () => {
    const sent: EmailMessage[] = [];
    await sendContactMessage(provider(sent), { idempotencyKey: 'contact-www:1', notice: NOTICE });

    expect(sent[0]?.to).toEqual([{ address: 'hello@pluka.test' }]);
    expect(sent[0]?.replyTo).toEqual({ address: 'alex@coureur.test', name: 'Alex Martin' });
    expect(sent[0]?.idempotencyKey).toBe('contact-www:1');
  });

  it('nettoie le nom avant de l’écrire dans `Reply-To`, et s’en passe s’il est absent', async () => {
    const sent: EmailMessage[] = [];
    await sendContactMessage(provider(sent), {
      idempotencyKey: 'contact-www:2',
      notice: { ...NOTICE, senderName: 'Alex "x" <a@b>\r\nBcc: z@w' },
    });
    await sendContactMessage(provider(sent), {
      idempotencyKey: 'contact-www:3',
      notice: { ...NOTICE, senderName: null },
    });

    expect(sent[0]?.replyTo?.name).not.toMatch(/[\r\n"<>]/u);
    expect(sent[1]?.replyTo).toEqual({ address: 'alex@coureur.test' });
  });

  it('refuse un destinataire inexploitable, sans rien envoyer', async () => {
    const sent: EmailMessage[] = [];
    await expect(
      sendContactMessage(provider(sent), {
        idempotencyKey: 'contact-www:4',
        notice: { ...NOTICE, recipientEmail: 'personne' },
      }),
    ).rejects.toBeInstanceOf(NotificationError);
    expect(sent).toEqual([]);
  });
});
