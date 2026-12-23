import type { RaceOutingTest } from '@pluka/domain';

/**
 * « Tester ma stratégie » — 00_PRODUCT_SPEC §19.5 ; prototype,
 * `startStrategyTest`, `prepSortie*`, `homeTestStrategy` ; décisions du
 * 2026-12-03. Ce qu'en disent la Préparation, la Nutrition et l'Accueil de la
 * course, et où ils mènent : le formulaire de sortie, déjà lié à la course.
 */

export function strategyTestHref(participantRaceId: string): string {
  return `/sorties?nouvelle&course=${encodeURIComponent(participantRaceId)}`;
}

/** Une sortie test se prépare maintenant : les boutons de la Nutrition et de l'Accueil. */
export function strategyTestOpen(test: RaceOutingTest | null): test is RaceOutingTest {
  return test !== null && !test.past && test.access === 'open';
}

export interface StrategyTestBand {
  /** Les sorties incluses utilisées, quand elles se comptent : « 1 / 2 ». */
  readonly badge: string | null;
  readonly text: string;
  readonly action: {
    readonly label: string;
    readonly href: string;
    /** Préparer la sortie est l'action de la bande ; une offre reste secondaire. */
    readonly primary: boolean;
  };
}

/**
 * La bande « Sorties de préparation » de la Préparation. Rien une fois la
 * course partie : il n'y a plus de stratégie à tester avant elle.
 */
export function strategyTestBand(test: RaceOutingTest): StrategyTestBand | null {
  if (test.past) return null;
  const quota = test.quota;
  const badge = quota === null ? null : `${String(quota.used)} / ${String(quota.max)}`;

  switch (test.access) {
    case 'open': {
      const text =
        quota === null
          ? 'Teste ta stratégie nutrition et ton matériel sur une sortie longue, avant le jour J.'
          : `Teste ta stratégie et ton matériel avant le jour J. Il te reste ${String(
              quota.remaining,
            )} sortie${quota.remaining > 1 ? 's incluses' : ' incluse'}.`;
      return {
        badge,
        text,
        action: {
          label: 'Préparer une sortie test',
          href: strategyTestHref(test.participantRaceId),
          primary: true,
        },
      };
    }
    case 'quota_exceeded':
      return {
        badge,
        text: `Tes ${String(quota?.max ?? 2)} sorties incluses sont utilisées. Pass Saison les rend illimitées.`,
        action: { label: 'Découvrir le Pass Saison', href: '/offre', primary: false },
      };
    case 'locked':
      return {
        badge: null,
        text: 'Teste ta stratégie nutrition et ton matériel sur une sortie longue : deux sorties sont incluses avec le Race Pass.',
        action: {
          label: 'Découvrir Race Pass',
          href: `/offre?course=${encodeURIComponent(test.participantRaceId)}`,
          primary: false,
        },
      };
  }
}

/** Les cibles reprises par la sortie : « 75 g de glucides/h · 550 ml/h · 500 mg de sodium/h ». */
export function strategyTargetsLine(targets: NonNullable<RaceOutingTest['targets']>): string {
  const number = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
  return [
    `${number.format(targets.carbsGPerHour)} g de glucides/h`,
    `${number.format(targets.hydrationMlPerHour)} ml/h`,
    `${number.format(targets.sodiumMgPerHour)} mg de sodium/h`,
  ].join(' · ');
}
