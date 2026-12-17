import type { ProvenValue } from '@pluka/domain';
import type { ReactNode } from 'react';

/*
 * La phrase source d'une valeur proposée par la lecture du site —
 * SOURCES_EXTRACTION §11.2. Partagée par la fiche à valider et l'ajout
 * d'une épreuve proposée sur la page de l'événement.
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

/** Un champ et, s'il vient de la proposition, sa phrase. */
export function Proved({
  proof,
  children,
}: {
  readonly proof: ProvenValue<unknown> | null | undefined;
  readonly children: ReactNode;
}) {
  return (
    <div className="ad-proved">
      {children}
      <Proof proof={proof} />
    </div>
  );
}
