import type {
  ConditionsPointRecord,
  ConditionsRunRecord,
  OutingPointRecord,
  OutingRecord,
} from '@pluka/db';
import { describe, expect, it } from 'vitest';

import {
  DomainError,
  getOutingConditions,
  requestOutingConditionsRefresh,
  type OutingConditionsContext,
} from '../src/index.js';
import {
  createFakeEntitlementRepositories,
  entitlementBaseState,
  grantBeta,
  grantEntitlement,
} from './fixtures/entitlement-repositories.js';
import {
  participationBaseState,
  RUNNER_A,
  RUNNER_B,
  seedParticipation,
} from './fixtures/participation-repositories.js';

/**
 * Conditions d'une sortie — WEATHER_CONDITIONS §6, §12, §16, §103 ;
 * 00_PRODUCT_SPEC §19.4 ; 04_ENTITLEMENTS §36 à §38 ; W04 à W06.
 * Départ samedi 12 septembre 2026, 08:00 à Paris ; nous sommes le jeudi 10.
 */

const NOW = new Date('2026-09-10T08:00:00.000Z');
const START = '2026-09-12T06:00:00.000Z';
const FREE_OUTING = 'eeeeeeee-0000-4000-8000-000000000011';
const LINKED_OUTING = 'eeeeeeee-0000-4000-8000-000000000012';
/** Une troisième sortie liée, créée sous le Pass Saison : elle n'a pas consommé le quota. */
const EXTRA_OUTING = 'eeeeeeee-0000-4000-8000-000000000013';
const DEPART = 'eeeeeeee-0000-4000-8000-0000000000d1';
const EAU = 'eeeeeeee-0000-4000-8000-0000000000d2';
const ARRIVEE = 'eeeeeeee-0000-4000-8000-0000000000d3';

function outing(id: string, linkedParticipantRaceId: string | null): OutingRecord {
  return {
    id,
    name: 'Boucle du plateau',
    status: 'planned',
    linkedParticipantRaceId,
    plannedDate: '2026-09-12',
    plannedStartAt: START,
    timezone: 'Europe/Paris',
    plannedDurationSeconds: 7200,
    distanceKm: 18,
    elevationGainM: 600,
    elevationLossM: 600,
    manualConditions: { hot: false, cold: false, night: false },
    createdAt: '2026-09-01T08:00:00.000Z',
  };
}

function waypoint(
  id: string,
  name: string,
  distanceKm: number,
  elapsed: number | null,
  sortOrder: number,
): OutingPointRecord {
  return {
    id,
    name,
    pointType: sortOrder === 0 ? 'start' : name === 'Arrivée' ? 'finish' : 'water',
    distanceKm,
    latitude: 45.9 + distanceKm / 100,
    longitude: 6.1,
    altitudeM: 800,
    plannedElapsedSeconds: elapsed,
    plannedArrivalAt: null,
    sortOrder,
  };
}

const WAYPOINTS = [
  waypoint(DEPART, 'Départ', 0, 0, 0),
  waypoint(EAU, 'Point d’eau', 9, 3600, 1),
  waypoint(ARRIVEE, 'Arrivée', 18, 7200, 2),
];

function forecastPoint(
  pointKey: string,
  distanceKm: number,
  plannedDatetime: string,
  outingWaypointId: string | null,
): ConditionsPointRecord {
  return {
    pointKey,
    raceWaypointId: null,
    outingWaypointId,
    distanceKm,
    elapsedSeconds: (Date.parse(plannedDatetime) - Date.parse(START)) / 1000,
    routeAltitudeM: 800,
    plannedDatetime,
    temperatureC: 9,
    apparentTemperatureC: 7,
    precipitationProbabilityPct: 20,
    precipitationAmountMm: 0,
    windSpeedKmh: 12,
    windGustKmh: 30,
    windDirectionDeg: 270,
    weatherCode: 'cloudy',
    fetchedAt: '2026-09-10T07:00:00.000Z',
  };
}

/** Le run calculé pour la sortie telle qu'elle est : ses trois points et un sur la trace. */
const FORECAST = [
  forecastPoint(`wp-${DEPART}`, 0, '2026-09-12T06:00:00.000Z', DEPART),
  forecastPoint('weather-mid-seg-01-01', 4.5, '2026-09-12T06:30:00.000Z', null),
  forecastPoint(`wp-${EAU}`, 9, '2026-09-12T07:00:00.000Z', EAU),
  forecastPoint(`wp-${ARRIVEE}`, 18, '2026-09-12T08:00:00.000Z', ARRIVEE),
];

function run(patch: Partial<ConditionsRunRecord> = {}): ConditionsRunRecord {
  return {
    id: 'run-1',
    status: 'active',
    completeness: 'complete',
    fetchedAt: '2026-09-10T07:00:00.000Z',
    failureCode: null,
    provider: 'open-meteo',
    ...patch,
  };
}

function setup(options: { userId?: string; runs?: ConditionsRunRecord[] } = {}) {
  const userId = options.userId ?? RUNNER_A;
  const participation = participationBaseState();
  const race = seedParticipation(participation, { userId: RUNNER_A, status: 'active' });
  const state = entitlementBaseState(participation);
  const outings = new Map([
    [FREE_OUTING, outing(FREE_OUTING, null)],
    [LINKED_OUTING, outing(LINKED_OUTING, race.id)],
    [EXTRA_OUTING, outing(EXTRA_OUTING, race.id)],
  ]);
  let waypoints: OutingPointRecord[] = [...WAYPOINTS];
  const runs = options.runs ?? [run()];
  const requested: string[] = [];

  const context: OutingConditionsContext = {
    repositories: {
      ...createFakeEntitlementRepositories(state),
      outings: {
        // La RLS ne rend ses sorties qu'à A.
        findById: async (id) => (userId === RUNNER_A ? (outings.get(id) ?? null) : null),
        listPoints: async () => (userId === RUNNER_A ? waypoints : []),
      },
      outingConditions: {
        activeRun: async () => runs.find((entry) => entry.status === 'active') ?? null,
        latestRun: async () =>
          [...runs].sort((left, right) => right.fetchedAt.localeCompare(left.fetchedAt))[0] ?? null,
        listPoints: async () => FORECAST,
        listNights: async () => [],
        requestRefresh: async (outingId) => {
          requested.push(outingId);
          return 'queued';
        },
      },
    },
    actor: { userId },
    now: () => NOW,
  };

  return {
    context,
    requested,
    /** Le Race Pass de la course, et sa sortie liée créée avec lui : elle a consommé le quota. */
    racePass: () => {
      const entitlement = grantEntitlement(state, {
        kind: 'race_pass',
        userId: RUNNER_A,
        participantRaceId: race.id,
      });
      state.usage.push({
        userId: RUNNER_A,
        entitlementId: entitlement.id,
        capability: 'outing.create_linked',
        participantRaceId: race.id,
        outingId: LINKED_OUTING,
        usageKey: `linked-outing:${LINKED_OUTING}`,
        occurredAt: '2026-09-01T08:00:00.000Z',
      });
      return entitlement;
    },
    organizerIncluded: () =>
      grantEntitlement(state, {
        kind: 'organizer_included',
        userId: RUNNER_A,
        participantRaceId: race.id,
        source: 'organization',
        organizationId: 'aaaaaaaa-0000-4000-8000-000000000001',
      }),
    plus: () => grantEntitlement(state, { kind: 'plus', userId: RUNNER_A }),
    beta: () => grantBeta(state, { userId: RUNNER_A, scopeType: 'global' }),
    /** Inscrit la sortie au quota, comme sa création sous ce droit l'aurait fait. */
    includeOuting: (outingId: string) =>
      state.usage.push({
        userId: RUNNER_A,
        entitlementId: state.entitlements[0]?.id ?? 'ent',
        capability: 'outing.create_linked',
        participantRaceId: race.id,
        outingId,
        usageKey: `linked-outing:${outingId}`,
        occurredAt: '2026-09-01T08:00:00.000Z',
      }),
    patchOuting: (id: string, patch: Partial<OutingRecord>) => {
      outings.set(id, { ...(outings.get(id) as OutingRecord), ...patch });
    },
    setWaypoints: (next: OutingPointRecord[]) => {
      waypoints = next;
    },
  };
}

describe('Conditions d’une sortie — les droits (04 §36 à §38)', () => {
  it('sans droit, rien de personnalisé, et rien d’autre n’est demandé', async () => {
    const { context } = setup();

    const view = await getOutingConditions(context, { outingId: LINKED_OUTING });

    expect(view).toMatchObject({
      status: 'not_entitled',
      notIncluded: false,
      forecast: null,
      refreshDue: false,
      opensOn: null,
      horizon: null,
    });
  });

  it('le Race Pass de la course ouvre sa sortie liée : la prévision, nommée par point', async () => {
    const { context, racePass } = setup();
    racePass();

    const view = await getOutingConditions(context, { outingId: LINKED_OUTING });

    expect(view.status).toBe('eligible');
    expect(view.notIncluded).toBe(false);
    expect(view.horizon).toBe('near');
    expect(view.outdated).toBe(false);
    expect(view.refreshDue).toBe(false);
    expect(view.forecast?.points.map((point) => point.label)).toEqual([
      'Départ',
      null,
      'Point d’eau',
      'Arrivée',
    ]);
  });

  it('le Race Pass d’une course ne couvre pas une sortie libre', async () => {
    const { context, racePass } = setup();
    racePass();

    expect((await getOutingConditions(context, { outingId: FREE_OUTING })).status).toBe(
      'not_entitled',
    );
  });

  it('Pass Saison ouvre toutes les sorties', async () => {
    const { context, plus } = setup();
    plus();

    expect((await getOutingConditions(context, { outingId: FREE_OUTING })).status).toBe('eligible');
  });

  it('§36 — le Race Pass n’ouvre que ses deux sorties incluses, pas une sortie liée créée sous le Pass Saison', async () => {
    const { context, racePass, requested } = setup();
    racePass();

    const view = await getOutingConditions(context, { outingId: EXTRA_OUTING });

    expect(view).toMatchObject({
      status: 'not_entitled',
      notIncluded: true,
      forecast: null,
      refreshDue: false,
    });
    await expect(
      requestOutingConditionsRefresh(context, { outingId: EXTRA_OUTING }),
    ).resolves.toEqual({ result: 'unavailable', status: 'not_entitled' });
    expect(requested).toEqual([]);
  });

  it('§38 — le Pass Édition suit la même règle', async () => {
    const { context, organizerIncluded, includeOuting } = setup();
    organizerIncluded();

    expect(await getOutingConditions(context, { outingId: LINKED_OUTING })).toMatchObject({
      status: 'not_entitled',
      notIncluded: true,
    });
    includeOuting(LINKED_OUTING);
    expect((await getOutingConditions(context, { outingId: LINKED_OUTING })).status).toBe(
      'eligible',
    );
  });

  it('Pass Saison et la bêta ouvrent une sortie liée hors quota', async () => {
    const withPlus = setup();
    withPlus.racePass();
    withPlus.plus();
    expect((await getOutingConditions(withPlus.context, { outingId: EXTRA_OUTING })).status).toBe(
      'eligible',
    );

    const withBeta = setup();
    withBeta.beta();
    expect((await getOutingConditions(withBeta.context, { outingId: EXTRA_OUTING })).status).toBe(
      'eligible',
    );
  });

  it('la sortie d’un autre est introuvable', async () => {
    const { context } = setup({ userId: RUNNER_B });

    await expect(getOutingConditions(context, { outingId: LINKED_OUTING })).rejects.toSatisfy(
      (error) => error instanceof DomainError && error.code === 'not_found',
    );
  });
});

describe('Conditions d’une sortie — ce qui manque (§12, W04 à W06)', () => {
  it('W04 — sans date, il manque la date', async () => {
    const { context, plus, patchOuting } = setup();
    plus();
    patchOuting(FREE_OUTING, { plannedDate: null, plannedStartAt: null });

    expect((await getOutingConditions(context, { outingId: FREE_OUTING })).status).toBe(
      'missing_date',
    );
  });

  it('W05 — à J-2 sans heure, il manque l’heure', async () => {
    const { context, plus, patchOuting } = setup();
    plus();
    patchOuting(FREE_OUTING, { plannedStartAt: null });

    expect(await getOutingConditions(context, { outingId: FREE_OUTING })).toMatchObject({
      status: 'missing_time',
      forecast: null,
    });
  });

  it('sans durée, les passages sont inconnus', async () => {
    const { context, plus, patchOuting, setWaypoints } = setup();
    plus();
    patchOuting(FREE_OUTING, { plannedDurationSeconds: null });
    setWaypoints(WAYPOINTS.map((point) => ({ ...point, plannedElapsedSeconds: null })));

    expect((await getOutingConditions(context, { outingId: FREE_OUTING })).status).toBe(
      'missing_duration',
    );
  });

  it('W01 — à J-20, la fenêtre s’ouvre plus tard, sans aucune tendance', async () => {
    const { context, plus, patchOuting } = setup();
    plus();
    patchOuting(FREE_OUTING, {
      plannedDate: '2026-09-30',
      plannedStartAt: '2026-09-30T06:00:00.000Z',
    });

    expect(await getOutingConditions(context, { outingId: FREE_OUTING })).toMatchObject({
      status: 'too_early',
      opensOn: '2026-09-16',
      horizon: null,
      forecast: null,
    });
  });
});

describe('Conditions d’une sortie — une sortie modifiée après sa prévision (§103)', () => {
  it('un départ déplacé : la prévision n’est pas montrée, elle est redemandée', async () => {
    const { context, plus, patchOuting } = setup();
    plus();
    patchOuting(FREE_OUTING, { plannedStartAt: '2026-09-12T07:00:00.000Z' });

    expect(await getOutingConditions(context, { outingId: FREE_OUTING })).toMatchObject({
      status: 'eligible',
      forecast: null,
      outdated: true,
      refreshDue: true,
    });
  });

  it('un point ajouté ou déplacé : de même', async () => {
    const { context, plus, setWaypoints } = setup();
    plus();
    const added = waypoint('eeeeeeee-0000-4000-8000-0000000000d4', 'Sommet', 13, 5400, 2);
    setWaypoints([...WAYPOINTS.slice(0, 2), added, { ...WAYPOINTS[2]!, sortOrder: 3 }]);
    expect((await getOutingConditions(context, { outingId: FREE_OUTING })).outdated).toBe(true);

    setWaypoints([WAYPOINTS[0]!, { ...WAYPOINTS[1]!, distanceKm: 10 }, WAYPOINTS[2]!]);
    expect((await getOutingConditions(context, { outingId: FREE_OUTING })).outdated).toBe(true);
  });

  it('un échec plus récent que la prévision montrée se dit', async () => {
    const { context, plus } = setup({
      runs: [
        run(),
        run({
          id: 'run-2',
          status: 'failed',
          fetchedAt: '2026-09-10T07:30:00.000Z',
          failureCode: 'provider_timeout',
        }),
      ],
    });
    plus();

    expect((await getOutingConditions(context, { outingId: FREE_OUTING })).lastFailureAt).toBe(
      '2026-09-10T07:30:00.000Z',
    );
  });
});

describe('Conditions d’une sortie — redemander une prévision (§31)', () => {
  it('une prévision fraîche qui décrit la sortie n’est pas redemandée', async () => {
    const { context, plus, requested } = setup();
    plus();

    expect(await requestOutingConditionsRefresh(context, { outingId: FREE_OUTING })).toEqual({
      result: 'fresh',
    });
    expect(requested).toEqual([]);
  });

  it('une prévision vieillie, absente ou dépassée par la sortie est redemandée', async () => {
    for (const [runs, patch] of [
      [[run({ fetchedAt: '2026-09-09T20:00:00.000Z' })], {}],
      [[], {}],
      [[run()], { plannedStartAt: '2026-09-12T07:00:00.000Z' }],
    ] as const) {
      const { context, plus, patchOuting, requested } = setup({ runs: [...runs] });
      plus();
      patchOuting(FREE_OUTING, patch);

      expect(await requestOutingConditionsRefresh(context, { outingId: FREE_OUTING })).toEqual({
        result: 'queued',
      });
      expect(requested).toEqual([FREE_OUTING]);
    }
  });

  it('sans droit ou hors fenêtre, rien n’est demandé', async () => {
    const { context, requested } = setup();

    expect(await requestOutingConditionsRefresh(context, { outingId: LINKED_OUTING })).toEqual({
      result: 'unavailable',
      status: 'not_entitled',
    });
    expect(requested).toEqual([]);
  });
});
