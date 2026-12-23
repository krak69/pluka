'use client';

import Link from 'next/link';
import { useId, useState } from 'react';

import { matchesSearch } from '@/lib/race-search';

/**
 * Liste des courses avec recherche. La liste complète est rendue côté
 * serveur : sans JavaScript, tout est visible et le champ ne sert à rien de
 * plus. Le filtre tient dans le navigateur, sans requête.
 */

export type FinderEvent = {
  readonly slug: string;
  readonly name: string;
  readonly href: string;
  readonly when: string;
  readonly place: string | null;
  readonly fictional: boolean;
  readonly haystack: string;
  readonly formats: readonly {
    readonly slug: string;
    readonly name: string;
    readonly href: string;
    readonly figures: string;
  }[];
};

export function CourseFinder({ events }: { readonly events: readonly FinderEvent[] }) {
  const [query, setQuery] = useState('');
  const inputId = useId();
  const shown = events.filter((event) => matchesSearch(event.haystack, query));

  return (
    <div className="rp-finder">
      <label htmlFor={inputId} className="rp-finder-label">
        Chercher une course
      </label>
      <input
        id={inputId}
        type="search"
        className="pk-input rp-finder-input"
        placeholder="Nom de la course, lieu…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        autoComplete="off"
      />
      <p className="rp-finder-count" role="status">
        {shown.length === events.length
          ? `${String(events.length)} événement${events.length > 1 ? 's' : ''}`
          : `${String(shown.length)} sur ${String(events.length)}`}
      </p>

      {shown.length === 0 ? (
        <p className="rp-missing">
          Aucune course ne correspond. Ta course manque ? <Link href="/contact">Dis-le nous</Link> :
          c’est ce qui nous aide à choisir les prochaines.
        </p>
      ) : (
        <ul className="rp-events">
          {shown.map((event) => (
            <li key={event.slug} className="rp-event">
              <h2 className="rp-event-name">
                <Link href={event.href}>{event.name}</Link>
                {event.fictional ? <span className="rp-edition"> · course fictive</span> : null}
              </h2>
              <p className="rp-format-figures">
                {event.when}
                {event.place === null ? '' : ` · ${event.place}`}
              </p>
              <ul className="rp-event-formats">
                {event.formats.map((format) => (
                  <li key={format.slug}>
                    <Link href={format.href}>{format.name}</Link>
                    {format.figures === '' ? null : (
                      <span className="rp-edition"> {format.figures}</span>
                    )}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
