import { getCommunityModeration, getOrganizerCourse, hasOrganizationRole } from '@pluka/domain';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { ModerationQueue } from '@/app/org/[organizationId]/communaute/moderation-queue';
import { CourseFrame } from '@/components/course-frame';
import { Icon } from '@/components/icon';
import { communityContext, communityEnabled } from '@/lib/community';
import { communityListHref } from '@/lib/community-format';
import { sessionEventSiteContext } from '@/lib/event-site-editing';
import { requireSession } from '@/lib/session';

/**
 * Communauté, côté organisation — 03_PRIVACY_RLS §53, §55 ; 05_ROUTES_FLOWS
 * §6.5 ; migration 0116.
 *
 * L'owner et l'admin y trouvent la Communauté de l'édition : ce qui est
 * signalé, ce qui est masqué, et l'entrée vers les discussions — qu'ils
 * lisent sans courir l'édition. L'editor et le viewer n'ont aucun accès aux
 * échanges des participants (§53) : l'écran le leur dit, sans rien lire.
 */
export const metadata = { title: 'Communauté' };

type SearchParams = Record<string, string | string[] | undefined>;

function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

function plural(count: number, one: string, many: string): string {
  return `${String(count)} ${count > 1 ? many : one}`;
}

export default async function OrganizerCommunityPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly organizationId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  if (!communityEnabled()) notFound();

  const { organizationId } = await params;
  const query = await searchParams;
  const eventSlug = typeof query.evenement === 'string' ? query.evenement : undefined;
  const yearParam = typeof query.edition === 'string' ? Number(query.edition) : undefined;
  const year = Number.isInteger(yearParam) ? yearParam : undefined;

  const session = await requireSession(`/org/${organizationId}/communaute`);
  const course = await getOrganizerCourse(sessionEventSiteContext(session), {
    organizationId,
    today: today(),
    ...(eventSlug === undefined ? {} : { eventSlug }),
    ...(year === undefined ? {} : { year }),
  });
  const { edition, permissions, races } = course;
  const moderates = hasOrganizationRole(permissions.role, 'admin');

  const queue =
    edition === null || !moderates
      ? null
      : await getCommunityModeration(communityContext(session), { editionId: edition.id });
  // Les messages se datent à l'heure de la première épreuve, comme dans la Communauté.
  const timeZone =
    [...races].sort((left, right) => left.startDatetime.localeCompare(right.startDatetime))[0]
      ?.timezone ?? 'Europe/Paris';

  return (
    <CourseFrame
      organizationId={organizationId}
      screen="communaute"
      eyebrow="Communauté"
      course={course}
      section="communaute"
      body="Les échanges des participants de l’édition, entre eux. Vous les lisez et vous les modérez ; vous n’y écrivez pas."
      footer={
        queue === null ? undefined : (
          <span className="or-summary">
            {`${plural(queue.reported.length, 'contenu à traiter', 'contenus à traiter')} · ${plural(queue.hidden.length, 'masqué', 'masqués')}`}
          </span>
        )
      }
      action={
        edition === null || !moderates ? undefined : (
          <Link href={communityListHref(edition.id)} className="pk-btn pk-button-primary">
            <Icon name="ChatsCircle" size={18} />
            Voir les discussions
          </Link>
        )
      }
    >
      {!moderates ? (
        <section className="or-card md-section">
          <h2 className="pk-h2">Réservé à l’owner et à l’admin</h2>
          <p className="md-intro">
            Les échanges des participants leur appartiennent&nbsp;: seuls l’owner et l’admin de
            l’organisation les lisent, pour les modérer. Votre rôle n’y donne pas accès.
          </p>
        </section>
      ) : edition === null || queue === null ? (
        <section className="or-card md-section">
          <h2 className="pk-h2">Pas encore d’édition</h2>
          <p className="md-intro">La Communauté s’ouvre avec une édition et ses participants.</p>
        </section>
      ) : (
        <ModerationQueue queue={queue} now={new Date()} timeZone={timeZone} />
      )}
    </CourseFrame>
  );
}
