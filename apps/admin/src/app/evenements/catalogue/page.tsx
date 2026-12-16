import { getMyStaffRole, listAdminRaceCatalogue } from '@pluka/domain';
import Link from 'next/link';
import { redirect } from 'next/navigation';

import { AdminIcon } from '@/components/admin-icon';
import { AdminEmpty, AdminPageHeader, Chip } from '@/components/admin-page';
import { adminRaceCatalogueContext, redirectOnReadError, staffTeamContext } from '@/lib/admin';
import { requireSession } from '@/lib/session';

import { EventsTabs } from '../tabs';
import { CatalogueImportForm } from './import-form';

/**
 * Catalogue des courses — 00_PRODUCT_SPEC §4.2, migration 0166.
 *
 * Les courses que PLUKA sait nommer sans en avoir la fiche : nom, ville,
 * pays, mois habituel, site. L'import ajoute, ne remplace rien. Le nombre de
 * demandes est un total, sans nom de coureur.
 */
export const metadata = { title: 'Catalogue des courses' };

const MONTHS = [
  'janv.',
  'févr.',
  'mars',
  'avr.',
  'mai',
  'juin',
  'juil.',
  'août',
  'sept.',
  'oct.',
  'nov.',
  'déc.',
] as const;

export default async function RaceCataloguePage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly q?: string }>;
}) {
  const { q } = await searchParams;
  const term = (q ?? '').slice(0, 120);
  const session = await requireSession('/evenements/catalogue');
  const staffRole = await getMyStaffRole(staffTeamContext(session));
  if (staffRole === 'support') redirect('/refuse');

  const entries = await listAdminRaceCatalogue(adminRaceCatalogueContext(session), {
    query: term,
  }).catch(redirectOnReadError);

  return (
    <main className="ad-page">
      <AdminPageHeader
        title="Événements"
        lede="Le catalogue nomme les courses que PLUKA connaît sans en avoir encore la fiche. Un coureur qui en choisit une la demande ; la fiche se prépare et se valide ici, comme les autres."
      />
      <EventsTabs current="/evenements/catalogue" staffRole={staffRole} />

      <section className="ad-catalogue-section" aria-labelledby="catalogue-import">
        <h2 id="catalogue-import" className="pk-h3">
          Importer une liste
        </h2>
        <CatalogueImportForm />
      </section>

      <section className="ad-catalogue-section" aria-labelledby="catalogue-list">
        <h2 id="catalogue-list" className="pk-h3">
          {entries.length === 0
            ? 'Courses du catalogue'
            : `Courses du catalogue · ${String(entries.length)}`}
        </h2>

        <form method="get" className="ad-search ad-bank-search" role="search">
          <label htmlFor="catalogue-search" className="ad-visually-hidden">
            Rechercher une course
          </label>
          <AdminIcon name="MagnifyingGlass" size={17} />
          <input
            id="catalogue-search"
            name="q"
            type="search"
            className="pk-input"
            placeholder="Rechercher une course (accents et tirets ignorés)…"
            defaultValue={term}
          />
        </form>

        {entries.length === 0 ? (
          <AdminEmpty
            icon="CalendarDots"
            title={term === '' ? 'Catalogue vide.' : 'Aucune correspondance.'}
          >
            <p>
              {term === ''
                ? 'Importe une première liste avec le formulaire ci-dessus.'
                : `Aucune course du catalogue ne correspond à « ${term} ».`}
            </p>
          </AdminEmpty>
        ) : (
          <ul className="ad-rows">
            {entries.map((entry) => (
              <li key={entry.id} className="ad-row">
                <span className="ad-row-main">
                  <span className="ad-row-title">{entry.name}</span>
                  <span className="ad-row-meta">
                    {[
                      entry.city,
                      entry.countryCode,
                      entry.usualMonth === null ? null : MONTHS[entry.usualMonth - 1],
                      entry.importLabel,
                    ]
                      .filter((part) => part !== null && part !== undefined && part !== '')
                      .join(' · ')}
                    {entry.websiteUrl === null ? null : (
                      <>
                        {' · '}
                        <a href={entry.websiteUrl} target="_blank" rel="noreferrer noopener">
                          site officiel
                        </a>
                      </>
                    )}
                  </span>
                </span>
                <span className="ad-row-actions">
                  {entry.requests === 0 ? null : (
                    <Chip tone="warning">
                      {entry.requests === 1 ? '1 demande' : `${String(entry.requests)} demandes`}
                    </Chip>
                  )}
                  {entry.eventId === null ? (
                    <Chip tone="neutral" plain>
                      Sans fiche
                    </Chip>
                  ) : (
                    <Link href={`/evenements/${entry.eventId}`}>{entry.eventName ?? 'Fiche'}</Link>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
