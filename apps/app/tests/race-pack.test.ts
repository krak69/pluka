import type { PublishedRaceFactRecord } from '@pluka/db';
import type {
  AssistanceOverview,
  BagsOverview,
  EquipmentChecklist,
  PlanOverview,
  PlanPointView,
} from '@pluka/domain';
import { describe, expect, it } from 'vitest';

import type { MilestoneLine, TimelineNutrition } from '@/lib/nutrition-format';
import {
  racePackAssistance,
  racePackBags,
  racePackEquipment,
  racePackFacts,
  racePackGeneratedAt,
  racePackPlanRows,
} from '@/lib/race-pack';

/**
 * Race Pack imprimable — 00_PRODUCT_SPEC §40 ; 01_ARCHITECTURE §26.1 ;
 * 06_DESIGN_SYSTEM §156 ; décisions du 2026-12-07.
 */

const START = '2027-06-20T04:00:00Z';

function point(
  id: string,
  name: string,
  distanceKm: number,
  elapsed: number,
  extra: Partial<PlanPointView> = {},
): PlanPointView {
  const at = new Date(Date.parse(START) + elapsed * 1000).toISOString();
  return {
    raceWaypointId: id,
    name,
    waypointType: 'aid_station',
    sortOrder: distanceKm,
    distanceKm,
    altitudeM: null,
    gainFromStartM: null,
    plannedElapsedSeconds: elapsed,
    plannedArrivalAt: at,
    stopDurationSeconds: 0,
    plannedDepartureElapsedSeconds: elapsed,
    plannedDepartureAt: at,
    isLocked: false,
    lockedElapsedSeconds: null,
    incomingSegment: null,
    ...extra,
  };
}

const OVERVIEW: PlanOverview = {
  racePlanId: 'plan',
  version: 3,
  engineVersion: 'plan-v1',
  startAt: START,
  timezone: 'Europe/Paris',
  targetDurationSeconds: 36_000,
  initialTargetDurationSeconds: 36_000,
  finishElapsedSeconds: 36_000,
  driftSeconds: 0,
  points: [
    point('start', 'Départ', 0, 0, { waypointType: 'start', gainFromStartM: 0 }),
    point('col', 'Col des Aiguilles', 21.4, 14_400, {
      gainFromStartM: 1850,
      stopDurationSeconds: 300,
    }),
    // 26 h 10 après le départ : le lendemain, l'heure seule ne suffirait pas.
    point('finish', 'Arrivée', 80, 94_200, { waypointType: 'finish' }),
  ],
  profile: [],
  profileIsAnchored: true,
  cutoffs: [
    {
      raceCutoffId: 'c1',
      raceWaypointId: 'col',
      waypointName: 'Col des Aiguilles',
      cutoffAt: '2027-06-20T09:30:00Z',
      marginSeconds: 1_500,
      status: 'watch',
    },
  ],
  tightestCutoff: null,
};

function line(km: string, items: readonly string[]): MilestoneLine {
  return {
    key: km,
    anchor: km,
    pointId: null,
    official: false,
    clock: '07:00',
    km,
    name: 'Prise',
    reason: 'En montée',
    need: '',
    items,
    editable: true,
    customized: false,
    current: [],
    conditions: [],
  };
}

const NUTRITION: TimelineNutrition = {
  intakes: { col: [line('km 10,0', ['1 × Gel 25']), line('km 15,0', [])] },
  aid: { col: { ...line('km 21,4', ['2 × Barre']), official: true, pointId: 'col' } },
  sections: {},
  supplies: { col: { assistants: ['Claire'], bagName: 'Drop bag · Col des Aiguilles' } },
};

describe('racePackPlanRows', () => {
  it('reprend chaque point du Plan, son passage, son arrêt et sa barrière', () => {
    const rows = racePackPlanRows(OVERVIEW, null);

    expect(rows.map((row) => row.name)).toEqual(['Départ', 'Col des Aiguilles', 'Arrivée']);
    expect(rows[1]).toMatchObject({
      km: '21,4',
      gain: `${new Intl.NumberFormat('fr-FR').format(1850)} m`,
      clock: '10:00',
      elapsed: '04:00',
      stop: '5 min',
      cutoff: { clock: '11:30', margin: '+00:25', tight: true },
      nutrition: [],
      supplies: [],
    });
    // Un D+ non mesuré reste inconnu, jamais estimé.
    expect(rows[2]?.gain).toBeNull();
    expect(rows[0]?.stop).toBeNull();
  });

  it('lit un ultra de plus de 24 h au temps écoulé, sans repasser à zéro', () => {
    const finish = racePackPlanRows(OVERVIEW, null)[2];

    expect(finish).toMatchObject({ clock: '08:10', elapsed: '26:10' });
  });

  it('range sous chaque point les prises depuis le précédent, puis le ravitaillement', () => {
    const col = racePackPlanRows(OVERVIEW, NUTRITION)[1];

    expect(col?.nutrition).toEqual(['km 10,0 · 1 × Gel 25', 'Ici · 2 × Barre']);
    expect(col?.supplies).toEqual(['Assistance : Claire', 'Drop bag · Col des Aiguilles']);
  });
});

function fact(
  category: PublishedRaceFactRecord['category'],
  valueText: string | null,
  extra: Partial<PublishedRaceFactRecord> = {},
): PublishedRaceFactRecord {
  return {
    factId: `${category}-${valueText ?? 'x'}`,
    raceId: 'race',
    category,
    factKey: category,
    versionId: 'v',
    versionNumber: 1,
    valueText,
    valueNumber: null,
    unit: null,
    valueJson: null,
    trustLevel: 'official',
    publishedAt: null,
    source: null,
    ...extra,
  };
}

describe('racePackFacts', () => {
  it('garde le départ, la sécurité, l’abandon et les contacts, dans cet ordre', () => {
    const groups = racePackFacts([
      fact('contact', 'PC course : 06 00 00 00 00'),
      fact('transport', 'Navette à 4 h'),
      fact('safety', 'Couverture de survie vérifiée au départ'),
      fact('start', 'Sas ouvert à 5 h 30'),
      fact('withdrawal', null, { valueNumber: 3, unit: 'points de rapatriement' }),
      fact('safety', null, { valueJson: { detail: true } }),
    ]);

    expect(groups).toEqual([
      { key: 'start', title: 'Départ', lines: ['Sas ouvert à 5 h 30'] },
      { key: 'safety', title: 'Sécurité', lines: ['Couverture de survie vérifiée au départ'] },
      { key: 'withdrawal', title: 'Abandon', lines: ['3 points de rapatriement'] },
      {
        key: 'contact',
        title: 'Contacts de l’organisation',
        lines: ['PC course : 06 00 00 00 00'],
      },
    ]);
  });
});

describe('racePackEquipment', () => {
  it('dit l’exigence du matériel officiel telle que la source la donne, puis le personnel', () => {
    const checklist: EquipmentChecklist = {
      official: [
        {
          raceFactId: 'f1',
          label: 'Veste imperméable',
          requirement: 'mandatory',
          condition: null,
          detail: null,
          ready: true,
        },
        {
          raceFactId: 'f2',
          label: 'Gants',
          requirement: 'conditional',
          condition: 'si froid annoncé',
          detail: null,
          ready: false,
        },
        {
          raceFactId: 'f3',
          label: 'Bâtons',
          requirement: null,
          condition: null,
          detail: null,
          ready: false,
        },
      ],
      personal: [{ id: 'p1', label: 'Crème anti-frottement', ready: false }],
      mandatory: { ready: 1, total: 1 },
      canEditPersonal: true,
      fromLibrary: [],
      savesToLibrary: false,
    };

    expect(racePackEquipment(checklist)).toEqual([
      { key: 'f1', label: 'Veste imperméable', requirement: 'Obligatoire', ready: true },
      { key: 'f2', label: 'Gants', requirement: 'Conditionnel — si froid annoncé', ready: false },
      { key: 'f3', label: 'Bâtons', requirement: 'Exigence non précisée', ready: false },
      { key: 'p1', label: 'Crème anti-frottement', requirement: null, ready: false },
    ]);
  });
});

describe('racePackBags', () => {
  it('liste le contenu de chaque sac, puis ce que la Nutrition y range', () => {
    const overview: BagsOverview = {
      bags: [
        {
          id: 'b1',
          bagType: 'drop_bag',
          name: 'Drop bag · Col',
          point: { id: 'col', name: 'Col des Aiguilles', distanceKm: 21.4 },
          pointIssue: null,
          items: [
            { id: 'i1', label: 'Chaussettes', quantity: 1, checked: true },
            { id: 'i2', label: 'Piles', quantity: 2, checked: false },
          ],
          checkedCount: 1,
          ready: false,
          picks: [],
          nutrition: [
            {
              productId: 'g',
              name: 'Gel 25',
              unit: 'serving',
              quantity: 3,
              inFlasks: 0,
              reserve: 0,
            },
          ],
          templates: [],
        },
      ],
      ready: { ready: 0, total: 1 },
      suggestions: [],
      dismissedCount: 0,
      officialNotes: [],
      dropBagPoints: [],
      assistancePoints: [],
      canEdit: true,
      canSaveTemplates: false,
    };

    const [bag] = racePackBags(overview);

    expect(bag?.where).toBe('km 21,4 · Col des Aiguilles');
    expect(bag?.items.map((item) => [item.label, item.ready])).toEqual([
      ['Chaussettes', true],
      ['2 × Piles', false],
      [expect.stringContaining('Gel 25'), false],
    ]);
  });
});

describe('racePackAssistance', () => {
  it('donne chaque rendez-vous avec sa fenêtre de passage, ses consignes et ce qu’il faut donner', () => {
    const overview: AssistanceOverview = {
      status: 'enabled',
      timezone: 'Europe/Paris',
      hasPlan: true,
      canEdit: true,
      canShare: true,
      points: [],
      people: [
        {
          id: 'a1',
          firstName: 'Claire',
          lastName: null,
          phone: '06 11 22 33 44',
          link: null,
          rendezvous: [
            {
              id: 'r1',
              point: { id: 'col', name: 'Col des Aiguilles', distanceKm: 21.4 },
              pointIssue: null,
              passage: {
                at: '2027-06-20T08:00:00Z',
                windowStart: '2027-06-20T07:42:00Z',
                windowEnd: '2027-06-20T08:18:00Z',
              },
              instructions: 'Parking en bas du télésiège',
              items: [{ id: 'x', label: 'Frontale' }],
              nutrition: [],
              nutritionSend: {
                status: 'none',
                sentAt: null,
                sentLabels: [],
                labels: ['2 × Barre'],
              },
            },
            {
              id: 'r2',
              point: null,
              pointIssue: 'removed',
              passage: null,
              instructions: null,
              items: [],
              nutrition: [],
              nutritionSend: { status: 'none', sentAt: null, sentLabels: [], labels: [] },
            },
          ],
        },
      ],
    };

    expect(racePackAssistance(overview)).toEqual([
      {
        key: 'a1',
        name: 'Claire',
        phone: '06 11 22 33 44',
        meetings: [
          {
            key: 'r1',
            where: 'km 21,4 · Col des Aiguilles',
            when: 'vers 10:00 (entre 09:42 et 10:18)',
            instructions: 'Parking en bas du télésiège',
            items: ['Frontale', '2 × Barre'],
          },
          {
            key: 'r2',
            where: 'Point retiré du parcours',
            when: null,
            instructions: null,
            items: [],
          },
        ],
      },
    ]);
  });
});

describe('racePackGeneratedAt', () => {
  it('date la copie à l’heure du terrain de la course (06 §156)', () => {
    expect(racePackGeneratedAt(new Date('2027-06-18T16:40:00Z'), 'Europe/Paris')).toBe(
      'Race Pack produit le 18 juin à 18:40',
    );
  });
});
