import Link from 'next/link';

import {
  OFFICIAL_CHANGES_ANCHOR,
  officialChangeSentence,
  type OfficialChangeLine,
} from '@/lib/official-changes';

/**
 * « Une information officielle a changé », en tête du Plan — 00 §17.4, §35.
 *
 * Le Plan n'est jamais modifié à la place du coureur (SOURCES_EXTRACTION §46) :
 * l'alerte dit ce qui a changé et l'envoie dans La course, où il en prend
 * connaissance. Elle tombe d'elle-même une fois le changement consulté.
 */
export function OfficialChangeNotice({
  participantRaceId,
  lines,
}: {
  readonly participantRaceId: string;
  readonly lines: readonly OfficialChangeLine[];
}) {
  const title =
    lines.length === 1
      ? 'Une information officielle a changé'
      : `${String(lines.length)} informations officielles ont changé`;

  return (
    <section className="rp-start-alert" role="status" aria-labelledby="official-notice-title">
      <h2 id="official-notice-title" className="pk-label">
        {title}
      </h2>
      <ul className="rp-course-alert-list">
        {lines.map((line) => (
          <li key={line.id}>{officialChangeSentence(line)}</li>
        ))}
      </ul>
      <p className="rp-hint">
        Rien n’a été modifié dans ton Plan : vérifie qu’il tient toujours compte de ces
        informations.
      </p>
      <div className="rp-start-alert-actions">
        <Link
          className="pk-btn pk-button-secondary"
          href={`/courses/${participantRaceId}/course#${OFFICIAL_CHANGES_ANCHOR}`}
        >
          Voir les changements
        </Link>
      </div>
    </section>
  );
}
