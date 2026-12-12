'use client';

import type { FactCandidateReviewRecord } from '@pluka/db';
import {
  Badge,
  DataValue,
  Divider,
  MicroLabel,
  SourceDrawer,
  StatusBadge,
  TrustBadge,
} from '@pluka/ui';
import { equipmentValueOf } from '@pluka/domain';
import { useActionState, useState } from 'react';

import { decideCandidateAction, publishCandidateAction, type ActionState } from '@/app/actions';
import { EquipmentFields, type EquipmentDraft } from '@/app/courses/[raceId]/equipment-forms';
import { REQUIREMENT_OPTIONS } from '@/app/courses/[raceId]/equipment-requirements';
import { factCategoryLabel } from '@/components/admin-status';

const INITIAL: ActionState = {};

/**
 * Liste de revue — SOURCES_EXTRACTION §30, Design System §86 et §185.
 *
 * Chaque candidat porte sa valeur, sa provenance et, quand il en existe une,
 * la valeur publiée en regard. Les actions sont des formulaires : un refus du
 * domaine revient dans l'état de l'action, à côté du candidat concerné.
 *
 * Rien ici ne juge d'une autorité. Les deux niveaux de confiance sont
 * proposés, et §32 est tranché par le domaine : un réviseur qui n'est pas
 * membre de l'organisation reçoit un refus explicite plutôt qu'un bouton
 * absent — il apprend ce qui lui manque au lieu de se demander pourquoi
 * l'écran est vide.
 */

/** §185 : un état se lit, il ne se devine pas à la couleur. */
const STATUS_LABEL: Readonly<Record<string, string>> = {
  detected: 'Détecté',
  needs_review: 'À revoir',
  conflict: 'Contradiction',
};

const STATUS_TONE: Readonly<Record<string, 'neutral' | 'warning' | 'error'>> = {
  detected: 'neutral',
  needs_review: 'warning',
  conflict: 'error',
};

const ORIGIN_LABEL: Readonly<Record<string, string>> = {
  deterministic: 'Lecture déterministe',
  ai: 'Proposition d’un modèle',
};

const REQUIREMENT_LABEL: Readonly<Record<string, string>> = Object.fromEntries(
  REQUIREMENT_OPTIONS.map((option) => [option.value, option.label]),
);

/** « Gants · Conditionnel — si température < 5 °C » : un matériel se lit avec son exigence (§82). */
function equipmentLine(
  label: string | null,
  valueJson: Readonly<Record<string, unknown>> | null,
): string {
  const value = equipmentValueOf(valueJson);
  const requirement =
    value.requirement === null
      ? 'exigence non précisée'
      : `${REQUIREMENT_LABEL[value.requirement] ?? value.requirement}${
          value.condition === null ? '' : ` — ${value.condition}`
        }`;

  return [label ?? '—', requirement, value.detail].filter((part) => part !== null).join(' · ');
}

function equipmentDraftOf(candidate: FactCandidateReviewRecord): EquipmentDraft {
  const value = equipmentValueOf(candidate.valueJson);
  return { label: candidate.valueText ?? '', ...value };
}

function valueLine(
  valueText: string | null,
  valueNumber: number | null,
  unit: string | null,
): string {
  if (valueText !== null) return valueText;
  if (valueNumber !== null) return unit === null ? String(valueNumber) : `${valueNumber} ${unit}`;

  return '—';
}

function proposedValue(candidate: FactCandidateReviewRecord): string {
  if (candidate.category === 'equipment') {
    return equipmentLine(candidate.valueText, candidate.valueJson);
  }
  return valueLine(candidate.valueText, candidate.valueNumber, candidate.unit);
}

/** La valeur publiée en regard : un fait chiffré n'a pas de texte (0148). */
function publishedValue(candidate: FactCandidateReviewRecord): string {
  if (candidate.category === 'equipment') {
    return equipmentLine(candidate.publishedValueText, candidate.publishedValueJson);
  }
  return valueLine(
    candidate.publishedValueText,
    candidate.publishedValueNumber,
    candidate.publishedUnit,
  );
}

/**
 * Le locator, tel que le parseur l'a écrit — §20.
 *
 * Sa forme dépend du format : une page pour un PDF, un sélecteur et des index
 * de cellule pour du HTML. L'écran ne lui impose donc aucune structure et
 * affiche ce qu'il contient : figer une liste de clés ici rendrait invisible
 * la provenance d'un format qu'on n'a pas encore rencontré.
 */
function LocatorRows({ locator }: { readonly locator: Readonly<Record<string, unknown>> }) {
  const entries = Object.entries(locator);

  if (entries.length === 0) return null;

  return (
    <div className="pk-source-row">
      <MicroLabel>Locator</MicroLabel>
      <span className="pk-source-row-value">
        {entries.map(([key, value]) => `${key} : ${String(value)}`).join(' · ')}
      </span>
    </div>
  );
}

/**
 * Les champs d'un candidat « Matériel » — 0046. Préremplis de ce que
 * l'extraction a lu ; la proposition voyage en champs cachés pour que publier
 * tel quel reste « publier », et corriger reste « corriger » (§31).
 */
function EquipmentCandidateFields({
  candidate,
  errors,
}: {
  readonly candidate: FactCandidateReviewRecord;
  readonly errors: Readonly<Record<string, string>>;
}) {
  const draft = equipmentDraftOf(candidate);

  return (
    <>
      <input type="hidden" name="kind" value="equipment" />
      <input type="hidden" name="original.label" value={draft.label} />
      <input type="hidden" name="original.requirement" value={draft.requirement ?? ''} />
      <input type="hidden" name="original.condition" value={draft.condition ?? ''} />
      <input type="hidden" name="original.detail" value={draft.detail ?? ''} />
      <EquipmentFields
        prefix={`candidate-${candidate.candidateId}`}
        errors={errors}
        initial={draft}
        allowUnstated
      />
    </>
  );
}

function CandidateCard({
  raceId,
  candidate,
}: {
  readonly raceId: string;
  readonly candidate: FactCandidateReviewRecord;
}) {
  const [publishState, publish, publishing] = useActionState(publishCandidateAction, INITIAL);
  const [decideState, decide, deciding] = useActionState(decideCandidateAction, INITIAL);
  // Remplacer une valeur publiée se confirme en deux temps (§38) : rien n'est choisi d'office.
  const [confirmingConflict, setConfirmingConflict] = useState(false);

  const conflicting = candidate.status === 'conflict';
  const equipment = candidate.category === 'equipment';
  const error = publishState.error ?? decideState.error;

  return (
    <li
      style={{
        listStyle: 'none',
        padding: 'var(--space-5) 0',
        borderTop: '1px solid var(--pk-hairline)',
      }}
    >
      <div
        style={{
          display: 'flex',
          gap: 'var(--space-3)',
          alignItems: 'center',
          flexWrap: 'wrap',
          marginBottom: 'var(--space-3)',
        }}
      >
        <StatusBadge tone={STATUS_TONE[candidate.status] ?? 'neutral'}>
          {STATUS_LABEL[candidate.status] ?? candidate.status}
        </StatusBadge>
        <Badge tone="neutral">{factCategoryLabel(candidate.category)}</Badge>
        {candidate.origin === null ? null : (
          <Badge tone="neutral">{ORIGIN_LABEL[candidate.origin] ?? candidate.origin}</Badge>
        )}
        <code className="pk-label" style={{ marginLeft: 'auto' }}>
          {candidate.factKey}
        </code>
      </div>

      {/* Valeur proposée, et valeur publiée en regard quand elle existe (§30). */}
      <div style={{ display: 'flex', gap: 'var(--space-10)', flexWrap: 'wrap' }}>
        <DataValue label="Valeur proposée" value={proposedValue(candidate)} emphasis="strong" />

        {candidate.publishedValueText === null && candidate.publishedValueNumber === null ? (
          <DataValue label="Fact courant" value="aucun" />
        ) : (
          <span style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
            <DataValue label="Fact courant" value={publishedValue(candidate)} />
            {candidate.publishedTrustLevel === null ? null : (
              <TrustBadge level={candidate.publishedTrustLevel} />
            )}
          </span>
        )}

        {candidate.confidenceLabel === null ? null : (
          <DataValue label="Confiance annoncée" value={candidate.confidenceLabel} />
        )}
      </div>

      {candidate.notes === null ? null : (
        <p
          className="pk-body"
          style={{ color: 'var(--pk-text-muted)', marginTop: 'var(--space-2)' }}
        >
          {candidate.notes}
        </p>
      )}

      {/* §86 : la source est à un geste, jamais étalée sur l'écran principal. */}
      <div style={{ marginTop: 'var(--space-2)' }}>
        <SourceDrawer
          {...(candidate.sourceType === null ? {} : { type: candidate.sourceType })}
          {...(candidate.sourceTitle === null ? {} : { title: candidate.sourceTitle })}
          {...(candidate.organizationName === null
            ? {}
            : { organization: candidate.organizationName })}
          {...(candidate.sectionPath.length === 0
            ? {}
            : { sectionLabel: candidate.sectionPath.join(' › ') })}
          {...(candidate.pageNumber === null ? {} : { pageLabel: String(candidate.pageNumber) })}
          {...(candidate.excerpt === null ? {} : { excerpt: candidate.excerpt })}
          {...(candidate.snapshotRetrievedAt === null
            ? {}
            : { date: candidate.snapshotRetrievedAt })}
          {...(candidate.sourceUrl === null ? {} : { href: candidate.sourceUrl })}
        >
          {/*
           * L'adresse de la preuve — §20 : « snapshot_id, block_id ou
           * chunk_id ». C'est ce qui permet de remonter d'une valeur affichée
           * jusqu'à sa position exacte dans le document capturé.
           */}
          {candidate.snapshotId === null ? null : (
            <div className="pk-source-row">
              <MicroLabel>Snapshot</MicroLabel>
              <span className="pk-source-row-value">
                {candidate.snapshotId}
                {candidate.snapshotContentHash === null
                  ? null
                  : ` · empreinte ${candidate.snapshotContentHash.slice(0, 12)}…`}
              </span>
            </div>
          )}

          {candidate.blockIndex === null ? null : (
            <div className="pk-source-row">
              <MicroLabel>Block</MicroLabel>
              <span className="pk-source-row-value">
                n° {candidate.blockIndex}
                {candidate.chunkIndex === null ? null : ` · chunk n° ${candidate.chunkIndex}`}
              </span>
            </div>
          )}

          <LocatorRows locator={candidate.locator} />

          {candidate.blockContent === null ||
          candidate.blockContent === candidate.excerpt ? null : (
            <div className="pk-source-row">
              <MicroLabel>Block complet</MicroLabel>
              <span className="pk-source-row-value">{candidate.blockContent}</span>
            </div>
          )}

          {candidate.provider === null ? null : (
            <div className="pk-source-row">
              <MicroLabel>Extraction</MicroLabel>
              <span className="pk-source-row-value">
                {candidate.provider}
                {candidate.model === null ? null : ` · ${candidate.model}`}
              </span>
            </div>
          )}
        </SourceDrawer>
      </div>

      {conflicting ? (
        <p
          className="pk-body"
          style={{ color: 'var(--pk-text-muted)', marginTop: 'var(--space-3)' }}
        >
          Cette proposition contredit la valeur publiée. Publier demande de le confirmer
          explicitement : la valeur existante ne sera pas écrasée, elle sera remplacée par une
          nouvelle version.
        </p>
      ) : null}

      {error === undefined ? null : (
        <p role="alert" className="pk-body" style={{ color: 'var(--pk-error-signal)' }}>
          {error}
        </p>
      )}

      <div
        style={{
          display: 'flex',
          gap: 'var(--space-6)',
          flexWrap: 'wrap',
          marginTop: 'var(--space-4)',
        }}
      >
        <form action={publish} style={{ display: 'grid', gap: 'var(--space-2)' }}>
          <input type="hidden" name="raceId" value={raceId} />
          <input type="hidden" name="candidateId" value={candidate.candidateId} />

          <label className="pk-label" htmlFor={`trust-${candidate.candidateId}`}>
            Niveau de confiance
          </label>
          <select
            id={`trust-${candidate.candidateId}`}
            name="trustLevel"
            className="pk-input"
            defaultValue="pluka_validated"
          >
            {/*
              « Validée PLUKA » d'abord : c'est ce que la console publie le plus
              souvent, et le seul niveau d'un admin PLUKA qui n'est pas membre
              de l'organisation (§32). « Officielle » reste au choix d'un
              éditeur de l'organisation ; le domaine tranche.
            */}
            <option value="pluka_validated">Validée PLUKA</option>
            <option value="official">Officielle — réservé à un éditeur de l’organisation</option>
          </select>

          {equipment ? (
            <EquipmentCandidateFields
              candidate={candidate}
              errors={publishState.fieldErrors ?? {}}
            />
          ) : (
            <>
              {/*
              La valeur arrive préremplie de la proposition, et chaque part en est
              modifiable : texte, nombre, unité. Les valeurs d'origine voyagent à
              côté — l'action ne transmet une correction que si quelque chose a
              changé, pour que la base n'enregistre pas « corrigé » ce qui ne
              l'a pas été (§31).
            */}
              <input type="hidden" name="original.valueText" value={candidate.valueText ?? ''} />
              <input
                type="hidden"
                name="original.valueNumber"
                value={candidate.valueNumber === null ? '' : String(candidate.valueNumber)}
              />
              <input type="hidden" name="original.unit" value={candidate.unit ?? ''} />

              <label className="pk-label" htmlFor={`value-${candidate.candidateId}`}>
                Valeur publiée
              </label>
              <textarea
                id={`value-${candidate.candidateId}`}
                name="valueText"
                className="pk-input"
                rows={2}
                defaultValue={candidate.valueText ?? ''}
              />
              <div style={{ display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }}>
                <span style={{ display: 'grid', gap: 'var(--space-1)' }}>
                  <label className="pk-label" htmlFor={`number-${candidate.candidateId}`}>
                    Nombre
                  </label>
                  <input
                    id={`number-${candidate.candidateId}`}
                    name="valueNumber"
                    className="pk-input"
                    inputMode="decimal"
                    defaultValue={
                      candidate.valueNumber === null ? '' : String(candidate.valueNumber)
                    }
                  />
                </span>
                <span style={{ display: 'grid', gap: 'var(--space-1)' }}>
                  <label className="pk-label" htmlFor={`unit-${candidate.candidateId}`}>
                    Unité
                  </label>
                  <input
                    id={`unit-${candidate.candidateId}`}
                    name="unit"
                    className="pk-input"
                    defaultValue={candidate.unit ?? ''}
                  />
                </span>
              </div>
            </>
          )}

          <label className="pk-label" htmlFor={`note-publish-${candidate.candidateId}`}>
            Note de revue
          </label>
          <input
            id={`note-publish-${candidate.candidateId}`}
            name="note"
            className="pk-input"
            defaultValue=""
          />

          {!conflicting ? (
            <button
              type="submit"
              className="pk-btn pk-button-primary"
              disabled={publishing}
              style={{ minHeight: '44px' }}
            >
              Accepter et publier
            </button>
          ) : !confirmingConflict ? (
            <button
              type="button"
              className="pk-btn pk-button-primary"
              style={{ minHeight: '44px' }}
              onClick={() => setConfirmingConflict(true)}
            >
              Résoudre et publier
            </button>
          ) : (
            <>
              <input type="hidden" name="resolveConflict" value="on" />
              <p className="pk-body" style={{ margin: 0 }}>
                La valeur publiée sera remplacée par celle-ci.
              </p>
              <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
                <button
                  type="submit"
                  className="pk-btn pk-button-primary"
                  disabled={publishing}
                  style={{ minHeight: '44px' }}
                >
                  Confirmer le remplacement
                </button>
                <button
                  type="button"
                  className="pk-btn pk-button-secondary"
                  disabled={publishing}
                  style={{ minHeight: '44px' }}
                  onClick={() => setConfirmingConflict(false)}
                >
                  Annuler
                </button>
              </div>
            </>
          )}
        </form>

        <form action={decide} style={{ display: 'grid', gap: 'var(--space-2)', alignSelf: 'end' }}>
          <input type="hidden" name="raceId" value={raceId} />
          <input type="hidden" name="candidateId" value={candidate.candidateId} />

          <label className="pk-label" htmlFor={`note-reject-${candidate.candidateId}`}>
            Motif (facultatif)
          </label>
          <input
            id={`note-reject-${candidate.candidateId}`}
            name="note"
            className="pk-input"
            defaultValue=""
          />

          {/* §31 : les trois décisions qui ne publient rien. Le bouton porte la décision. */}
          <div style={{ display: 'flex', gap: 'var(--space-2)', flexWrap: 'wrap' }}>
            <button
              type="submit"
              name="decision"
              value="reject"
              className="pk-btn pk-button-secondary"
              disabled={deciding}
              style={{ minHeight: '44px' }}
            >
              Supprimer la proposition
            </button>
            <button
              type="submit"
              name="decision"
              value="mark_duplicate"
              className="pk-btn pk-button-secondary"
              disabled={deciding}
              style={{ minHeight: '44px' }}
            >
              Doublon
            </button>
            {candidate.status === 'needs_review' ? null : (
              <button
                type="submit"
                name="decision"
                value="needs_review"
                className="pk-btn pk-button-secondary"
                disabled={deciding}
                style={{ minHeight: '44px' }}
              >
                À revoir plus tard
              </button>
            )}
          </div>
        </form>
      </div>
    </li>
  );
}

export function CandidateReviewList({
  raceId,
  candidates,
}: {
  readonly raceId: string;
  readonly candidates: readonly FactCandidateReviewRecord[];
}) {
  if (candidates.length === 0) {
    return (
      <p className="pk-body" style={{ color: 'var(--pk-text-muted)' }}>
        Aucun candidat en attente de revue pour cette épreuve.
      </p>
    );
  }

  return (
    <>
      <h2 className="pk-h2" style={{ marginBottom: 'var(--space-2)' }}>
        {candidates.length} proposition{candidates.length > 1 ? 's' : ''}
      </h2>
      <Divider />
      <ul style={{ margin: 0, padding: 0 }}>
        {candidates.map((candidate) => (
          <CandidateCard key={candidate.candidateId} raceId={raceId} candidate={candidate} />
        ))}
      </ul>
    </>
  );
}
