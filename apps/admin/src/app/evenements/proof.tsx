'use client';

import type { CheckedField, ProvenValue } from '@pluka/domain';
import { useState, type ReactNode } from 'react';

import { AdminIcon } from '@/components/admin-icon';
import { LEVEL, NOTE, type ShownLevel } from '@/lib/verification';

/*
 * La phrase source d'une valeur proposée par la lecture du site, et son
 * niveau de vérification — SOURCES_EXTRACTION §11.2 (décision du 2026-12-22).
 * Partagée par la fiche à valider et l'ajout d'une épreuve proposée sur la
 * page de l'événement.
 */

/** La phrase du site qui prouve une valeur, sous son champ. */
export function Proof({ proof }: { readonly proof: ProvenValue<unknown> | null | undefined }) {
  if (proof == null) return null;
  let host = proof.url;
  try {
    host = new URL(proof.url).hostname.replace(/^www\./, '');
  } catch {
    // Adresse illisible : on l'affiche telle quelle.
  }
  return (
    <p className="ad-proof">
      « {proof.quote} » —{' '}
      <a href={proof.url} target="_blank" rel="noreferrer noopener">
        {host}
      </a>
    </p>
  );
}

/** Le niveau seul, dans une ligne : libellé et icône, jamais la couleur seule. */
export function CheckChip({ level }: { readonly level: ShownLevel }) {
  const shown = LEVEL[level];
  return (
    <span className={`ad-chip ad-chip-${shown.tone} ad-check-chip`}>
      <AdminIcon name={shown.icon} size={14} />
      {shown.label}
    </span>
  );
}

/** Le niveau d'une valeur, avec ses raisons — jamais la couleur seule. */
export function CheckBadge({
  level,
  notes = [],
}: {
  readonly level: ShownLevel;
  readonly notes?: readonly CheckedField<unknown>['notes'][number][];
}) {
  const reasons = level === 'edited' ? [] : notes.map((note) => NOTE[note]);
  return (
    <p className="ad-check">
      <CheckChip level={level} />
      {reasons.length === 0 ? null : (
        <span className="ad-check-reasons">{reasons.join(' · ')}</span>
      )}
    </p>
  );
}

/**
 * Un champ et, s'il vient de la lecture du site, sa phrase et son niveau.
 * Une saisie le fait passer « Modifiée à la main ». `data-check` porte le
 * niveau affiché, et `data-check-label` le nom du champ : le récapitulatif
 * de la fiche les relit pour dire ce qui reste à regarder.
 */
export function Proved({
  proof,
  check,
  label,
  children,
}: {
  readonly proof?: ProvenValue<unknown> | null | undefined;
  readonly check?: CheckedField<unknown> | undefined;
  /** « Épreuve 2 · Heure de départ » : ce que le récapitulatif nomme. */
  readonly label?: string;
  readonly children: ReactNode;
}) {
  const [edited, setEdited] = useState(false);
  const shown: ShownLevel | null =
    check === undefined || check.level === 'absent' ? null : edited ? 'edited' : check.level;
  const quote = check?.proof ?? proof;

  return (
    <div
      className="ad-proved"
      data-check={shown ?? undefined}
      data-check-label={shown === null ? undefined : label}
      onInput={shown === null ? undefined : () => setEdited(true)}
    >
      {children}
      {shown === null ? null : <CheckBadge level={shown} notes={check?.notes ?? []} />}
      {edited ? null : <Proof proof={quote} />}
    </div>
  );
}
