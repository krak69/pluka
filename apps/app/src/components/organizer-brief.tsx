import Link from 'next/link';

import type { BriefPresentation, BriefSectionKey } from '@/lib/organizer-brief';

/**
 * Le corps du Brief — 06_DESIGN_SYSTEM §126 ; AC-BRIEF-02. Ce qu'il faut
 * retenir d'abord, puis une bande par sujet. Le même rendu dans
 * l'organisation, avec la prochaine vérification de chaque sujet, et sur le
 * lien partagé, sans aucun lien vers l'espace organisateur.
 */
export function BriefBody({
  brief,
  nextChecks,
}: {
  readonly brief: BriefPresentation;
  /** Où vérifier chaque sujet ; absent sur le lien partagé. */
  readonly nextChecks?: Partial<Record<BriefSectionKey, { href: string; label: string }>>;
}) {
  return (
    <div className="ob-body">
      {brief.urgent === null ? null : (
        <p className="ob-urgent" role="note">
          {brief.urgent}
        </p>
      )}

      {brief.takeaways.length === 0 ? null : (
        <section className="ob-takeaways" aria-labelledby="ob-takeaways-title">
          <h2 id="ob-takeaways-title" className="pk-label">
            À retenir
          </h2>
          <ol>
            {brief.takeaways.map((line, index) => (
              <li key={line}>
                <span className="ob-index" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span>{line}</span>
              </li>
            ))}
          </ol>
        </section>
      )}

      {brief.sections.map((section) => {
        const next = nextChecks?.[section.key];
        return (
          <section
            key={section.key}
            className="ob-section"
            aria-labelledby={`ob-${section.key}-title`}
          >
            <h2 id={`ob-${section.key}-title`} className="pk-label">
              {section.title}
            </h2>
            <ul>
              {section.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            {next === undefined ? null : (
              <Link href={next.href} className="ob-next">
                {next.label}
              </Link>
            )}
          </section>
        );
      })}
    </div>
  );
}
