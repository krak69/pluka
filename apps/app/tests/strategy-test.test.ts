import type { RaceOutingTest } from '@pluka/domain';
import { describe, expect, it } from 'vitest';

import {
  strategyTargetsLine,
  strategyTestBand,
  strategyTestHref,
  strategyTestOpen,
} from '@/lib/strategy-test';

/**
 * « Tester ma stratégie » — 00_PRODUCT_SPEC §19.5 ; prototype `prepSortie*` ;
 * décisions du 2026-12-03 : la Préparation, la Nutrition et l'Accueil de la
 * course mènent au formulaire de sortie, déjà lié à elle.
 */

const PR = '8a30dd9f-7ea9-4e46-911c-89a2f8012e36';
const HREF = `/sorties?nouvelle&course=${PR}`;

function test(patch: Partial<RaceOutingTest> = {}): RaceOutingTest {
  return {
    participantRaceId: PR,
    raceName: 'Les 9 clochers',
    past: false,
    access: 'open',
    quota: { max: 2, used: 1, remaining: 1 },
    targets: { carbsGPerHour: 75, hydrationMlPerHour: 550, sodiumMgPerHour: 500 },
    ...patch,
  };
}

describe('Tester ma stratégie — la bande « Sorties de préparation »', () => {
  it('mène au formulaire de sortie, la course déjà choisie', () => {
    expect(strategyTestHref(PR)).toBe(HREF);
  });

  it('Race Pass : ce qu’il reste des sorties incluses, et « Préparer une sortie test »', () => {
    expect(strategyTestBand(test())).toEqual({
      badge: '1 / 2',
      text: 'Teste ta stratégie et ton matériel avant le jour J. Il te reste 1 sortie incluse.',
      action: { label: 'Préparer une sortie test', href: HREF, primary: true },
    });
    expect(strategyTestBand(test({ quota: { max: 2, used: 0, remaining: 2 } }))?.text).toContain(
      'Il te reste 2 sorties incluses.',
    );
  });

  it('Pass Saison : rien ne se compte', () => {
    expect(strategyTestBand(test({ quota: null }))).toMatchObject({
      badge: null,
      action: { href: HREF, primary: true },
    });
  });

  it('sorties incluses utilisées, ou sans droit : l’offre, en second', () => {
    expect(
      strategyTestBand(
        test({ access: 'quota_exceeded', quota: { max: 2, used: 2, remaining: 0 } }),
      ),
    ).toEqual({
      badge: '2 / 2',
      text: 'Tes 2 sorties incluses sont utilisées. Pass Saison les rend illimitées.',
      action: { label: 'Découvrir le Pass Saison', href: '/offre', primary: false },
    });
    expect(strategyTestBand(test({ access: 'locked', quota: null }))).toMatchObject({
      badge: null,
      action: { label: 'Découvrir Race Pass', href: `/offre?course=${PR}`, primary: false },
    });
  });

  it('la course partie, plus de bande', () => {
    expect(strategyTestBand(test({ past: true }))).toBeNull();
  });
});

describe('Tester ma stratégie — les boutons de la Nutrition et de l’Accueil', () => {
  it('seulement quand une sortie test se prépare maintenant', () => {
    expect(strategyTestOpen(test())).toBe(true);
    expect(strategyTestOpen(test({ quota: null }))).toBe(true);
    expect(strategyTestOpen(test({ access: 'quota_exceeded' }))).toBe(false);
    expect(strategyTestOpen(test({ access: 'locked' }))).toBe(false);
    expect(strategyTestOpen(test({ past: true }))).toBe(false);
    expect(strategyTestOpen(null)).toBe(false);
  });

  it('les cibles reprises par la sortie', () => {
    expect(
      strategyTargetsLine({ carbsGPerHour: 72.5, hydrationMlPerHour: 550, sodiumMgPerHour: 1200 }),
    ).toBe('72,5 g de glucides/h · 550 ml/h · 1 200 mg de sodium/h');
  });
});
