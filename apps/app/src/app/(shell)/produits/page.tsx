import { redirect } from 'next/navigation';

/**
 * « Mes produits nutrition » n'a qu'une page : l'onglet de la bibliothèque
 * (décision du 2026-12-03, 05_ROUTES_FLOWS §5.1). L'ancienne adresse y mène.
 */
export default function ProductsPage() {
  redirect('/bibliotheque/produits');
}
