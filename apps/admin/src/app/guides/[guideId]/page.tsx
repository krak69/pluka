import {
  DomainError,
  getGuide,
  guideReadingMinutes,
  guideSeoChecks,
  guideWordCount,
} from '@pluka/domain';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { deleteGuideAction, setGuideStatusAction } from '@/app/guide-actions';
import { AdminIcon } from '@/components/admin-icon';
import { AdminPageHeader, Chip } from '@/components/admin-page';
import { ConsoleAction, ConsoleNotice } from '@/components/console-action';
import { adminGuidesContext, redirectOnReadError } from '@/lib/admin';
import { consoleNotice, type ConsoleNoticeParams } from '@/lib/console-notice';
import { publicEnv } from '@/lib/env';
import { day } from '@/lib/format';
import { requireSession } from '@/lib/session';

import { GuideForm } from '../guide-form';

/**
 * Un guide (0178) : éditer, publier, dépublier, supprimer un brouillon.
 *
 * Un guide écrit dans le code n'a pas de formulaire : son texte vit dans
 * `apps/www`. Il se publie et se dépublie ici, c'est tout.
 */
export const metadata = { title: 'Guide' };

export default async function GuidePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly guideId: string }>;
  readonly searchParams: Promise<ConsoleNoticeParams>;
}) {
  const { guideId } = await params;
  const session = await requireSession(`/guides/${guideId}`);
  const guide = await getGuide(adminGuidesContext(session), { guideId }).catch((error: unknown) => {
    if (error instanceof DomainError && (error.code === 'validation' || error.code === 'not_found'))
      notFound();
    return redirectOnReadError(error);
  });

  const siteUrl = publicEnv().NEXT_PUBLIC_SITE_URL;
  const publicUrl = new URL(`/guides/${guide.slug}`, siteUrl).toString();
  const published = guide.status === 'published';
  const checks =
    guide.body === null || guide.title === null || guide.description === null
      ? []
      : guideSeoChecks({
          slug: guide.slug,
          title: guide.title,
          description: guide.description,
          body: guide.body,
          relatedHref: guide.relatedHref,
        });
  const advice = checks.filter((check) => check.level === 'advice').length;

  return (
    <main className="ad-page ad-org gd-page">
      <Link href="/guides" className="pk-link">
        Guides
      </Link>

      <AdminPageHeader
        title={guide.title ?? guide.slug}
        aside={
          <Chip tone={published ? 'success' : 'warning'}>{published ? 'Publié' : 'Brouillon'}</Chip>
        }
        lede={[
          guide.source === 'code' ? 'Écrit dans le code' : 'Écrit dans l’éditeur',
          published && guide.reviewedOn !== null
            ? `relu et publié le ${day(guide.reviewedOn)}`
            : null,
          `modifié le ${day(guide.updatedAt)}`,
        ]
          .filter((part) => part !== null)
          .join(' — ')}
      />

      <ConsoleNotice notice={consoleNotice(await searchParams)} />

      <div className="gd-layout">
        <div className="gd-main">
          {guide.source === 'code' || guide.body === null ? (
            <section className="ad-org-panel">
              <h2 className="ad-org-panel-title">Texte</h2>
              <p>
                Ce guide est écrit dans le code du site, avec des blocs calculés et vérifiés par des
                tests. Son texte se modifie dans le code ; ici, vous pouvez le publier ou le
                dépublier.
              </p>
            </section>
          ) : (
            <GuideForm
              siteUrl={siteUrl}
              guide={{
                guideId: guide.id,
                slug: guide.slug,
                title: guide.title ?? '',
                h1: guide.h1 ?? '',
                description: guide.description ?? '',
                body: guide.body as never,
                relatedLabel: guide.relatedLabel ?? '',
                relatedHref: guide.relatedHref ?? '',
                slugLocked: guide.firstPublishedAt !== null,
              }}
            />
          )}
        </div>

        <aside className="gd-aside" aria-label="Publication et référencement">
          <section className="ad-org-panel">
            <h2 className="ad-org-panel-title">Publication</h2>
            {published ? (
              <>
                <p className="ad-muted">
                  En ligne, indexable, dans la liste des guides et le plan du site.
                </p>
                <a
                  href={publicUrl}
                  className="pk-link gd-site-link"
                  target="_blank"
                  rel="noreferrer"
                >
                  Voir sur le site <AdminIcon name="ArrowSquareOut" size={16} />
                </a>
                <ConsoleAction
                  action={setGuideStatusAction}
                  fields={{ guideId: guide.id, status: 'draft' }}
                  label="Dépublier"
                  variant="destructive"
                  confirm="Le guide disparaîtra du site, de la liste des guides et du plan du site."
                />
              </>
            ) : (
              <>
                <p className="ad-muted">
                  Brouillon : le site ne le montre pas. Publier vaut relecture : la date du jour
                  s’affichera comme date de relecture.
                </p>
                <ConsoleAction
                  action={setGuideStatusAction}
                  fields={{ guideId: guide.id, status: 'published' }}
                  label="Publier"
                  variant="primary"
                  confirm="Le guide sera en ligne et indexable, avec la date du jour comme date de relecture."
                />
                {guide.source === 'editor' ? (
                  <ConsoleAction
                    action={deleteGuideAction}
                    fields={{ guideId: guide.id }}
                    label="Supprimer le brouillon"
                    variant="destructive"
                    confirm="Le brouillon sera supprimé définitivement."
                  />
                ) : null}
              </>
            )}
            {guide.source === 'editor' && published ? (
              <p className="ad-muted">Pour le supprimer, dépubliez-le d’abord.</p>
            ) : null}
          </section>

          {guide.body === null ? null : (
            <section className="ad-org-panel">
              <h2 className="ad-org-panel-title">Conseils de référencement</h2>
              <p className="ad-muted">
                {guideWordCount(guide.body)} mots, {guideReadingMinutes(guide.body)} min de lecture.{' '}
                {advice === 0
                  ? 'Rien à signaler.'
                  : `${advice} conseil${advice > 1 ? 's' : ''}, aucun ne bloque la publication.`}{' '}
                Mis à jour à chaque enregistrement.
              </p>
              <ul className="gd-checks">
                {checks.map((check) => (
                  <li key={check.key} className={`gd-check gd-check-${check.level}`}>
                    <AdminIcon name={check.level === 'ok' ? 'CheckCircle' : 'Info'} size={18} />
                    <span>{check.message}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}
