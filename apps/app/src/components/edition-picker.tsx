import Link from 'next/link';

/**
 * Le choix de l'édition, partagé par les écrans d'une édition — 05_ROUTES_FLOWS
 * §12.1. Il n'apparaît que s'il y a un choix à faire ; l'année tient dans
 * l'adresse pour se partager par lien.
 */
export function EditionPicker({
  editions,
  currentId,
  hrefOf,
  className = 'st-events',
}: {
  readonly editions: readonly { readonly id: string; readonly year: number }[];
  readonly currentId: string | undefined;
  readonly hrefOf: (year: number) => string;
  readonly className?: string;
}) {
  if (editions.length < 2) return null;
  return (
    <nav aria-label="Éditions" className={className}>
      {editions.map((candidate) => (
        <Link
          key={candidate.id}
          href={hrefOf(candidate.year)}
          aria-current={candidate.id === currentId ? 'page' : undefined}
          className="st-event"
        >
          {candidate.year}
        </Link>
      ))}
    </nav>
  );
}
