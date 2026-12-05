import { SectionHeader } from '@pluka/ui';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';

import { withdrawPostRaceAction } from '@/app/(shell)/courses/[participantRaceId]/apres-course/actions';
import { ShareForm } from '@/app/(shell)/courses/[participantRaceId]/apres-course/partager/share-form';
import { Icon } from '@/components/icon';
import { communityEnabled } from '@/lib/community';
import { communityThreadHref } from '@/lib/community-format';
import { readPostRaceShare, shareError } from '@/lib/post-race';

/**
 * Partager un retour aux futurs participants — 00_PRODUCT_SPEC §21, §23 ;
 * 03_PRIVACY_RLS §57 ; prototype, `postStep` « preview » et « done » ;
 * décisions du 2026-12-05.
 *
 * Le bilan reste privé ; le coureur choisit ce qu'il en montre, voit
 * l'aperçu, publie. Publié, l'écran le dit, mène au retour dans la
 * Communauté et permet de le retirer. Sans bilan, retour au bilan. La
 * Communauté coupée (flag), la page n'existe pas.
 */
export const metadata = { title: 'Partager mon retour · Après-course' };

export default async function SharePostRacePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly participantRaceId: string }>;
  readonly searchParams: Promise<{
    readonly erreur?: string;
    readonly publie?: string;
    readonly retire?: string;
  }>;
}) {
  if (!communityEnabled()) notFound();
  const [{ participantRaceId }, query] = await Promise.all([params, searchParams]);
  const view = await readPostRaceShare(participantRaceId);
  const back = `/courses/${participantRaceId}/apres-course`;
  if (view.state === 'no_review') redirect(back);
  const error = shareError(query.erreur);

  return (
    <div className="ap-page pr-page ps-page">
      <Link href={back} className="so-back">
        <Icon name="ArrowLeft" size={16} />
        Mon bilan
      </Link>
      <SectionHeader
        eyebrow={`${view.raceName} · ${String(view.editionYear)}`}
        title="Ton retour public"
      />

      {error === null ? null : (
        <p className="fb-error" role="alert">
          {error}
        </p>
      )}

      {view.publication !== null ? (
        <section className="so-card so-block pr-card" aria-labelledby="ps-done-title">
          {query.publie === '1' ? (
            <p className="fb-saved" role="status">
              <Icon name="CheckCircle" size={18} />
              Retour publié
            </p>
          ) : null}
          <h2 id="ps-done-title" className="so-card-title">
            {view.publication.status === 'hidden'
              ? 'Ton retour a été masqué par la modération'
              : 'Merci pour ton retour'}
          </h2>
          <p className="so-card-sub">
            {view.publication.status === 'hidden'
              ? 'Tu trouveras le motif sous ton retour, dans la Communauté.'
              : `« ${view.publication.title} » aide les participants de ${view.raceName}, cette année et aux éditions suivantes.`}
          </p>
          <div className="ps-actions">
            <Link
              href={communityThreadHref(view.publication.threadId)}
              className="pk-btn pk-button-secondary"
            >
              Voir mon retour dans la communauté
            </Link>
            <form action={withdrawPostRaceAction}>
              <input type="hidden" name="participantRaceId" value={participantRaceId} />
              <button type="submit" className="pk-btn pk-button-ghost">
                Retirer mon retour
              </button>
            </form>
          </div>
        </section>
      ) : (
        <>
          {query.retire === '1' ? (
            <p className="fb-saved" role="status">
              <Icon name="CheckCircle" size={18} />
              Ton retour est retiré de la communauté.
            </p>
          ) : null}
          <p className="ps-intro">
            Seuls les éléments cochés seront visibles dans la communauté de {view.raceName}{' '}
            {view.editionYear}, et pour les éditions suivantes.
          </p>
          <ShareForm view={view} />
        </>
      )}
    </div>
  );
}
