import { PostRaceReview } from '@/app/(shell)/courses/[participantRaceId]/apres-course/post-race-review';
import { CourseBand } from '@/components/course-band';
import { communityEnabled } from '@/lib/community';
import { readPostRace, readPostRaceShare, startDayLabel } from '@/lib/post-race';

/**
 * Après-course — 00_PRODUCT_SPEC §23 ; 05_ROUTES_FLOWS §5.2 ; décisions du
 * 2026-12-04.
 *
 * Le bilan privé d'une course : il s'ouvre le jour du départ, dans le fuseau
 * de la course. Relu, il propose d'en partager un retour aux futurs
 * participants (03_PRIVACY_RLS §57, 0129), si la Communauté est ouverte. Une
 * participation qui n'est pas celle du coureur rend un 404.
 */

export const metadata = { title: 'Après-course' };

export default async function PostRacePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly participantRaceId: string }>;
  readonly searchParams: Promise<{
    readonly modifier?: string;
    readonly enregistre?: string;
    readonly erreur?: string;
    readonly pluka?: string;
  }>;
}) {
  const [{ participantRaceId }, query] = await Promise.all([params, searchParams]);
  const view = await readPostRace(participantRaceId);
  const share =
    view.review !== null && communityEnabled()
      ? (await readPostRaceShare(participantRaceId)).publication
      : undefined;

  return (
    <div className="ap-page rn-page pr-page">
      <CourseBand
        participantRaceId={participantRaceId}
        title={view.review === null ? 'Après-course' : 'Course terminée'}
        lead={`Ton bilan privé de la course du ${startDayLabel(view.startDay)} : ce qui a marché, ce que tu changerais.`}
      />
      <PostRaceReview
        view={view}
        editing={query.modifier === '1'}
        saved={query.enregistre === '1'}
        error={query.erreur}
        share={share}
        pluka={query.pluka}
      />
    </div>
  );
}
