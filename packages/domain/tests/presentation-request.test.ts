import type { SubmitPresentationRequestInput } from '@pluka/db';
import { DbError } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import { submitPresentationRequest, type PresentationRequestContext } from '../src/index.js';

/**
 * Demande de présentation organisateur — migration 0152.
 *
 * La saisie est validée avant la base ; la base décide de la limite de débit.
 */

const REQUEST = {
  clientIp: '203.0.113.9',
  eventName: '  Trail des Essais ',
  contactName: 'Alex, responsable coureurs',
  contactEmail: 'alex@orga.test',
  eventDate: ' mi-juin 2027 ',
  expectedParticipants: '  ',
  body: 'Trois épreuves, édition en juin.',
};

function contextWith(
  submit: (input: SubmitPresentationRequestInput) => Promise<'sent' | 'limited'>,
): PresentationRequestContext {
  return { repositories: { presentationRequests: { submit } } };
}

describe('la demande de présentation', () => {
  it('met la demande en file, saisie nettoyée', async () => {
    const received: SubmitPresentationRequestInput[] = [];
    const context = contextWith((input) => {
      received.push(input);
      return Promise.resolve('sent');
    });

    await expect(submitPresentationRequest(context, REQUEST)).resolves.toBe('sent');
    expect(received).toEqual([
      {
        ...REQUEST,
        eventName: 'Trail des Essais',
        eventDate: 'mi-juin 2027',
        expectedParticipants: null,
      },
    ]);
  });

  it('dit quand la limite est atteinte', async () => {
    const context = contextWith(() => Promise.resolve('limited'));
    await expect(submitPresentationRequest(context, REQUEST)).resolves.toBe('limited');
  });

  it('accepte une demande sans date ni message (brief : message facultatif)', async () => {
    const received: SubmitPresentationRequestInput[] = [];
    const context = contextWith((input) => {
      received.push(input);
      return Promise.resolve('sent');
    });

    await expect(
      submitPresentationRequest(context, { ...REQUEST, eventDate: '', body: '   ' }),
    ).resolves.toBe('sent');
    expect(received[0]).toMatchObject({ eventDate: null, body: null });
  });

  it('refuse une demande vide ou une adresse qui n’en est pas une, avant la base', async () => {
    const received: unknown[] = [];
    const context = contextWith((input) => {
      received.push(input);
      return Promise.resolve('sent');
    });

    await expect(
      submitPresentationRequest(context, { ...REQUEST, eventName: '  ' }),
    ).rejects.toMatchObject({
      code: 'validation',
      details: { eventName: 'indiquez le nom de l’événement' },
    });
    await expect(
      submitPresentationRequest(context, { ...REQUEST, contactEmail: 'alex' }),
    ).rejects.toMatchObject({
      code: 'validation',
      details: { contactEmail: 'adresse e-mail invalide' },
    });
    expect(received).toEqual([]);
  });

  it('traduit un refus de la base en erreur de saisie', async () => {
    const context = contextWith(() =>
      Promise.reject(
        new DbError({
          code: 'constraint_violation',
          operation: 'submit_presentation_request',
          message: 'check',
        }),
      ),
    );
    await expect(submitPresentationRequest(context, REQUEST)).rejects.toMatchObject({
      code: 'validation',
    });
  });
});
