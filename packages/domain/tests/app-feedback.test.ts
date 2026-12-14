import type { SubmitAppFeedbackInput } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import { submitAppFeedback, type AppFeedbackContext } from '../src/index.js';

/** Retour bêta depuis l'app — migration 0155. */

function contextWith(received: SubmitAppFeedbackInput[]): AppFeedbackContext {
  return {
    repositories: {
      appFeedback: {
        submit(input) {
          received.push(input);
          return Promise.resolve('sent');
        },
      },
    },
  };
}

describe('le retour bêta', () => {
  it('envoie le type, le texte et l’écran, sans la query', async () => {
    const received: SubmitAppFeedbackInput[] = [];
    await expect(
      submitAppFeedback(contextWith(received), {
        kind: 'bug',
        body: '  Le Plan ne charge pas  ',
        page: '/assistance/abc?token=secret',
      }),
    ).resolves.toBe('sent');
    expect(received).toEqual([
      { kind: 'bug', body: 'Le Plan ne charge pas', page: '/assistance/abc' },
    ]);
  });

  it('refuse un texte vide et un type inconnu, avant la base', async () => {
    const received: SubmitAppFeedbackInput[] = [];
    await expect(
      submitAppFeedback(contextWith(received), { kind: 'bug', body: '  ', page: null }),
    ).rejects.toMatchObject({ code: 'validation', details: { body: 'écrivez votre retour' } });
    await expect(
      submitAppFeedback(contextWith(received), { kind: 'spam', body: 'x', page: null }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(received).toEqual([]);
  });
});
