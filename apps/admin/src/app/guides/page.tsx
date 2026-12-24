import { listGuides } from '@pluka/domain';
import Link from 'next/link';

import { AdminEmpty, AdminPageHeader, Chip } from '@/components/admin-page';
import { ConsoleNotice } from '@/components/console-action';
import { adminGuidesContext, redirectOnReadError } from '@/lib/admin';
import { consoleNotice, type ConsoleNoticeParams } from '@/lib/console-notice';
import { day } from '@/lib/format';
import { requireSession } from '@/lib/session';

/**
 * Guides du site public — 0178, décision de Clément du 2026-12-24.
 *
 * Les brouillons d'abord, puis les guides publiés. Les guides écrits dans le
 * code se publient ou se dépublient ici, mais leur texte reste dans le code.
 */
export const metadata = { title: 'Guides' };

export default async function GuidesPage({
  searchParams,
}: {
  readonly searchParams: Promise<ConsoleNoticeParams>;
}) {
  const session = await requireSession('/guides');
  const guides = await listGuides(adminGuidesContext(session)).catch(redirectOnReadError);

  return (
    <main className="ad-page ad-org">
      <AdminPageHeader
        title="Guides"
        lede="Les guides du site public : écrire, relire, publier. Un brouillon n’apparaît nulle part sur le site."
        aside={
          <Link href="/guides/nouveau" className="pk-btn pk-button-primary">
            Nouveau guide
          </Link>
        }
      />

      <ConsoleNotice notice={consoleNotice(await searchParams)} />

      {guides.length === 0 ? (
        <AdminEmpty icon="BookOpenText" title="Aucun guide.">
          <p>Créez un premier guide : il reste en brouillon jusqu’à sa publication.</p>
        </AdminEmpty>
      ) : (
        <ul className="ad-rows gd-rows" aria-label={`${guides.length} guide(s)`}>
          {guides.map((guide) => (
            <li key={guide.id} className="ad-row gd-row">
              <div className="ad-row-main">
                <Link href={`/guides/${guide.id}`} className="ad-row-title">
                  {guide.title ?? guide.slug}
                </Link>
                <span className="ad-row-meta">/guides/{guide.slug}</span>
              </div>
              <Chip tone="neutral" plain>
                {guide.source === 'code' ? 'Écrit dans le code' : 'Éditeur'}
              </Chip>
              <span className="ad-row-meta">
                {guide.status === 'published' && guide.reviewedOn !== null
                  ? `relu le ${day(guide.reviewedOn)}`
                  : `modifié le ${day(guide.updatedAt)}`}
              </span>
              <Chip tone={guide.status === 'published' ? 'success' : 'warning'}>
                {guide.status === 'published' ? 'Publié' : 'Brouillon'}
              </Chip>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
