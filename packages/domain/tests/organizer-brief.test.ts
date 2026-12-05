import {
  DbError,
  type IdentityRepository,
  type Json,
  type OrganizerBriefRepository,
} from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  getOrganizerBrief,
  getSharedOrganizerBrief,
  hashBriefToken,
  revokeOrganizerBriefShare,
  shareOrganizerBrief,
  type OrganizerBriefContext,
} from '../src/index.js';

/**
 * Brief organisateur — 00_PRODUCT_SPEC §27 ; 03_PRIVACY_RLS §75 à §78 ;
 * ACCEPTANCE §36 ; migration 0131 ; décisions du 2026-12-05.
 */

const ORG = '0b0b0b0b-0000-4000-8000-000000000001';
const EDITION = '0b0b0b0b-0000-4000-8000-000000000002';
const OWNER = '0b0b0b0b-0000-4000-8000-0000000000a1';
const VIEWER = '0b0b0b0b-0000-4000-8000-0000000000a2';
const STRANGER = '0b0b0b0b-0000-4000-8000-0000000000a3';

const CONTENT = {
  version: 1,
  eventName: 'Les 9 clochers',
  editionYear: 2027,
  timezone: 'Europe/Paris',
  firstStartAt: '2027-10-10T07:00:00+00:00',
  lastStartAt: '2027-10-10T07:20:00+00:00',
  races: [
    {
      name: 'Les 9 clochers',
      startAt: '2027-10-10T07:20:00+00:00',
      info: { cutoffs: false, aidStations: true, equipment: false },
      conflicts: 1,
      toCheck: 2,
      registered: 48,
      activated: 2,
      waves: 2,
      activeNotices: 0,
    },
  ],
  changes: [],
  community: { topics: 2, topicsThisWeek: 1, topCategory: 'logistics' },
};

function setup(userId: string, content: unknown = CONTENT) {
  const hashes: string[] = [];
  let revoked = 0;
  const briefs: OrganizerBriefRepository = {
    read: async () => {
      // Comme la base : hors de l'organisation, refusé.
      if (userId === STRANGER) {
        throw new DbError({
          code: 'permission_denied',
          operation: 'organizer_brief',
          message: 'x',
        });
      }
      return { generatedAt: '2026-12-05T10:00:00Z', content: content as Json, share: null };
    },
    share: async (_edition, hash) => {
      hashes.push(hash);
      return '2027-10-11T22:00:00Z';
    },
    revokeShare: async () => {
      revoked += 1;
    },
    byToken: async (hash) =>
      hashes.includes(hash)
        ? { state: 'valid', generatedAt: '2026-12-05T10:00:00Z', content: content as Json }
        : { state: 'unknown' },
  };
  const identity = {
    // Un admin PLUKA : la plateforme ne suffit pas, seul le rôle dans l'organisation compte.
    findPlatformIdentity: async () => ({ platformRole: 'pluka_admin', staffRole: 'super_admin' }),
    findMembership: async (user: string, organization: string) => {
      if (organization !== ORG) return null;
      if (user === OWNER) return { userId: user, organizationId: organization, role: 'owner' };
      if (user === VIEWER) return { userId: user, organizationId: organization, role: 'viewer' };
      return null;
    },
  } as unknown as IdentityRepository;
  const context: OrganizerBriefContext = {
    repositories: { organizerBriefs: briefs, identity },
    actor: { userId },
  };
  return { context, hashes, revoked: () => revoked };
}

const QUERY = { organizationId: ORG, editionId: EDITION };

describe('lire le Brief', () => {
  it('un viewer le lit, sans pouvoir le partager', async () => {
    const view = await getOrganizerBrief(setup(VIEWER).context, QUERY);
    expect(view.content?.eventName).toBe('Les 9 clochers');
    expect(view.canShare).toBe(false);
  });

  it('l’owner peut le partager', async () => {
    expect((await getOrganizerBrief(setup(OWNER).context, QUERY)).canShare).toBe(true);
  });

  it('un contenu qui ne se lit plus est nul, jamais complété', async () => {
    const view = await getOrganizerBrief(setup(OWNER, { version: 2 }).context, QUERY);
    expect(view.content).toBeNull();
  });

  it('RI16 — un Brief d’avant 0134 se lit sans analyse', async () => {
    const view = await getOrganizerBrief(setup(VIEWER).context, QUERY);
    expect(view.content?.races[0]?.intelligence ?? null).toBeNull();
  });

  it('RI16 — une analyse d’une autre forme s’efface, le Brief reste lisible', async () => {
    const race = { ...CONTENT.races[0]!, intelligence: { completedAt: 3, flows: 'x' } };
    const view = await getOrganizerBrief(
      setup(VIEWER, { ...CONTENT, races: [race] }).context,
      QUERY,
    );
    expect(view.content?.races[0]?.registered).toBe(48);
    expect(view.content?.races[0]?.intelligence).toBeNull();
  });

  describe('§87, §88 — les nuits par tronçon (0136)', () => {
    const NIGHT = {
      conditionType: 'night',
      startDatetime: '2027-10-10T17:30:00Z',
      endDatetime: '2027-10-11T05:00:00Z',
      expectedExposedPct: '55.4',
      lowerExposedCount: 20,
      upperExposedCount: 30,
      modeledParticipantCount: 48,
      summary: {
        temperatureMinC: 1,
        temperatureMaxC: 6,
        apparentTemperatureMinC: -3,
        windMaxKmh: 30,
        gustMaxKmh: 45,
        precipitationMm: 0,
        precipitationProbabilityMaxPct: 10,
        hours: 11,
      },
      providerUpdatedAt: '2027-10-02T04:00:00Z',
    };
    const INTELLIGENCE = {
      completedAt: '2027-10-02T06:00:00Z',
      mode: 'beta',
      coveragePct: 62,
      coverageLabel: 'good',
      participantCount: 48,
      planCount: 30,
      peloton: null,
      observations: [],
      waves: [],
      flows: [],
      cutoffs: [],
      weather: [],
    };
    const read = (intelligence: unknown) =>
      getOrganizerBrief(
        setup(VIEWER, { ...CONTENT, races: [{ ...CONTENT.races[0]!, intelligence }] }).context,
        QUERY,
      );

    it('un Brief d’avant 0136 se lit sans tronçon', async () => {
      const view = await read(INTELLIGENCE);
      expect(view.content?.races[0]?.intelligence?.weatherSegments).toEqual([]);
    });

    it('le tronçon se lit, nommé par ses deux points', async () => {
      const view = await read({
        ...INTELLIGENCE,
        weatherSegments: [{ ...NIGHT, raceSegmentId: 's1', fromName: 'Col', toName: 'Refuge' }],
      });
      expect(view.content?.races[0]?.intelligence?.weatherSegments).toMatchObject([
        { raceSegmentId: 's1', fromName: 'Col', toName: 'Refuge', expectedExposedPct: 55.4 },
      ]);
    });
  });

  it('hors de l’organisation : refusé', async () => {
    await expect(getOrganizerBrief(setup(STRANGER).context, QUERY)).rejects.toMatchObject({
      code: 'forbidden',
    });
  });
});

describe('partager, révoquer', () => {
  it('le jeton n’entre en base que haché, et ouvre le Brief partagé', async () => {
    const { context, hashes } = setup(OWNER);
    const { token, expiresAt } = await shareOrganizerBrief(context, QUERY);

    expect(token).toMatch(/^[A-Za-z0-9_-]{32}$/u);
    expect(hashes).toEqual([hashBriefToken(token)]);
    expect(hashes[0]).not.toContain(token);
    expect(expiresAt).toBe('2027-10-11T22:00:00Z');

    const shared = await getSharedOrganizerBrief(context, token);
    expect(shared.state).toBe('valid');
  });

  it('un viewer ne partage ni ne révoque', async () => {
    const { context, hashes, revoked } = setup(VIEWER);
    await expect(shareOrganizerBrief(context, QUERY)).rejects.toMatchObject({ code: 'forbidden' });
    await expect(revokeOrganizerBriefShare(context, QUERY)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(hashes).toHaveLength(0);
    expect(revoked()).toBe(0);
  });

  it('l’owner révoque', async () => {
    const { context, revoked } = setup(OWNER);
    await revokeOrganizerBriefShare(context, QUERY);
    expect(revoked()).toBe(1);
  });

  it('un jeton mal formé ou inconnu ne rend rien', async () => {
    const { context } = setup(OWNER);
    expect((await getSharedOrganizerBrief(context, 'court')).state).toBe('unknown');
    expect((await getSharedOrganizerBrief(context, 'A'.repeat(32))).state).toBe('unknown');
  });

  it('course passée : aucun lien', async () => {
    const { context } = setup(OWNER);
    context.repositories.organizerBriefs.share = async () => {
      throw new DbError({ code: 'unknown', operation: 'share', message: 'RACE_OVER' });
    };
    await expect(shareOrganizerBrief(context, QUERY)).rejects.toMatchObject({
      code: 'invalid_state',
    });
  });
});
