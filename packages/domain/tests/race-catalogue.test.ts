import type { RaceCatalogueRepository } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  DomainError,
  createRaceRequestDraftEvent,
  getRaceRequestDiscovery,
  launchRaceRequestDiscovery,
  listAdminRaceCatalogue,
  missingProposedRaces,
  declineRaceRequests,
  parseRaceCatalogueFile,
  requestUnlistedRace,
  resolveRaceRequests,
  searchRaceCatalogue,
} from '../src/index.js';

/**
 * Catalogue des courses — 00_PRODUCT_SPEC §4.4, migration 0166. Les droits
 * vivent en base (pgTAP 135) ; ici, la lecture du fichier et la validation des
 * entrées à la frontière.
 */

describe('lecture du fichier de courses', () => {
  it('lit les colonnes françaises, le point-virgule et les noms de mois', () => {
    const parsed = parseRaceCatalogueFile(
      '\uFEFFnom;ville;pays;mois;site\r\nSaintéLyon;Lyon;fr;décembre;https://www.saintelyon.com\r\nGrand Raid;;RE;10;\r\n',
    );

    expect(parsed.errors).toEqual([]);
    expect(parsed.rows).toEqual([
      {
        name: 'SaintéLyon',
        city: 'Lyon',
        countryCode: 'FR',
        usualMonth: 12,
        websiteUrl: 'https://www.saintelyon.com',
      },
      { name: 'Grand Raid', city: null, countryCode: 'RE', usualMonth: 10, websiteUrl: null },
    ]);
  });

  it('accepte les en-têtes anglais, la virgule et les guillemets', () => {
    const parsed = parseRaceCatalogueFile(
      'name,city,country\n"Trail des Gones, édition nuit",Lyon,FR\n',
    );

    expect(parsed.rows[0]?.name).toBe('Trail des Gones, édition nuit');
    expect(parsed.rows[0]?.usualMonth).toBeNull();
  });

  it('signale une ligne fautive avec son numéro sans écarter les autres', () => {
    const parsed = parseRaceCatalogueFile(
      'nom;pays;mois;site\nBonne course;FR;6;\nMauvais pays;France;6;\nMauvais mois;FR;13;\nMauvais site;FR;;javascript:alert(1)\nX;FR;;\n',
    );

    expect(parsed.rows.map((row) => row.name)).toEqual(['Bonne course']);
    expect(parsed.errors.map((error) => error.line)).toEqual([3, 4, 5, 6]);
  });

  it('refuse un fichier sans colonne « nom »', () => {
    const parsed = parseRaceCatalogueFile('ville;pays\nLyon;FR\n');

    expect(parsed.rows).toEqual([]);
    expect(parsed.errors[0]?.line).toBe(1);
  });
});

function fakeCatalogue(calls: unknown[] = []): RaceCatalogueRepository {
  return {
    search: async () => [],
    requestEntry: async () => 'requested',
    requestUnlisted: async (input) => {
      calls.push(input);
      return 'requested';
    },
    listMine: async () => [],
  };
}

describe('demandes des coureurs', () => {
  it('ramène le mois au premier jour et vide les champs laissés blancs', async () => {
    const calls: unknown[] = [];

    await requestUnlistedRace(
      { repositories: { raceCatalogue: fakeCatalogue(calls) } },
      { name: '  Trail des Gones ', websiteUrl: '', month: '2027-03' },
    );

    expect(calls).toEqual([{ name: 'Trail des Gones', websiteUrl: null, month: '2027-03-01' }]);
  });

  it('refuse une adresse qui n’est pas un site et un mois mal formé', async () => {
    const context = { repositories: { raceCatalogue: fakeCatalogue() } };

    await expect(
      requestUnlistedRace(context, { name: 'Trail', websiteUrl: 'javascript:alert(1)' }),
    ).rejects.toBeInstanceOf(DomainError);
    await expect(
      requestUnlistedRace(context, { name: 'Trail', month: '2027-13' }),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it('ne cherche pas avant deux caractères', async () => {
    await expect(
      searchRaceCatalogue({ repositories: { raceCatalogue: fakeCatalogue() } }, { query: 's' }),
    ).rejects.toBeInstanceOf(DomainError);
  });
});

describe('file des courses demandées', () => {
  it('refuse un groupe qui n’a pas la forme rendue par la file', async () => {
    const calls: unknown[] = [];
    const context = {
      repositories: {
        adminRaceCatalogue: {
          listRequests: async () => [],
          resolveRequests: async (groupKey: string, eventId: string) => {
            calls.push([groupKey, eventId]);
            return 1;
          },
          declineRequests: async () => 1,
          createDraftEvent: async () => crypto.randomUUID(),
          getDiscovery: async () => null,
          launchDiscovery: async () => crypto.randomUUID(),
          getEventDiscovery: async () => null,
          importEntries: async () => ({ inserted: 0, skipped: 0 }),
          list: async () => [],
        },
      },
    };

    await expect(
      resolveRaceRequests(context, { groupKey: "name:x' or 1=1", eventId: crypto.randomUUID() }),
    ).rejects.toBeInstanceOf(DomainError);
    await expect(
      declineRaceRequests(context, { groupKey: 'catalogue:pas-un-uuid' }),
    ).rejects.toBeInstanceOf(DomainError);

    const eventId = '11111111-1111-4111-8111-111111111111';
    await resolveRaceRequests(context, { groupKey: 'name:traildesgones', eventId });
    expect(calls).toEqual([['name:traildesgones', eventId]]);
  });
});

describe('fiche à valider d’une course demandée', () => {
  const valid = {
    event: {
      name: 'ASICS SaintéLyon',
      slug: 'saintelyon',
      organizationId: null,
      city: 'Saint-Étienne → Lyon',
      officialWebsiteUrl: 'https://www.saintelyon.com',
    },
    edition: { year: 2027, slug: '2027', startDate: '2027-11-27', endDate: null },
    races: [
      {
        name: 'SaintéLyon',
        slug: 'saintelyon',
        distanceKm: 78,
        elevationGainM: 2100,
        startDate: '2027-11-27',
        startTime: '23:30',
        timezone: 'Europe/Paris',
      },
    ],
  };

  function contextWith(createDraftEvent: (groupKey: string, payload: unknown) => Promise<string>) {
    return {
      repositories: {
        adminRaceCatalogue: {
          listRequests: async () => [],
          resolveRequests: async () => 0,
          declineRequests: async () => 0,
          createDraftEvent,
          getDiscovery: async () => null,
          launchDiscovery: async () => crypto.randomUUID(),
          getEventDiscovery: async () => null,
          importEntries: async () => ({ inserted: 0, skipped: 0 }),
          list: async () => [],
        },
      },
    };
  }

  it('crée la fiche avec la commande de la création classique', async () => {
    const calls: unknown[] = [];
    const eventId = '22222222-2222-4222-8222-222222222222';
    const context = contextWith(async (groupKey, payload) => {
      calls.push([groupKey, payload]);
      return eventId;
    });

    await expect(
      createRaceRequestDraftEvent(context, { groupKey: 'name:saintelyon', event: valid }),
    ).resolves.toEqual({ eventId });
    expect(calls).toEqual([['name:saintelyon', valid]]);
  });

  it('refuse un groupe mal formé et garde les clés du formulaire', async () => {
    const context = contextWith(async () => {
      throw new Error('jamais appelé');
    });

    await expect(
      createRaceRequestDraftEvent(context, { groupKey: 'autre:x', event: valid }),
    ).rejects.toBeInstanceOf(DomainError);

    const refused = await createRaceRequestDraftEvent(context, {
      groupKey: 'name:saintelyon',
      event: { ...valid, event: { ...valid.event, name: '' } },
    }).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(DomainError);
    expect(Object.keys((refused as DomainError).details)).toContain('event.name');
  });
});

describe('proposition de l’IA (0169)', () => {
  const proof = { url: 'https://trail.example/', quote: 'le 13 juin 2027' };
  const proposal = {
    version: 'race-proposal-1.0.0',
    eventName: null,
    edition: { startDate: { value: '2027-06-13', ...proof }, endDate: null },
    races: [],
    rejected: 0,
  };

  function contextWith(record: unknown, launched: unknown[] = []) {
    return {
      repositories: {
        adminRaceCatalogue: {
          listRequests: async () => [],
          resolveRequests: async () => 0,
          declineRequests: async () => 0,
          createDraftEvent: async () => crypto.randomUUID(),
          getDiscovery: async () => record as never,
          getEventDiscovery: async () => null,
          launchDiscovery: async (groupKey: string, siteUrl: string | null) => {
            launched.push([groupKey, siteUrl]);
            return crypto.randomUUID();
          },
          importEntries: async () => ({ inserted: 0, skipped: 0 }),
          list: async () => [],
        },
      },
    };
  }

  const record = {
    discoveryId: crypto.randomUUID(),
    status: 'done',
    siteUrl: 'https://trail.example/',
    proposal,
    model: 'modele',
    promptVersion: 'race-proposal-1.0.0',
    pagesRead: 2,
    errorCode: null,
    finishedAt: '2026-12-16T22:00:00Z',
  };

  it('relit la proposition rangée par le worker', async () => {
    const view = await getRaceRequestDiscovery(contextWith(record), { groupKey: 'name:trail' });
    expect(view?.proposal?.edition.startDate?.value).toBe('2027-06-13');
  });

  it('n’affiche pas une proposition qui ne se relit pas', async () => {
    const view = await getRaceRequestDiscovery(
      contextWith({ ...record, proposal: { ...proposal, confidence: 'x', races: 'non' } }),
      { groupKey: 'name:trail' },
    );
    expect(view?.status).toBe('done');
    expect(view?.proposal).toBeNull();
  });

  it('relance avec le site donné, ou celui déjà connu', async () => {
    const launched: unknown[] = [];
    const context = contextWith(null, launched);

    await launchRaceRequestDiscovery(context, { groupKey: 'name:trail', siteUrl: '' });
    await launchRaceRequestDiscovery(context, {
      groupKey: 'name:trail',
      siteUrl: 'https://trail.example/',
    });
    expect(launched).toEqual([
      ['name:trail', null],
      ['name:trail', 'https://trail.example/'],
    ]);

    await expect(
      launchRaceRequestDiscovery(context, {
        groupKey: 'name:trail',
        siteUrl: 'javascript:alert(1)',
      }),
    ).rejects.toBeInstanceOf(DomainError);
  });
});

describe('épreuves proposées absentes de la fiche (§11.2, 2026-12-17)', () => {
  const at = { url: 'https://saintelyon.example/', quote: 'citation' };
  const race = (name: string) => ({
    name: { value: name, ...at },
    distanceKm: null,
    elevationGainM: null,
    startDate: null,
    startTime: null,
  });
  const proposal = {
    version: 'race-proposal-1.0.0',
    eventName: null,
    edition: { startDate: null, endDate: null },
    races: [
      race('SaintéLyon'),
      race('LyonSaintéLyon'),
      race('SaintExpress'),
      race('Saint Express'),
    ],
    rejected: 0,
  };

  it('ne repropose pas une épreuve déjà sur la fiche, accents et casse mis à part', () => {
    expect(missingProposedRaces(proposal, ['Saintélyon']).map((r) => r.name.value)).toEqual([
      'LyonSaintéLyon',
      'SaintExpress',
    ]);
  });

  it('les propose toutes sur une édition vide', () => {
    expect(missingProposedRaces(proposal, [])).toHaveLength(3);
  });
});

describe('catalogue d’administration : une seule entrée (0174)', () => {
  function contextWith(calls: unknown[]) {
    return {
      repositories: {
        adminRaceCatalogue: {
          listRequests: async () => [],
          resolveRequests: async () => 0,
          declineRequests: async () => 0,
          createDraftEvent: async () => crypto.randomUUID(),
          getDiscovery: async () => null,
          getEventDiscovery: async () => null,
          launchDiscovery: async () => crypto.randomUUID(),
          importEntries: async () => ({ inserted: 0, skipped: 0 }),
          list: async (query: string | null, limit: number, entryId?: string | null) => {
            calls.push([query, limit, entryId]);
            return [];
          },
        },
      },
    };
  }

  it('lit toute la liste par défaut, une entrée quand on la nomme', async () => {
    const calls: unknown[] = [];
    const entryId = '33333333-3333-4333-8333-333333333333';

    await listAdminRaceCatalogue(contextWith(calls), {});
    await listAdminRaceCatalogue(contextWith(calls), { entryId, limit: 1 });

    expect(calls).toEqual([
      [null, 300, null],
      [null, 1, entryId],
    ]);
  });

  it('refuse une entrée qui n’est pas un identifiant', async () => {
    await expect(
      listAdminRaceCatalogue(contextWith([]), { entryId: 'catalogue:x' }),
    ).rejects.toBeInstanceOf(DomainError);
  });
});
