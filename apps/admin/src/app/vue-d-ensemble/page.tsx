import { redirect } from 'next/navigation';

/**
 * `/vue-d-ensemble` — l'ancienne adresse de la Vue d'ensemble.
 *
 * Tranché le 2026-12-08 (05_ROUTES_FLOWS §12.5) : comme dans le prototype,
 * l'administration s'ouvre sur la Vue d'ensemble, à `/` ; la liste des
 * événements est à `/evenements`. Un lien gardé de l'ancienne adresse ne casse
 * pas.
 */
export default function OverviewRedirect() {
  redirect('/');
}
