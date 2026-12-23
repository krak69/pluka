import type { BagRecord, BagRepository, BagTemplateRecord, BagTemplateRepository } from '@pluka/db';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  addBagTemplateItems,
  bagTemplateItems,
  cleanTemplateItems,
  createBagTemplate,
  EntitlementError,
  listMyBagTemplates,
  removeBagTemplate,
  removeBagTemplateItem,
  renameBagTemplate,
  saveBagAsTemplate,
  type BagTemplatesContext,
} from '../src/index.js';
import {
  createFakeEntitlementRepositories,
  entitlementBaseState,
  grantEntitlement,
  type EntitlementState,
} from './fixtures/entitlement-repositories.js';
import {
  participationBaseState,
  PUBLIC_RACE,
  RUNNER_A,
  RUNNER_B,
  seedParticipation,
} from './fixtures/participation-repositories.js';

/**
 * Modèles de sacs — 00_PRODUCT_SPEC §20 ; 04_ENTITLEMENTS §48 ; migration
 * 0147 ; décisions produit du 2026-12-11 : lire gratuit, écrire Pass Saison, un
 * modèle est une copie sans point ni Nutrition.
 */

const NOW = new Date('2026-03-01T10:00:00.000Z');

type Stored = BagTemplateRecord & { readonly userId: string };

let entitlements: EntitlementState;
let templates: Stored[];
let bags: (BagRecord & { readonly participantRaceId: string })[];
let own: string;
let foreign: string;
let sequence = 0;

function id(): string {
  sequence += 1;
  return `0b000000-0000-4000-8000-${String(sequence).padStart(12, '0')}`;
}

/** Comme la RLS de 0005 : chacun ne voit et ne touche que ses modèles. */
function fakeTemplates(userId: string): BagTemplateRepository {
  const visible = () => templates.filter((template) => template.userId === userId);
  return {
    list: async (owner) =>
      visible()
        .filter((template) => template.userId === owner)
        .sort((left, right) => left.name.localeCompare(right.name, 'fr')),
    findById: async (templateId) =>
      visible().find((template) => template.id === templateId) ?? null,
    create: async (owner, name, payload) => {
      const templateId = id();
      templates.push({
        id: templateId,
        userId: owner,
        name,
        payload,
        createdAt: NOW.toISOString(),
      });
      return templateId;
    },
    update: async (templateId, name, payload) => {
      templates = templates.map((template) =>
        template.id === templateId && template.userId === userId
          ? { ...template, name, payload }
          : template,
      );
    },
    remove: async (templateId) => {
      templates = templates.filter(
        (template) => !(template.id === templateId && template.userId === userId),
      );
    },
  };
}

function fakeBags(): BagRepository {
  return {
    listBags: async (participantRaceId: string) =>
      bags.filter((bag) => bag.participantRaceId === participantRaceId),
  } as unknown as BagRepository;
}

function context(userId: string = RUNNER_A): BagTemplatesContext {
  return {
    repositories: {
      ...createFakeEntitlementRepositories(entitlements),
      bagTemplates: fakeTemplates(userId),
      bags: fakeBags(),
    },
    actor: { userId },
    now: () => NOW,
  };
}

function plus(userId: string = RUNNER_A): void {
  grantEntitlement(entitlements, { kind: 'plus', userId });
}

function seedTemplate(userId: string, name: string, labels: string[]): string {
  const templateId = id();
  templates.push({
    id: templateId,
    userId,
    name,
    payload: { version: 1, items: labels.map((label) => ({ label, quantity: 1 })) },
    createdAt: NOW.toISOString(),
  });
  return templateId;
}

beforeEach(() => {
  const participation = participationBaseState();
  own = seedParticipation(participation, { userId: RUNNER_A, raceId: PUBLIC_RACE }).id;
  foreign = seedParticipation(participation, { userId: RUNNER_B, raceId: PUBLIC_RACE }).id;
  entitlements = entitlementBaseState(participation);
  templates = [];
  bags = [
    {
      id: '0c000000-0000-4000-8000-000000000001',
      participantRaceId: own,
      bagType: 'assistance',
      name: 'Sac d’assistance · Base vie',
      raceWaypointId: '0d000000-0000-4000-8000-000000000003',
      items: [
        { id: 'i1', label: 'Chaussettes sèches', quantity: 2, checked: true },
        { id: 'i2', label: 'Frontale de secours', quantity: 1, checked: false },
      ],
    },
    {
      id: '0c000000-0000-4000-8000-000000000002',
      participantRaceId: own,
      bagType: 'finish',
      name: 'Sac d’arrivée',
      raceWaypointId: null,
      items: [],
    },
    {
      id: '0c000000-0000-4000-8000-000000000003',
      participantRaceId: foreign,
      bagType: 'start',
      name: 'Sac de B',
      raceWaypointId: null,
      items: [{ id: 'i3', label: 'Secret', quantity: 1, checked: false }],
    },
  ];
});

describe('payload', () => {
  it('lit un payload version 1', () => {
    expect(bagTemplateItems({ version: 1, items: [{ label: 'Gel', quantity: 3 }] })).toEqual([
      { label: 'Gel', quantity: 3 },
    ]);
  });

  it('rend un modèle vide plutôt qu’une erreur sur un payload illisible', () => {
    expect(bagTemplateItems({ version: 2, items: 'x' })).toEqual([]);
    expect(bagTemplateItems(null)).toEqual([]);
  });

  it('nettoie les pièces : espaces réduits, doublons à la casse près écartés, le premier gagne', () => {
    expect(
      cleanTemplateItems([
        { label: '  Veste   chaude ', quantity: 1 },
        { label: 'veste chaude', quantity: 4 },
        { label: ' ', quantity: 1 },
        { label: 'Buff', quantity: 2 },
      ]),
    ).toEqual([
      { label: 'Veste chaude', quantity: 1 },
      { label: 'Buff', quantity: 2 },
    ]);
  });
});

describe('lecture — gratuite', () => {
  it('rend ses modèles en Free, sans droit d’écrire', async () => {
    seedTemplate(RUNNER_A, 'Nuit', ['Frontale']);

    const mine = await listMyBagTemplates(context());

    expect(mine.templates.map((template) => template.name)).toEqual(['Nuit']);
    expect(mine.templates[0]?.items).toEqual([{ label: 'Frontale', quantity: 1 }]);
    expect(mine.canEdit).toBe(false);
  });

  it('ne rend jamais les modèles d’un autre', async () => {
    seedTemplate(RUNNER_B, 'Sac de B', ['Secret']);

    expect((await listMyBagTemplates(context())).templates).toEqual([]);
  });

  it('Pass Saison peut écrire', async () => {
    plus();
    expect((await listMyBagTemplates(context())).canEdit).toBe(true);
  });
});

describe('créer — Pass Saison', () => {
  it('crée un modèle avec ses pièces, une par ligne', async () => {
    plus();

    await createBagTemplate(context(), {
      name: 'Drop bag base vie',
      labels: ['Tee-shirt sec', 'tee-shirt sec', 'Crème anti-frottement'],
    });

    expect(templates).toHaveLength(1);
    expect(templates[0]?.name).toBe('Drop bag base vie');
    expect(bagTemplateItems(templates[0]?.payload)).toEqual([
      { label: 'Tee-shirt sec', quantity: 1 },
      { label: 'Crème anti-frottement', quantity: 1 },
    ]);
  });

  it('refuse sans Pass Saison, même avec un Race Pass', async () => {
    grantEntitlement(entitlements, { kind: 'race_pass', userId: RUNNER_A, participantRaceId: own });

    await expect(createBagTemplate(context(), { name: 'Nuit', labels: [] })).rejects.toBeInstanceOf(
      EntitlementError,
    );
    expect(templates).toEqual([]);
  });

  it('refuse un nom vide', async () => {
    plus();
    await expect(createBagTemplate(context(), { name: '  ', labels: [] })).rejects.toMatchObject({
      code: 'validation',
    });
  });
});

describe('garder un sac de course comme modèle', () => {
  it('copie ses pièces et leurs quantités, sans les coches, sous le nom du sac', async () => {
    plus();

    await saveBagAsTemplate(context(), {
      participantRaceId: own,
      bagId: '0c000000-0000-4000-8000-000000000001',
    });

    expect(templates[0]?.name).toBe('Sac d’assistance · Base vie');
    expect(templates[0]?.payload).toEqual({
      version: 1,
      items: [
        { label: 'Chaussettes sèches', quantity: 2 },
        { label: 'Frontale de secours', quantity: 1 },
      ],
    });
  });

  it('prend le nom donné', async () => {
    plus();

    await saveBagAsTemplate(context(), {
      participantRaceId: own,
      bagId: '0c000000-0000-4000-8000-000000000001',
      name: 'Assistance nuit',
    });

    expect(templates[0]?.name).toBe('Assistance nuit');
  });

  it('refuse un sac vide', async () => {
    plus();

    await expect(
      saveBagAsTemplate(context(), {
        participantRaceId: own,
        bagId: '0c000000-0000-4000-8000-000000000002',
      }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('ne copie jamais le sac d’un autre coureur', async () => {
    plus();

    await expect(
      saveBagAsTemplate(context(), {
        participantRaceId: foreign,
        bagId: '0c000000-0000-4000-8000-000000000003',
      }),
    ).rejects.toBeDefined();
    expect(templates).toEqual([]);
  });

  it('refuse sans Pass Saison', async () => {
    grantEntitlement(entitlements, { kind: 'race_pass', userId: RUNNER_A, participantRaceId: own });

    await expect(
      saveBagAsTemplate(context(), {
        participantRaceId: own,
        bagId: '0c000000-0000-4000-8000-000000000001',
      }),
    ).rejects.toBeInstanceOf(EntitlementError);
  });
});

describe('modifier — Pass Saison', () => {
  it('renomme en gardant les pièces', async () => {
    plus();
    const templateId = seedTemplate(RUNNER_A, 'Nuit', ['Frontale']);

    await renameBagTemplate(context(), { templateId, name: 'Nuit froide' });

    expect(templates[0]?.name).toBe('Nuit froide');
    expect(bagTemplateItems(templates[0]?.payload)).toEqual([{ label: 'Frontale', quantity: 1 }]);
  });

  it('ajoute les pièces absentes et rend leur nombre', async () => {
    plus();
    const templateId = seedTemplate(RUNNER_A, 'Nuit', ['Frontale']);

    const added = await addBagTemplateItems(context(), {
      templateId,
      labels: ['frontale', 'Piles'],
      quantity: 2,
    });

    expect(added).toBe(1);
    expect(bagTemplateItems(templates[0]?.payload)).toEqual([
      { label: 'Frontale', quantity: 1 },
      { label: 'Piles', quantity: 2 },
    ]);
  });

  it('retire une pièce à la casse près', async () => {
    plus();
    const templateId = seedTemplate(RUNNER_A, 'Nuit', ['Frontale', 'Piles']);

    await removeBagTemplateItem(context(), { templateId, label: 'PILES' });

    expect(bagTemplateItems(templates[0]?.payload)).toEqual([{ label: 'Frontale', quantity: 1 }]);
  });

  it('ne trouve pas le modèle d’un autre', async () => {
    plus();
    const templateId = seedTemplate(RUNNER_B, 'Sac de B', ['Secret']);

    await expect(renameBagTemplate(context(), { templateId, name: 'À moi' })).rejects.toMatchObject(
      { code: 'not_found' },
    );
    expect(templates[0]?.name).toBe('Sac de B');
  });

  it('retirer un modèle ne touche que le sien', async () => {
    plus();
    const mine = seedTemplate(RUNNER_A, 'Nuit', ['Frontale']);
    const theirs = seedTemplate(RUNNER_B, 'Sac de B', ['Secret']);

    await removeBagTemplate(context(), { templateId: mine });
    await removeBagTemplate(context(), { templateId: theirs });

    expect(templates.map((template) => template.id)).toEqual([theirs]);
  });

  it('un Pass Saison expiré lit ses modèles mais ne les modifie plus', async () => {
    const templateId = seedTemplate(RUNNER_A, 'Nuit', ['Frontale']);

    expect((await listMyBagTemplates(context())).templates).toHaveLength(1);
    await expect(
      addBagTemplateItems(context(), { templateId, labels: ['Piles'] }),
    ).rejects.toBeInstanceOf(EntitlementError);
  });
});
