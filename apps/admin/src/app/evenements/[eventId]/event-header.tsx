import Link from 'next/link';

/**
 * L'en-tête commun des onglets d'un événement — Matériel, Documents,
 * Participants : le retour à la liste, le nom de l'événement, l'édition
 * affichée et le passage d'une édition à l'autre sans quitter l'onglet.
 *
 * Le titre reste le nom de l'événement ; l'onglet courant dit la section.
 */
export function EventHeader({
  eventName,
  sub,
  editions,
  currentEditionId,
  latestEditionId,
  path,
}: {
  readonly eventName: string;
  /** « Édition 2027 · 3 épreuves », ou ce que l'onglet a de plus utile à dire. */
  readonly sub: string;
  readonly editions: readonly { readonly id: string; readonly year: number }[];
  readonly currentEditionId: string;
  readonly latestEditionId: string | null;
  /** Le chemin de l'onglet, sans paramètre : `/evenements/<id>/materiel`. */
  readonly path: string;
}) {
  return (
    <>
      <Link href="/evenements" className="pk-link">
        Événements
      </Link>

      <header className="ad-event-head">
        <h1 className="ad-event-name">{eventName}</h1>
        <p className="ad-event-sub">{sub}</p>
        {editions.length > 1 ? (
          <ul className="ad-event-pills" aria-label="Édition affichée">
            {editions.map((candidate) => (
              <li key={candidate.id}>
                <Link
                  href={candidate.id === latestEditionId ? path : `${path}?edition=${candidate.id}`}
                  className="ad-event-pill"
                  aria-current={candidate.id === currentEditionId ? 'page' : undefined}
                >
                  {candidate.year}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
      </header>
    </>
  );
}
