import { z } from 'zod';

import type {
  EntitlementRepositories,
  NutritionRepository,
  ParticipantRaceRepository,
  RaceRepository,
} from '@pluka/db';

import type { Actor } from '../authorization/organization-role.js';
import type { Capability } from '../entitlements/capabilities.js';
import { parseCommand } from '../errors.js';
import { decideLinkedOutingCreation } from './outings.js';

/**
 * « Tester ma stratégie » — 00_PRODUCT_SPEC §19.5 ; prototype,
 * `startStrategyTest`, `prepSortie*`, `homeTestStrategy` ; décisions du
 * 2026-12-03.
 *
 * Depuis la course — sa Préparation, sa Nutrition, l'Accueil —, préparer une
 * sortie déjà liée à elle. Lier la sortie suffit à reprendre la stratégie de
 * la course, adaptée à la durée de la sortie (NUTRITION_ENGINE §70) ; la
 * course, elle, n'est jamais écrite. Cette lecture dit seulement si une sortie
 * test peut être préparée, avec quel quota, et sur quelles cibles.
 */

export interface RaceOutingTestContext {
  readonly repositories: EntitlementRepositories & {
    readonly participantRaces: Pick<ParticipantRaceRepository, 'findById'>;
    readonly races: Pick<RaceRepository, 'findById'>;
    /** La stratégie de la course, lue pour la rappeler — jamais écrite. */
    readonly nutrition: Pick<NutritionRepository, 'findLatest'>;
  };
  readonly actor: Actor;
  readonly now: () => Date;
  readonly disabledCapabilities?: ReadonlySet<Capability>;
}

export interface RaceOutingTest {
  readonly participantRaceId: string;
  readonly raceName: string;
  /** La course a commencé : il n'y a plus de stratégie à tester avant elle. */
  readonly past: boolean;
  /**
   * `open` : une sortie test se prépare ; `quota_exceeded` : les sorties
   * incluses avec la course sont utilisées (Pass Saison les rend illimitées) ;
   * `locked` : sans Race Pass, Pass Édition ni Pass Saison.
   */
  readonly access: 'open' | 'quota_exceeded' | 'locked';
  /** Le quota de la course ; nul quand rien ne se compte (Pass Saison, bêta). */
  readonly quota: {
    readonly max: number;
    readonly used: number;
    readonly remaining: number;
  } | null;
  /** Les cibles de la stratégie Nutrition active de la course ; nulles sans elle. */
  readonly targets: {
    readonly carbsGPerHour: number;
    readonly hydrationMlPerHour: number;
    readonly sodiumMgPerHour: number;
  } | null;
}

const raceQuery = z.object({ participantRaceId: z.uuid() }).strict();

/**
 * Ce que la course permet de tester sur une sortie. Nul pour une participation
 * qui n'est pas celle du coureur, ou plus active : rien à proposer.
 */
export async function getRaceOutingTest(
  context: RaceOutingTestContext,
  input: unknown,
): Promise<RaceOutingTest | null> {
  const { participantRaceId } = parseCommand(raceQuery, input, 'getRaceOutingTest');
  const participation = await context.repositories.participantRaces.findById(participantRaceId);
  // Un membre d'organisation lit les participations de sa course : seule la
  // sienne propose une sortie test.
  if (
    participation === null ||
    participation.userId !== context.actor.userId ||
    participation.status !== 'active'
  ) {
    return null;
  }

  const [race, decision, strategy] = await Promise.all([
    context.repositories.races.findById(participation.raceId),
    decideLinkedOutingCreation(context, participantRaceId),
    context.repositories.nutrition.findLatest(participantRaceId).catch(() => null),
  ]);
  if (race === null) return null;

  return {
    participantRaceId,
    raceName: race.name,
    past: Date.parse(race.startDatetime) <= context.now().getTime(),
    access: decision.allowed
      ? 'open'
      : decision.reason === 'quota_exceeded'
        ? 'quota_exceeded'
        : 'locked',
    quota: decision.limits ?? null,
    targets:
      strategy === null || !strategy.enabled
        ? null
        : {
            carbsGPerHour: strategy.carbsGPerHour,
            hydrationMlPerHour: strategy.hydrationMlPerHour,
            sodiumMgPerHour: strategy.sodiumMgPerHour,
          },
  };
}
