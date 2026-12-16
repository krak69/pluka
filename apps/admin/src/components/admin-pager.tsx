import Link from 'next/link';

import { AdminIcon } from '@/components/admin-icon';

/**
 * Pagination d'une liste de la console : page précédente, numéro, page
 * suivante. Chaque page est une adresse (`?page=N`), comme les onglets
 * (§1.2 de `05_ROUTES_FLOWS.md`) : on peut l'envoyer ou y revenir.
 *
 * La lecture ne compte pas le total : elle demande une ligne de trop pour
 * savoir si une page suit. D'où « page N » sans « sur M ».
 */
export function AdminPager({
  page,
  hasNextPage,
  hrefFor,
  label,
}: {
  readonly page: number;
  readonly hasNextPage: boolean;
  readonly hrefFor: (page: number) => string;
  readonly label: string;
}) {
  if (page <= 1 && !hasNextPage) return null;

  return (
    <nav className="ad-pager" aria-label={label}>
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className="pk-btn pk-button-secondary" rel="prev">
          <AdminIcon name="ArrowLeft" size={16} />
          Page précédente
        </Link>
      ) : (
        <span />
      )}
      <span className="ad-pager-current" aria-current="page">
        Page {page}
      </span>
      {hasNextPage ? (
        <Link href={hrefFor(page + 1)} className="pk-btn pk-button-secondary" rel="next">
          Page suivante
          <AdminIcon name="ArrowRight" size={16} />
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

/** `?page=` lu dans l'adresse : un entier ≥ 1, sinon la première page. */
export function pageParam(raw: string | readonly string[] | undefined): number {
  const value = typeof raw === 'string' ? Number.parseInt(raw, 10) : Number.NaN;
  return Number.isInteger(value) && value >= 1 && value <= 10_000 ? value : 1;
}
