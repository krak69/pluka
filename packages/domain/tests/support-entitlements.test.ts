import { DbError, type SupportEntitlementRepository } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  endOfParisDay,
  grantSupportEntitlement,
  revokeSupportEntitlement,
  setSupportEntitlementEnd,
  type SupportEntitlementContext,
} from '../src/index.js';

/**
 * Droits support — 04_ENTITLEMENTS §95-96 · migration 0161. La garde, la
 * portée et les doublons sont en base (pgTAP 130) ; ici, la saisie, la date
 * et la traduction des refus.
 */

const NOW = new Date('2026-12-16T10:00:00Z');
const USER = '11111111-1111-4111-8111-111111111111';
const RACE = 'aaaaaaaa-0000-4000-8000-000000000031';
const ENTITLEMENT = 'bbbbbbbb-0000-4000-8000-000000000001';

function contextWith(overrides: Partial<SupportEntitlementRepository> = {}) {
  const calls: unknown[][] = [];
  const repository: SupportEntitlementRepository = {
    grant: (grant) => {
      calls.push(['grant', grant]);
      return Promise.resolve(ENTITLEMENT);
    },
    setEnd: (...args) => {
      calls.push(['setEnd', ...args]);
      return Promise.resolve();
    },
    revoke: (...args) => {
      calls.push(['revoke', ...args]);
      return Promise.resolve();
    },
    ...overrides,
  };
  const context: SupportEntitlementContext = {
    repositories: { supportEntitlements: repository },
    actor: { userId: 'admin' },
    now: () => NOW,
  };
  return { context, calls };
}

describe('endOfParisDay', () => {
  it('rend la fin du jour, heure de Paris, en hiver comme en été', () => {
    expect(endOfParisDay('2027-01-31').toISOString()).toBe('2027-01-31T22:59:59.000Z');
    expect(endOfParisDay('2027-07-31').toISOString()).toBe('2027-07-31T21:59:59.000Z');
  });
});

describe('grantSupportEntitlement', () => {
  it('transmet un Race Pass avec sa course, sa fin et sa raison', async () => {
    const { context, calls } = contextWith();

    await expect(
      grantSupportEntitlement(context, {
        userId: USER,
        kind: 'race_pass',
        participantRaceId: RACE,
        endsOn: '2027-01-31',
        reason: '  paiement perdu  ',
      }),
    ).resolves.toBe(ENTITLEMENT);
    expect(calls[0]).toEqual([
      'grant',
      {
        userId: USER,
        kind: 'race_pass',
        participantRaceId: RACE,
        endsAt: '2027-01-31T22:59:59.000Z',
        reason: 'paiement perdu',
      },
    ]);
  });

  it('Pass Saison ne vise aucune course, même si le formulaire en envoie une', async () => {
    const { context, calls } = contextWith();

    await grantSupportEntitlement(context, {
      userId: USER,
      kind: 'plus',
      participantRaceId: RACE,
      endsOn: '2027-01-31',
      reason: 'testeur partenaire',
    });
    expect(calls[0]?.[1]).toMatchObject({ kind: 'plus', participantRaceId: null });
  });

  it('refuse un Race Pass sans course, une raison vide ou une date passée, sans appel', async () => {
    const { context, calls } = contextWith();
    const base = { userId: USER, kind: 'race_pass', participantRaceId: RACE, endsOn: '2027-01-31' };

    await expect(
      grantSupportEntitlement(context, { ...base, participantRaceId: undefined, reason: 'x' }),
    ).rejects.toMatchObject({ code: 'validation' });
    await expect(
      grantSupportEntitlement(context, { ...base, reason: '   ' }),
    ).rejects.toMatchObject({ code: 'validation' });
    await expect(
      grantSupportEntitlement(context, { ...base, endsOn: '2026-12-01', reason: 'x' }),
    ).rejects.toMatchObject({ code: 'validation' });
    await expect(
      grantSupportEntitlement(context, { ...base, kind: 'organizer_included', reason: 'x' }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(calls).toHaveLength(0);
  });

  it('traduit les refus de la base', async () => {
    const refuse = (code: DbError['code']) =>
      contextWith({
        grant: () => Promise.reject(new DbError({ code, operation: 'grant', message: 'non' })),
      }).context;
    const input = { userId: USER, kind: 'plus', endsOn: '2027-01-31', reason: 'x' };

    await expect(grantSupportEntitlement(refuse('permission_denied'), input)).rejects.toMatchObject(
      { code: 'forbidden' },
    );
    await expect(grantSupportEntitlement(refuse('conflict'), input)).rejects.toMatchObject({
      code: 'conflict',
    });
    await expect(grantSupportEntitlement(refuse('not_found'), input)).rejects.toMatchObject({
      code: 'not_found',
    });
  });
});

describe('setSupportEntitlementEnd', () => {
  it('transmet la nouvelle fin ; refuse une date passée sans appel', async () => {
    const { context, calls } = contextWith();

    await setSupportEntitlementEnd(context, { entitlementId: ENTITLEMENT, endsOn: '2027-07-31' });
    expect(calls[0]).toEqual(['setEnd', ENTITLEMENT, '2027-07-31T21:59:59.000Z']);

    await expect(
      setSupportEntitlementEnd(context, { entitlementId: ENTITLEMENT, endsOn: '2026-12-15' }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(calls).toHaveLength(1);
  });

  it('un droit clos ou acheté : état invalide', async () => {
    const { context } = contextWith({
      setEnd: () =>
        Promise.reject(
          new DbError({ code: 'invalid_state', operation: 'setEnd', message: 'clos' }),
        ),
    });

    await expect(
      setSupportEntitlementEnd(context, { entitlementId: ENTITLEMENT, endsOn: '2027-07-31' }),
    ).rejects.toMatchObject({ code: 'invalid_state' });
  });
});

describe('revokeSupportEntitlement', () => {
  it('exige une raison', async () => {
    const { context, calls } = contextWith();

    await expect(
      revokeSupportEntitlement(context, { entitlementId: ENTITLEMENT, reason: ' ' }),
    ).rejects.toMatchObject({ code: 'validation' });
    await revokeSupportEntitlement(context, {
      entitlementId: ENTITLEMENT,
      reason: 'mauvais compte',
    });
    expect(calls).toEqual([['revoke', ENTITLEMENT, 'mauvais compte']]);
  });
});
