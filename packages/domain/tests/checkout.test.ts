import type { BillingCheckoutRequest, BillingProvider, JsonObject } from '@pluka/contracts';
import {
  DbError,
  type BillingRepository,
  type CheckoutEventInput,
  type RacePassOfferRecord,
} from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  DomainError,
  getPlusOffer,
  getRacePassOffer,
  handleBillingWebhook,
  startRacePassCheckout,
  type BillingContext,
} from '../src/index.js';

/** Acheter un Race Pass — 00_PRODUCT_SPEC §6.2, grille du 2026-12-16 §1, 04_ENTITLEMENTS §26, §70, migrations 0088 et 0175. */

const PARTICIPATION = '00000000-0000-4000-8000-000000000031';
const PURCHASE = '00000000-0000-4000-8000-0000000000a1';

const OFFER: RacePassOfferRecord = {
  coverage: null,
  registrationDay: '2026-03-01',
  registrationOrigin: 'verified',
  raceStart: '2026-10-10T05:00:00Z',
  raceTimeZone: 'Europe/Paris',
  standardAmountMinor: 990,
  currency: 'EUR',
  pendingPurchaseId: null,
};

function provider(requests: BillingCheckoutRequest[] = []): BillingProvider {
  return {
    name: 'test',
    createCheckoutSession: (request) => {
      requests.push(request);
      return Promise.resolve({
        providerSessionId: 'cs_1',
        checkoutUrl: 'https://pay.test/cs_1',
      });
    },
    verifyWebhook: () => Promise.reject(new Error('non utilisé')),
  };
}

function context(
  overrides: Partial<BillingRepository> = {},
  billingProvider: BillingProvider | null = provider(),
): { context: BillingContext; references: string[] } {
  const references: string[] = [];
  return {
    references,
    context: {
      repositories: {
        billing: {
          offer: () => Promise.resolve(OFFER),
          plusOffer: () =>
            Promise.resolve({
              amountMinor: 3490,
              monthlyAmountMinor: 690,
              currency: 'EUR',
              active: false,
            }),
          startRacePass: () =>
            Promise.resolve({
              purchaseId: PURCHASE,
              productKey: 'race_pass',
              amountMinor: 990,
              currency: 'EUR',
              reused: false,
            }),
          setCheckoutReference: (_id, reference) => {
            references.push(reference);
            return Promise.resolve();
          },
          purchase: () => Promise.resolve(null),
          ...overrides,
        },
      },
      provider: billingProvider,
      appUrl: 'https://app.pluka.test/',
      actor: { userId: '11111111-1111-4111-8111-111111111111' },
    },
  };
}

describe('l’offre', () => {
  it('un seul prix, celui du catalogue, quelle que soit la date d’inscription', async () => {
    const offer = await getRacePassOffer(context().context, { participantRaceId: PARTICIPATION });

    expect(offer).toEqual({
      state: 'available',
      productKey: 'race_pass',
      amountMinor: 990,
      currency: 'EUR',
      pendingPurchaseId: null,
    });
  });

  it('une course couverte ne s’offre pas : elle dit ce qui la couvre', async () => {
    const offer = await getRacePassOffer(
      context({ offer: () => Promise.resolve({ ...OFFER, coverage: 'organizer_included' }) })
        .context,
      { participantRaceId: PARTICIPATION },
    );

    expect(offer).toEqual({ state: 'covered', coverage: 'organizer_included' });
  });

  it('sans prix au catalogue, rien n’est inventé', async () => {
    const offer = await getRacePassOffer(
      context({ offer: () => Promise.resolve({ ...OFFER, standardAmountMinor: null }) }).context,
      { participantRaceId: PARTICIPATION },
    );

    expect(offer).toEqual({ state: 'unavailable' });
  });
});

describe('commencer un achat', () => {
  it('ouvre la page du prestataire sans lui donner de prix, et garde sa référence', async () => {
    const requests: BillingCheckoutRequest[] = [];
    const { context: ctx, references } = context({}, provider(requests));

    const started = await startRacePassCheckout(ctx, { participantRaceId: PARTICIPATION });

    expect(started).toEqual({ purchaseId: PURCHASE, checkoutUrl: 'https://pay.test/cs_1' });
    expect(requests[0]).toMatchObject({
      productKey: 'race_pass',
      metadata: { purchaseId: PURCHASE },
      successUrl: `https://app.pluka.test/offre/merci?achat=${PURCHASE}`,
      cancelUrl: `https://app.pluka.test/offre?course=${PARTICIPATION}`,
      idempotencyKey: `purchase:${PURCHASE}`,
    });
    expect(JSON.stringify(requests[0])).not.toMatch(/990/u);
    expect(references).toEqual(['cs_1']);
  });

  it('sans prestataire, refuse plutôt que de simuler un droit', async () => {
    await expect(
      startRacePassCheckout(context({}, null).context, { participantRaceId: PARTICIPATION }),
    ).rejects.toMatchObject({ code: 'invalid_state', details: { code: 'FEATURE_DISABLED' } });
  });

  it('DUPLICATE_PURCHASE : la base refuse une course déjà couverte', async () => {
    const { context: ctx } = context({
      startRacePass: () =>
        Promise.reject(new DbError({ code: 'conflict', operation: 'start', message: 'couverte' })),
    });

    await expect(
      startRacePassCheckout(ctx, { participantRaceId: PARTICIPATION }),
    ).rejects.toMatchObject({ code: 'conflict', details: { code: 'DUPLICATE_PURCHASE' } });
  });

  it('refuse une participation mal formée avant tout appel', async () => {
    await expect(
      startRacePassCheckout(context().context, { participantRaceId: 'x' }),
    ).rejects.toBeInstanceOf(DomainError);
  });
});

describe('le webhook', () => {
  function webhookProvider(type: string, payload: JsonObject): BillingProvider {
    return {
      name: 'test',
      createCheckoutSession: () => Promise.reject(new Error('non utilisé')),
      verifyWebhook: () =>
        Promise.resolve({
          providerEventId: 'evt_1',
          type,
          occurredAt: '2026-03-10T12:00:00Z',
          payload,
        }),
    };
  }

  function recorder() {
    const events: CheckoutEventInput[] = [];
    return {
      events,
      repository: {
        recordCheckoutEvent: (event: CheckoutEventInput) => {
          events.push(event);
          return Promise.resolve('granted' as const);
        },
      },
    };
  }

  it('un paiement réussi devient une commande de la base, jamais un droit écrit ici', async () => {
    const { events, repository } = recorder();

    const result = await handleBillingWebhook(
      {
        repositories: { billingWebhook: repository },
        provider: webhookProvider('checkout.completed', {
          checkoutReference: 'cs_1',
          paymentReference: 'pi_1',
        }),
      },
      { rawBody: '{}', signature: 'sig' },
    );

    expect(result).toBe('granted');
    expect(events[0]).toMatchObject({
      provider: 'test',
      eventId: 'evt_1',
      checkoutReference: 'cs_1',
      paymentReference: 'pi_1',
      outcome: 'paid',
    });
    expect(events[0]?.payloadHash).toMatch(/^[0-9a-f]{64}$/u);
  });

  it('un événement d’un autre type est reçu sans effet', async () => {
    const { events, repository } = recorder();

    await expect(
      handleBillingWebhook(
        {
          repositories: { billingWebhook: repository },
          provider: webhookProvider('customer.updated', {}),
        },
        { rawBody: '{}', signature: 'sig' },
      ),
    ).resolves.toBe('ignored_event');
    expect(events).toEqual([]);
  });

  it('une signature refusée n’atteint jamais la base', async () => {
    const { events, repository } = recorder();
    const refusing: BillingProvider = {
      name: 'test',
      createCheckoutSession: () => Promise.reject(new Error('non utilisé')),
      verifyWebhook: () => Promise.reject(new Error('unauthorized')),
    };

    await expect(
      handleBillingWebhook(
        { repositories: { billingWebhook: repository }, provider: refusing },
        { rawBody: '{}', signature: 'fausse' },
      ),
    ).rejects.toThrow('unauthorized');
    expect(events).toEqual([]);
  });
});

describe('getPlusOffer', () => {
  it('montre le Pass Saison au prix du catalogue, annuel et mensuel, sans l’ouvrir à l’achat', async () => {
    expect(await getPlusOffer(context().context)).toEqual({
      state: 'soon',
      amountMinor: 3490,
      monthlyAmountMinor: 690,
      currency: 'EUR',
    });
  });

  it('dit qu’un Pass Saison actif couvre déjà le coureur', async () => {
    const offer = await getPlusOffer(
      context({
        plusOffer: () =>
          Promise.resolve({
            amountMinor: 3490,
            monthlyAmountMinor: 690,
            currency: 'EUR',
            active: true,
          }),
      }).context,
    );
    expect(offer).toEqual({ state: 'active' });
  });

  it('ne montre pas de prix quand le produit est inactif', async () => {
    const offer = await getPlusOffer(
      context({
        plusOffer: () =>
          Promise.resolve({
            amountMinor: null,
            monthlyAmountMinor: null,
            currency: 'EUR',
            active: false,
          }),
      }).context,
    );
    expect(offer).toEqual({ state: 'unavailable' });
  });
});
