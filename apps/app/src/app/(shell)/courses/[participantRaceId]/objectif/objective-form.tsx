'use client';

import { Button } from '@pluka/ui';
import Link from 'next/link';
import { useActionState, type ReactNode } from 'react';

import { generatePlanAction, type ActionState } from '@/app/actions';
import { setObjectiveAction } from '@/app/profile-actions';
import { TargetInput, type RaceFigures } from '@/components/target-input';

const INITIAL: ActionState = {};

/** Secondes → `HH:MM`. */
function toClock(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);

  return `${String(hours)}:${String(minutes).padStart(2, '0')}`;
}

/**
 * Saisie de l'objectif.
 *
 * Deux actions derrière un même champ, selon qu'un Plan existe : la génération
 * initiale le crée, `changePlanTarget` le recale. PLAN_ENGINE §22.3 note que la
 * génération initiale « utilise de fait rebalance_to_target » — le mode n'est
 * donc pas offert, il n'y a rien à choisir.
 *
 * Sous le champ, ce que l'objectif saisi demande sur l'épreuve : allure,
 * vitesse, allure à l'effort (00_PRODUCT_SPEC §9.1). Une lecture, pas un
 * conseil.
 *
 * Le refus s'affiche sous le bouton. §45 : « la sécurité ne doit jamais être un
 * bouton masqué côté UI seulement » — l'édition d'objectif demande un Race Pass
 * (04_ENTITLEMENTS §6), le bouton reste, et le domaine répond pourquoi.
 */
export function ObjectiveForm({
  participantRaceId,
  currentTargetSeconds,
  hasPlan,
  canChangeTarget,
  race,
  repere,
}: {
  readonly participantRaceId: string;
  readonly currentTargetSeconds: number | null;
  readonly hasPlan: boolean;
  /** Le droit de recaler l'objectif plus tard : Race Pass, Pass Saison ou accès inclus. */
  readonly canChangeTarget: boolean;
  readonly race: RaceFigures | null;
  /** « Estime-le pour moi », hors du formulaire : une plage ne part jamais sans être reprise. */
  readonly repere?: ReactNode;
}) {
  const [state, submit] = useActionState(
    hasPlan ? setObjectiveAction : generatePlanAction,
    INITIAL,
  );

  return (
    <section className="rn-panel rp-panel" aria-labelledby="rp-title">
      <header className="rn-panel-head">
        <div className="rn-panel-heading">
          <p className="rn-eyebrow">{hasPlan ? 'Changer d’objectif' : 'Premier objectif'}</p>
          <h2 id="rp-title" className="rn-panel-title">
            Quel chrono prépares-tu ?
          </h2>
          <p className="rn-panel-sub">
            {hasPlan
              ? 'Ton plan est recalculé pour finir sur ce chrono. Tes arrêts et tes passages verrouillés sont conservés.'
              : canChangeTarget
                ? 'PLUKA construit un premier plan, que tu pourras ajuster point par point ensuite.'
                : 'PLUKA construit un premier plan sur ce chrono. Avec l’accès gratuit, cet objectif ne se change plus ensuite : prends le temps de le choisir.'}
          </p>
        </div>
      </header>

      {hasPlan && !canChangeTarget ? (
        <p className="pk-body rp-notice">
          Changer d’objectif demande le Race Pass sur cette course : avec l’accès gratuit, le
          premier objectif reste celui de ton Plan.{' '}
          <Link href="/offre" className="pk-link">
            Voir ce que le Race Pass débloque
          </Link>
        </p>
      ) : null}

      <form action={submit} className="rp-form">
        <input type="hidden" name="participantRaceId" value={participantRaceId} />

        <TargetInput
          id="objective-target"
          label="Objectif"
          hint="Format HH:MM, arrêts compris."
          placeholder="12:30"
          defaultValue={currentTargetSeconds === null ? '' : toClock(currentTargetSeconds)}
          race={race}
          {...(state.error === undefined ? {} : { error: state.error })}
        />

        <div className="rp-form-actions">
          <Button type="submit" variant="primary">
            {hasPlan ? 'Recaler mon plan' : 'Créer mon plan'}
          </Button>
        </div>
      </form>

      {repere === undefined ? null : <div className="rn-panel-foot">{repere}</div>}
    </section>
  );
}
