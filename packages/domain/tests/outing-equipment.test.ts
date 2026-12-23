import type {
  OutingEquipmentRecord,
  OutingRecord,
  ParticipantEquipmentRecord,
  PublishedRaceFactRecord,
  UserEquipmentItemRecord,
} from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  addOutingEquipment,
  addOutingEquipmentFromLibrary,
  copyRaceEquipmentToOuting,
  DomainError,
  EntitlementError,
  getOutingEquipment,
  removeOutingEquipment,
  setOutingEquipmentReady,
  type OutingEquipmentContext,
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
 * Matériel d'une sortie — 00_PRODUCT_SPEC §19.3 bis, §19.5 ; migration 0123 ;
 * décisions du 2026-12-03.
 *
 * Une checklist comme le matériel personnel d'une course ; une sortie liée
 * reprend le matériel de sa course sans la modifier. Lisible avec la sortie,
 * modifiable avec le droit de la modifier (`outing.edit`).
 */

const NOW = new Date('2026-05-01T08:00:00.000Z');
const FREE_OUTING = 'eeeeeeee-0000-4000-8000-000000000001';
const LINKED_OUTING = 'eeeeeeee-0000-4000-8000-000000000002';
const OTHER_OUTING = 'eeeeeeee-0000-4000-8000-000000000003';
const LIB_CAP = 'eeeeeeee-0000-4000-8000-0000000000c1';
const LIB_GANTS = 'eeeeeeee-0000-4000-8000-0000000000c2';
const ITEM_0 = 'eeeeeeee-0000-4000-8000-100000000000';

function outing(id: string, linkedParticipantRaceId: string | null): OutingRecord {
  return {
    id,
    name: 'Reco',
    status: 'planned',
    linkedParticipantRaceId,
    plannedDate: null,
    plannedStartAt: null,
    timezone: 'Europe/Paris',
    plannedDurationSeconds: 7200,
    distanceKm: 18,
    elevationGainM: 900,
    elevationLossM: 900,
    manualConditions: { hot: false, cold: false, night: false },
    createdAt: NOW.toISOString(),
  };
}

function equipmentFact(label: string, requirement: string): PublishedRaceFactRecord {
  return {
    factId: `fact-${label}`,
    raceId: PUBLIC_RACE,
    category: 'equipment',
    factKey: `equipment.${label}`,
    versionId: `v-${label}`,
    versionNumber: 1,
    valueText: label,
    valueNumber: null,
    unit: null,
    valueJson: { requirement, condition: null, detail: null },
    trustLevel: 'official',
    publishedAt: '2026-04-01T00:00:00Z',
    source: null,
  };
}

/**
 * Le Race Pass de la course, et la sortie liée créée avec lui : sa création a
 * consommé le quota (04 §33), elle est l'une des deux incluses (§36).
 */
function racePassWithItsOuting(state: EntitlementState, participantRaceId: string) {
  const entitlement = grantEntitlement(state, {
    kind: 'race_pass',
    userId: RUNNER_A,
    participantRaceId,
  });
  state.usage.push({
    userId: RUNNER_A,
    entitlementId: entitlement.id,
    capability: 'outing.create_linked',
    participantRaceId,
    outingId: LINKED_OUTING,
    usageKey: `linked-outing:${LINKED_OUTING}`,
    occurredAt: '2026-09-01T08:00:00.000Z',
  });
}

function setup(options: { userId?: string } = {}) {
  const userId = options.userId ?? RUNNER_A;
  const participation = participationBaseState();
  const race = seedParticipation(participation, { userId: RUNNER_A, status: 'active' });
  const state = entitlementBaseState(participation);

  // Les sorties de A ; la RLS ne les rend qu'à lui.
  const outings = new Map([
    [FREE_OUTING, outing(FREE_OUTING, null)],
    [LINKED_OUTING, outing(LINKED_OUTING, race.id)],
  ]);
  const items = new Map<string, OutingEquipmentRecord[]>([
    [FREE_OUTING, []],
    [LINKED_OUTING, [{ id: ITEM_0, label: 'Frontale', ready: true }]],
  ]);
  let sequence = 0;
  const library: UserEquipmentItemRecord[] = [
    { id: LIB_CAP, label: 'Casquette', category: 'clothing', tags: [] },
    { id: LIB_GANTS, label: 'Gants', category: 'clothing', tags: [] },
  ];
  const savedToLibrary: string[] = [];
  const raceRows: ParticipantEquipmentRecord[] = [
    { id: 'pe-1', raceFactId: null, customLabel: 'Bâtons', origin: 'personal', ready: true },
    {
      id: 'pe-2',
      raceFactId: 'fact-Frontale',
      customLabel: null,
      origin: 'official_requirement',
      ready: true,
    },
  ];
  const facts = [
    equipmentFact('Couverture de survie', 'recommended'),
    equipmentFact('Frontale', 'mandatory'),
    equipmentFact('Veste imperméable', 'mandatory'),
  ];

  const context: OutingEquipmentContext = {
    repositories: {
      ...createFakeEntitlementRepositories(state),
      outings: {
        findById: async (id) => (userId === RUNNER_A ? (outings.get(id) ?? null) : null),
      },
      outingEquipment: {
        list: async (id) => items.get(id) ?? [],
        add: async (id, labels) => {
          const list = items.get(id) ?? [];
          let added = 0;
          for (const label of labels) {
            if (list.some((item) => item.label.toLowerCase() === label.toLowerCase())) continue;
            sequence += 1;
            list.push({
              id: `eeeeeeee-0000-4000-8000-1${String(sequence).padStart(11, '0')}`,
              label,
              ready: false,
            });
            added += 1;
          }
          items.set(id, list);
          return added;
        },
        setReady: async (id, equipmentId, readiness) => {
          items.set(
            id,
            (items.get(id) ?? []).map((item) =>
              item.id === equipmentId ? { ...item, ready: readiness === 'ready' } : item,
            ),
          );
        },
        remove: async (id, equipmentId) => {
          items.set(
            id,
            (items.get(id) ?? []).filter((item) => item.id !== equipmentId),
          );
        },
      },
      library: {
        listEquipment: async (owner) => (owner === userId ? library : []),
        addEquipment: async (_owner, entries) => {
          savedToLibrary.push(...entries.map((entry) => entry.label));
        },
        updateEquipment: async () => undefined,
        removeEquipment: async () => undefined,
      },
      preparation: {
        listEquipment: async (participantRaceId) =>
          participantRaceId === race.id && userId === RUNNER_A ? raceRows : [],
      },
      publishedFacts: {
        listPublishedByRace: async (raceId) => (raceId === race.raceId ? facts : []),
      },
    },
    actor: { userId },
    now: () => NOW,
  };

  return { context, state, race, items, savedToLibrary, raceRows };
}

async function failure(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return 'aucune';
  } catch (error) {
    if (error instanceof EntitlementError) return 'droit';
    if (error instanceof DomainError) return error.code;
    return `autre:${String(error)}`;
  }
}

const labels = (list: readonly OutingEquipmentRecord[] | undefined) =>
  (list ?? []).map((item) => `${item.label}${item.ready ? ' ✓' : ''}`);

describe('Matériel d’une sortie — lecture', () => {
  it('se lit sans droit d’écrire : la checklist, « Mon matériel » absent, la course liée', async () => {
    const { context } = setup();

    const view = await getOutingEquipment(context, { outingId: LINKED_OUTING });

    expect(view.canEdit).toBe(false);
    expect(view.items.map((item) => item.label)).toEqual(['Frontale']);
    expect({ ready: view.ready, total: view.total }).toEqual({ ready: 1, total: 1 });
    expect(view.fromLibrary.map((item) => item.label)).toEqual(['Casquette', 'Gants']);
    expect(view.savesToLibrary).toBe(false);
    // Veste et couverture (organisation), bâtons (le sien) ; la frontale est déjà là.
    expect(view.fromRace).toEqual({ participantRaceId: expect.any(String), missing: 3 });
  });

  it('une sortie libre n’a rien à reprendre', async () => {
    const { context } = setup();
    expect((await getOutingEquipment(context, { outingId: FREE_OUTING })).fromRace).toBeNull();
  });

  it('la sortie d’un autre est introuvable', async () => {
    const { context } = setup({ userId: RUNNER_B });
    expect(await failure(getOutingEquipment(context, { outingId: LINKED_OUTING }))).toBe(
      'not_found',
    );
  });
});

describe('Matériel d’une sortie — modifier', () => {
  it('sans droit de modifier la sortie, rien ne s’écrit', async () => {
    const { context, items } = setup();

    const attempts = [
      () => addOutingEquipment(context, { outingId: LINKED_OUTING, label: 'Gants' }),
      () =>
        setOutingEquipmentReady(context, {
          outingId: LINKED_OUTING,
          equipmentId: ITEM_0,
          ready: false,
        }),
      () => removeOutingEquipment(context, { outingId: LINKED_OUTING, equipmentId: ITEM_0 }),
      () => addOutingEquipmentFromLibrary(context, { outingId: LINKED_OUTING, itemIds: [LIB_CAP] }),
      () => copyRaceEquipmentToOuting(context, { outingId: LINKED_OUTING }),
    ];
    for (const attempt of attempts) expect(await failure(attempt())).toBe('droit');
    expect(labels(items.get(LINKED_OUTING))).toEqual(['Frontale ✓']);
  });

  it('le Race Pass de la course ouvre sa sortie liée, pas une sortie libre', async () => {
    const { context, state, race, items } = setup();
    racePassWithItsOuting(state, race.id);

    expect(await addOutingEquipment(context, { outingId: LINKED_OUTING, label: '  Gants ' })).toBe(
      true,
    );
    expect(
      await failure(addOutingEquipment(context, { outingId: FREE_OUTING, label: 'Gants' })),
    ).toBe('droit');
    expect(labels(items.get(LINKED_OUTING))).toEqual(['Frontale ✓', 'Gants']);
  });

  it('§36 — le Race Pass n’ouvre pas une sortie liée hors de ses deux incluses', async () => {
    const { context, state, race, items } = setup();
    grantEntitlement(state, { kind: 'race_pass', userId: RUNNER_A, participantRaceId: race.id });

    expect(
      await failure(addOutingEquipment(context, { outingId: LINKED_OUTING, label: 'Gants' })),
    ).toBe('droit');
    expect((await getOutingEquipment(context, { outingId: LINKED_OUTING })).canEdit).toBe(false);
    expect(labels(items.get(LINKED_OUTING))).toEqual(['Frontale ✓']);
  });

  it('avec le Pass Saison : ajouter, cocher, retirer, et garder la pièce dans « Mon matériel »', async () => {
    const { context, state, items, savedToLibrary } = setup();
    grantEntitlement(state, { kind: 'plus', userId: RUNNER_A });

    expect((await getOutingEquipment(context, { outingId: FREE_OUTING })).savesToLibrary).toBe(
      true,
    );
    await addOutingEquipment(context, { outingId: FREE_OUTING, label: 'Lunettes' });
    await addOutingEquipment(context, {
      outingId: FREE_OUTING,
      label: 'Crème solaire',
      saveToLibrary: false,
    });
    expect(await addOutingEquipment(context, { outingId: FREE_OUTING, label: 'lunettes' })).toBe(
      false,
    );
    const [lunettes] = items.get(FREE_OUTING) ?? [];
    await setOutingEquipmentReady(context, {
      outingId: FREE_OUTING,
      equipmentId: lunettes?.id ?? '',
      ready: true,
    });
    expect(labels(items.get(FREE_OUTING))).toEqual(['Lunettes ✓', 'Crème solaire']);
    expect(savedToLibrary).toEqual(['Lunettes', 'lunettes']);

    await removeOutingEquipment(context, {
      outingId: FREE_OUTING,
      equipmentId: lunettes?.id ?? '',
    });
    expect(labels(items.get(FREE_OUTING))).toEqual(['Crème solaire']);
  });

  it('ajoute d’un clic des pièces de « Mon matériel », jamais celles d’un autre', async () => {
    const { context, state, items } = setup();
    grantEntitlement(state, { kind: 'plus', userId: RUNNER_A });

    const added = await addOutingEquipmentFromLibrary(context, {
      outingId: FREE_OUTING,
      itemIds: [LIB_CAP, 'eeeeeeee-0000-4000-8000-0000000000ff'],
    });

    expect(added).toBe(1);
    expect(labels(items.get(FREE_OUTING))).toEqual(['Casquette']);
    const view = await getOutingEquipment(context, { outingId: FREE_OUTING });
    expect(view.fromLibrary.map((item) => item.label)).toEqual(['Gants']);
  });
});

describe('Matériel d’une sortie — reprendre celui de la course (§19.5)', () => {
  it('reprend l’organisation puis le sien, décochés, sans les pièces déjà là, sans toucher la course', async () => {
    const { context, state, race, items, raceRows } = setup();
    racePassWithItsOuting(state, race.id);
    const before = JSON.stringify(raceRows);

    expect(await copyRaceEquipmentToOuting(context, { outingId: LINKED_OUTING })).toBe(3);
    expect(labels(items.get(LINKED_OUTING))).toEqual([
      'Frontale ✓',
      'Veste imperméable',
      'Couverture de survie',
      'Bâtons',
    ]);
    expect(JSON.stringify(raceRows)).toBe(before);

    // Un second geste n'ajoute rien ; il n'y a plus rien à reprendre.
    expect(await copyRaceEquipmentToOuting(context, { outingId: LINKED_OUTING })).toBe(0);
    expect((await getOutingEquipment(context, { outingId: LINKED_OUTING })).fromRace?.missing).toBe(
      0,
    );
  });

  it('une sortie libre n’a pas de course à reprendre', async () => {
    const { context, state } = setup();
    grantEntitlement(state, { kind: 'plus', userId: RUNNER_A });
    expect(await failure(copyRaceEquipmentToOuting(context, { outingId: FREE_OUTING }))).toBe(
      'invalid_state',
    );
  });

  it('refuse une sortie inconnue', async () => {
    const { context, state } = setup();
    grantEntitlement(state, { kind: 'plus', userId: RUNNER_A });
    expect(await failure(copyRaceEquipmentToOuting(context, { outingId: OTHER_OUTING }))).toBe(
      'not_found',
    );
  });
});
