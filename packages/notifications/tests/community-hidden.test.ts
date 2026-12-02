import type { EmailMessage, EmailProvider } from '@pluka/contracts';
import { describe, expect, it } from 'vitest';

import {
  COMMUNITY_HIDDEN_TEMPLATE_VERSION,
  isNotificationError,
  plainExcerpt,
  renderCommunityHiddenNotice,
  sendCommunityHiddenNotice,
  type CommunityHiddenNotice,
} from '../src/index.js';

/**
 * L'e-mail à l'auteur d'un contenu masqué — migration 0119 ; DSA art. 17 :
 * ce qui est masqué, pourquoi, que la décision vient d'une personne, et
 * comment la contester.
 */

const NOTICE: CommunityHiddenNotice = {
  recipientEmail: 'bruno@example.test',
  recipientFirstName: 'Bruno',
  kind: 'post',
  threadTitle: 'Descente du col',
  excerpt: 'Achetez mes **bâtons** sur [ma boutique](https://boutique.test) !',
  reason: 'spam',
  note: 'Publicité pour une boutique.',
  discussionUrl: 'https://app.pluka.test/communaute/sujets/t-1#reponse-p-1',
  contactEmail: 'hello@pluka.test',
  rulesUrl: 'https://pluka.test/cgu#communaute',
};

function provider(sent: EmailMessage[], behaviour: 'ok' | 'throw' = 'ok'): EmailProvider {
  return {
    name: 'test',
    send(message) {
      if (behaviour === 'throw') return Promise.reject(new Error('bruno@example.test'));
      sent.push(message);
      return Promise.resolve({ providerMessageId: 'm1', acceptedAt: '2026-12-02T10:00:00Z' });
    },
  };
}

describe('l’e-mail de contenu masqué', () => {
  it('dit ce qui est masqué, pourquoi, et comment contester', () => {
    const { subject, textBody } = renderCommunityHiddenNotice(NOTICE);

    expect(subject).toBe('Ta réponse dans « Descente du col » a été masquée');
    expect(textBody).toContain('Bonjour Bruno,');
    expect(textBody).toContain('ta réponse dans le sujet « Descente du col »');
    expect(textBody).toContain('« Achetez mes bâtons sur ma boutique ! »');
    expect(textBody).toContain('Motif : Publicité ou spam.');
    expect(textBody).toContain('Précision de la modération : « Publicité pour une boutique. »');
    expect(textBody).toContain('par une personne, pas par un algorithme');
    expect(textBody).toContain('écris à hello@pluka.test');
    expect(textBody).toContain(NOTICE.discussionUrl);
    expect(textBody).toContain(NOTICE.rulesUrl);
  });

  it('un sujet, sans précision ; un masquage sans motif se dit « non précisé »', () => {
    const { subject, textBody } = renderCommunityHiddenNotice({
      ...NOTICE,
      kind: 'thread',
      reason: null,
      note: null,
    });

    expect(subject).toBe('Ton sujet « Descente du col » a été masqué');
    expect(textBody).toContain('Motif : non précisé.');
    expect(textBody).not.toContain('Précision de la modération');
    expect(textBody).toContain('marqué « Masqué par la modération »');
  });

  it('ne nomme ni qui a signalé, ni qui a modéré', () => {
    const { textBody } = renderCommunityHiddenNotice(NOTICE);
    expect(textBody).not.toMatch(/signalé par|modéré par|owner|admin/iu);
  });

  it('un extrait en texte : sans Markdown, coupé proprement', () => {
    expect(plainExcerpt('> Une **citation**\n- un point\n1. un autre')).toBe(
      'Une citation un point un autre',
    );
    const long = plainExcerpt('x'.repeat(400));
    expect(long).toHaveLength(200);
    expect(long.endsWith('…')).toBe(true);
  });

  it('n’écrit qu’à l’auteur, sous sa propre version de gabarit', async () => {
    const sent: EmailMessage[] = [];
    const result = await sendCommunityHiddenNotice(provider(sent), {
      notice: NOTICE,
      idempotencyKey: 'cle',
    });

    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toEqual([{ address: NOTICE.recipientEmail, name: 'Bruno' }]);
    expect(sent[0]?.idempotencyKey).toBe('cle');
    expect(result.templateVersion).toBe(COMMUNITY_HIDDEN_TEMPLATE_VERSION);
  });

  it('refuse une adresse inexploitable, et ne laisse pas fuir l’adresse en panne', async () => {
    await expect(
      sendCommunityHiddenNotice(provider([]), {
        notice: { ...NOTICE, recipientEmail: 'pas-une-adresse' },
        idempotencyKey: 'cle',
      }),
    ).rejects.toMatchObject({ code: 'RECIPIENT_INVALID', permanent: true });

    const failure = await sendCommunityHiddenNotice(provider([], 'throw'), {
      notice: NOTICE,
      idempotencyKey: 'cle',
    }).catch((error: unknown) => error);
    expect(isNotificationError(failure)).toBe(true);
    expect(String((failure as Error).message)).not.toContain('bruno@example.test');
  });
});
