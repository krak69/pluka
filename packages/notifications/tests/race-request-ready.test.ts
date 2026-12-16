import type { EmailMessage, EmailProvider } from '@pluka/contracts';
import { describe, expect, it } from 'vitest';

import {
  RACE_REQUEST_READY_TEMPLATE_VERSION,
  isNotificationError,
  renderRaceRequestReadyNotice,
  sendRaceRequestReadyNotice,
  type RaceRequestReadyNotice,
} from '../src/index.js';

/** La fiche d'une course demandée est publiée — 0167, 00_PRODUCT_SPEC §4.2. */

const NOTICE: RaceRequestReadyNotice = {
  recipientEmail: 'coureur@example.test',
  recipientFirstName: 'Camille',
  requestedName: 'SaintéLyon',
  eventName: 'SaintéLyon',
  searchUrl: 'https://app.pluka.test/recherche?q=Saint%C3%A9Lyon',
};

function provider(sent: EmailMessage[], behaviour: 'ok' | 'throw' = 'ok'): EmailProvider {
  return {
    name: 'test',
    send(message) {
      if (behaviour === 'throw') return Promise.reject(new Error('coureur@example.test'));
      sent.push(message);
      return Promise.resolve({ providerMessageId: 'm1', acceptedAt: '2026-12-16T10:00:00Z' });
    },
  };
}

describe('l’avis « ta course est sur PLUKA »', () => {
  it('dit que la fiche est publiée et où la trouver, sans rien promettre de plus', () => {
    const { subject, textBody } = renderRaceRequestReadyNotice(NOTICE);

    expect(subject).toBe('Ta course est sur PLUKA — SaintéLyon');
    expect(textBody).toContain('Bonjour Camille,');
    expect(textBody).toContain('Tu avais demandé SaintéLyon. Sa fiche est publiée');
    expect(textBody).toContain(NOTICE.searchUrl);
    expect(textBody).not.toMatch(/\bprêt\b|garanti/iu);
  });

  it('nomme la fiche quand elle ne porte pas le nom demandé', () => {
    const { textBody } = renderRaceRequestReadyNotice({
      ...NOTICE,
      requestedName: 'trail des gones',
      eventName: 'Trail des Gônes de Lyon',
    });

    expect(textBody).toContain(
      'Tu avais demandé trail des gones (sur PLUKA : Trail des Gônes de Lyon).',
    );
  });

  it('n’écrit qu’au coureur, sous sa propre version de gabarit', async () => {
    const sent: EmailMessage[] = [];

    const result = await sendRaceRequestReadyNotice(provider(sent), {
      idempotencyKey: 'race-request-ready:n1',
      notice: NOTICE,
    });

    expect(sent).toHaveLength(1);
    expect(sent[0]?.to).toEqual([{ address: 'coureur@example.test', name: 'Camille' }]);
    expect(sent[0]?.idempotencyKey).toBe('race-request-ready:n1');
    expect(result.templateVersion).toBe(RACE_REQUEST_READY_TEMPLATE_VERSION);
  });

  it('refuse une adresse inexploitable sans appeler le fournisseur', async () => {
    const sent: EmailMessage[] = [];

    const failure = await sendRaceRequestReadyNotice(provider(sent), {
      idempotencyKey: 'k',
      notice: { ...NOTICE, recipientEmail: 'pas-une-adresse' },
    }).catch((error: unknown) => error);

    expect(isNotificationError(failure)).toBe(true);
    expect(sent).toHaveLength(0);
  });
});
