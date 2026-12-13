import type { SubmitContactMessageInput } from '@pluka/db';
import { DbError } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import { submitContactMessage, type ContactMessageContext } from '../src/index.js';

/**
 * Formulaire de contact de pluka.run/contact — migration 0153.
 *
 * La saisie est validée avant la base ; le sujet vient d'une liste fermée ;
 * la base décide de la limite de débit.
 */

const MESSAGE = {
  clientIp: '203.0.113.21',
  topic: 'question',
  senderName: '  ',
  senderEmail: 'alex@coureur.test',
  body: '  Comment marche le Race Pass ?',
};

function contextWith(
  submit: (input: SubmitContactMessageInput) => Promise<'sent' | 'limited'>,
): ContactMessageContext {
  return { repositories: { contactMessages: { submit } } };
}

describe('le message de contact', () => {
  it('met le message en file, saisie nettoyée, nom facultatif', async () => {
    const received: SubmitContactMessageInput[] = [];
    const context = contextWith((input) => {
      received.push(input);
      return Promise.resolve('sent');
    });

    await expect(submitContactMessage(context, MESSAGE)).resolves.toBe('sent');
    expect(received).toEqual([
      { ...MESSAGE, senderName: null, body: 'Comment marche le Race Pass ?' },
    ]);
  });

  it('dit quand la limite est atteinte', async () => {
    const context = contextWith(() => Promise.resolve('limited'));
    await expect(submitContactMessage(context, MESSAGE)).resolves.toBe('limited');
  });

  it('refuse un sujet hors liste, un message vide ou une adresse fausse, avant la base', async () => {
    const received: unknown[] = [];
    const context = contextWith((input) => {
      received.push(input);
      return Promise.resolve('sent');
    });

    await expect(
      submitContactMessage(context, { ...MESSAGE, topic: 'achat' }),
    ).rejects.toMatchObject({ code: 'validation', details: { topic: 'choisissez un sujet' } });
    await expect(submitContactMessage(context, { ...MESSAGE, topic: '' })).rejects.toMatchObject({
      code: 'validation',
    });
    await expect(submitContactMessage(context, { ...MESSAGE, body: ' ' })).rejects.toMatchObject({
      code: 'validation',
      details: { body: 'écrivez votre message' },
    });
    await expect(
      submitContactMessage(context, { ...MESSAGE, senderEmail: 'alex' }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(received).toEqual([]);
  });

  it('traduit un refus de la base en erreur de saisie', async () => {
    const context = contextWith(() =>
      Promise.reject(
        new DbError({
          code: 'constraint_violation',
          operation: 'submit_contact_message',
          message: 'check',
        }),
      ),
    );
    await expect(submitContactMessage(context, MESSAGE)).rejects.toMatchObject({
      code: 'validation',
    });
  });
});
