import {
  DomainError,
  getCommunityModeration,
  getEventSiteEditor,
  getQuestionInsights,
  getRaceAdoption,
  getRaceWaypoints,
  hasOrganizationRole,
  listCandidatesForReview,
  listEditionParticipants,
  listOrganizationTeam,
  listParticipantInvitations,
  listRaceEquipment,
  listRaceFactsForEditing,
  organizerAttention,
  siteUrl,
  type AttentionKind,
  type AttentionTarget,
  type CommunityModerationSummary,
  type CourseGapsSummary,
  type CourseInfoKey,
  type InformationReviewSummary,
  type ParticipantChecksSummary,
  type TeamInvitationsSummary,
  type UnansweredQuestionsSummary,
} from '@pluka/domain';
import { TerrainBand } from '@pluka/ui';
import Link from 'next/link';

import { editionDateRange } from '@/app/site/format';
import { communityContext, communityEnabled } from '@/lib/community';
import { publicEnv } from '@/lib/env';
import { sessionEventSiteContext } from '@/lib/event-site-editing';
import { briefPath } from '@/lib/organizer-brief';
import {
  courseContext,
  courseHref,
  factCategoryLabel,
  factEditingContext,
  factReviewContext,
  participantImportContext,
} from '@/lib/organizer-course';
import { questionInsightsContext } from '@/lib/question-insights';
import {
  participantInvitationsEnabled,
  sessionParticipantInvitationContext,
} from '@/lib/participant-invitations';
import { requireSession } from '@/lib/session';
import { sessionTeamContext } from '@/lib/team';

/**
 * Accueil organisateur — 00_PRODUCT_SPEC §26, 06_DESIGN_SYSTEM §125.
 *
 * Un centre d'attention, pas un tableau de bord : la conclusion dans la scène,
 * puis trois ou quatre sujets. Pas de graphique, pas de grille de chiffres.
 */
export const metadata = { title: 'Accueil' };

type SearchParams = Record<string, string | string[] | undefined>;

const KIND_LABELS: Readonly<Record<AttentionKind, string>> = {
  todo: 'À faire',
  check: 'À vérifier',
  know: 'À savoir',
};

/** Aujourd'hui, en date civile à Paris : le domaine ne lit pas l'horloge (AGENTS §35). */
function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

export default async function OrganizerHomePage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly organizationId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const { organizationId } = await params;
  const query = await searchParams;
  const eventSlug = typeof query.evenement === 'string' ? query.evenement : undefined;

  const session = await requireSession(`/org/${organizationId}`);
  const [editor, team] = await Promise.all([
    getEventSiteEditor(sessionEventSiteContext(session), {
      organizationId,
      today: today(),
      ...(eventSlug === undefined ? {} : { eventSlug }),
    }),
    // Seul un propriétaire lit l'équipe : pour les autres, le sujet n'existe pas.
    listOrganizationTeam(sessionTeamContext(session), { organizationId }).catch(
      (error: unknown) => {
        if (error instanceof DomainError && error.code === 'forbidden') return null;
        throw error;
      },
    ),
  ]);

  const { event, edition, site } = editor;
  // §26.2 : l'adoption tient dans la ligne de résumé, jamais en tableau de bord.
  // Une lecture en échec n'empêche pas l'Accueil de s'afficher.
  const adoption =
    edition === null
      ? []
      : await getRaceAdoption(sessionParticipantInvitationContext(session), {
          editionId: edition.id,
        }).catch(() => []);
  const registered = adoption.reduce((sum, line) => sum + line.registered, 0);
  const activated = adoption.reduce((sum, line) => sum + line.activated, 0);
  const invitations: TeamInvitationsSummary | null =
    team === null
      ? null
      : {
          failed: team.invitations.filter((item) => item.sendFailed).length,
          expired: team.invitations.filter((item) => item.status === 'expired' && !item.sendFailed)
            .length,
        };

  // Un lecteur ne tranche rien : pour lui, le sujet n'existe pas.
  const pending = editor.permissions.canEdit
    ? await Promise.all(
        editor.races.map(async (race) => {
          const candidates = await listCandidatesForReview(factReviewContext(session), {
            raceId: race.id,
            limit: 100,
          });
          const toDecide = candidates.filter((candidate) =>
            ['detected', 'needs_review', 'conflict'].includes(candidate.status),
          );
          const conflicts = toDecide.filter((candidate) => candidate.status === 'conflict').length;
          return { slug: race.slug, conflicts, toCheck: toDecide.length - conflicts };
        }),
      )
    : [];
  const firstRace =
    pending.find((race) => race.conflicts > 0) ?? pending.find((race) => race.toCheck > 0);
  const review: InformationReviewSummary | null =
    firstRace === undefined
      ? null
      : {
          conflicts: pending.reduce((total, race) => total + race.conflicts, 0),
          toCheck: pending.reduce((total, race) => total + race.toCheck, 0),
          raceSlug: firstRace.slug,
        };

  // Les signalements de la Communauté : l'owner et l'admin les traitent (03_PRIVACY_RLS §55) ;
  // pour les autres rôles, le sujet n'existe pas. Une lecture en échec ne bloque pas l'Accueil.
  const community: CommunityModerationSummary | null =
    edition !== null && communityEnabled() && hasOrganizationRole(editor.permissions.role, 'admin')
      ? await getCommunityModeration(communityContext(session), { editionId: edition.id }).then(
          (queue) => ({ reported: queue.reported.length }),
          () => null,
        )
      : null;

  // 0141 : un thème que des participants ont demandé sans trouver de réponse
  // publiée (agrégats ≥ 10). Une lecture en échec ne bloque pas l'Accueil.
  const unanswered = (
    await Promise.all(
      editor.races.map((race) =>
        getQuestionInsights(questionInsightsContext(session), { raceId: race.id }).then(
          (view) => view.missing.filter((item) => item.answerPublishedAt === null),
          () => [],
        ),
      ),
    )
  )
    .flat()
    .sort((left, right) => right.participantCount - left.participantCount);
  const questions: UnansweredQuestionsSummary | null =
    unanswered[0] === undefined
      ? null
      : {
          label: factCategoryLabel(unanswered[0].theme),
          participantCount: unanswered[0].participantCount,
          others: unanswered.length - 1,
        };

  // Ce que le coureur retrouvera dans son Plan : la règle du Brief (0131).
  // Une lecture en échec n'empêche pas l'Accueil de s'afficher.
  const course: CourseGapsSummary | null = editor.permissions.canEdit
    ? await Promise.all(
        editor.races.map(async (race) => {
          const [waypoints, equipment, facts] = await Promise.all([
            getRaceWaypoints(courseContext(session), { raceId: race.id }),
            listRaceEquipment(factEditingContext(session), { raceId: race.id }),
            listRaceFactsForEditing(factEditingContext(session), { raceId: race.id }),
          ]);
          const published = facts.filter((fact) => fact.archivedAt === null);
          const has: Record<CourseInfoKey, boolean> = {
            cutoffs:
              waypoints.some(
                (point) => point.cutoffAt !== null || point.waypointType === 'cutoff',
              ) || published.some((fact) => fact.category === 'cutoff'),
            aidStations: waypoints.some(
              (point) => point.waypointType === 'aid_station' || point.waypointType === 'water',
            ),
            equipment: equipment.some((item) => !item.retired),
          };
          const missing = (Object.keys(has) as CourseInfoKey[]).filter((key) => !has[key]);
          return { slug: race.slug, name: race.name, missing };
        }),
      ).then(
        (races) => ({ races }),
        () => null,
      )
    : null;

  // Les dossards en double et les invitations parties en échec, de l'édition affichée.
  const participantChecks: ParticipantChecksSummary | null =
    edition === null
      ? null
      : await Promise.all([
          listEditionParticipants(participantImportContext(session), { editionId: edition.id }),
          participantInvitationsEnabled()
            ? listParticipantInvitations(sessionParticipantInvitationContext(session), {
                editionId: edition.id,
              })
            : [],
        ]).then(
          ([list, sent]) => ({
            bibConflicts: list.toCheck.bibs,
            failedInvitations: sent.filter((invitation) => invitation.sendFailed).length,
          }),
          () => null,
        );

  const items = organizerAttention(
    editor,
    invitations,
    today(),
    review,
    community,
    questions,
    course,
    participantChecks,
  );

  if (event === null) {
    return (
      <TerrainBand
        tone="dark"
        topo
        eyebrow={editor.organizationName}
        title="Votre premier événement arrive"
        body="L’accueil se remplira dès que PLUKA aura créé votre événement."
      />
    );
  }

  const address = siteUrl(event.slug, publicEnv().NEXT_PUBLIC_APP_URL);
  const siteBase = `/org/${organizationId}/parametres/site?evenement=${event.slug}`;
  const hrefOf = (target: AttentionTarget): string => {
    if (target.screen === 'live') return address;
    if (target.screen === 'team') return `/org/${organizationId}/parametres/equipe`;
    if (target.screen === 'community') {
      return courseHref(
        organizationId,
        'communaute',
        { event: event.slug, year: edition?.year },
        'communaute',
      );
    }
    if (target.screen === 'questions') {
      return `${courseHref(organizationId, 'participants', { event: event.slug, year: edition?.year }, 'participants')}#participants-questions`;
    }
    if (target.screen === 'race') {
      return courseHref(organizationId, 'epreuves', {
        event: event.slug,
        year: edition?.year,
        race: target.raceSlug,
        panel: target.panel,
      });
    }
    if (target.screen === 'participants') {
      const list = courseHref(
        organizationId,
        'participants',
        {
          event: event.slug,
          year: edition?.year,
          ...(target.panel === 'a-verifier' ? { panel: target.panel } : {}),
        },
        'participants',
      );
      // Les invitations en échec : la liste, déjà filtrée sur ce statut.
      return target.panel === 'echec'
        ? `${list}${list.includes('?') ? '&' : '?'}statut=echec#participants-list`
        : list;
    }
    if (target.screen === 'informations') {
      return courseHref(organizationId, 'informations', {
        event: event.slug,
        year: edition?.year,
        race: target.raceSlug,
        panel: 'a-verifier',
      });
    }
    return `${siteBase}&onglet=${target.tab}`;
  };

  // « À savoir » n'attend rien de l'organisation : seul le reste se compte.
  const topicCount = items.filter((item) => item.kind !== 'know').length;
  const first = items[0]?.action ?? null;
  const summary = [
    `${String(editor.races.length)} ${editor.races.length > 1 ? 'épreuves' : 'épreuve'}`,
    site?.status === 'published' && editor.blockers.length === 0
      ? 'Site en ligne'
      : site?.status === 'suspended'
        ? 'Site suspendu'
        : 'Site hors ligne',
    ...(registered === 0
      ? []
      : [
          `${String(registered)} ${registered > 1 ? 'inscrits' : 'inscrit'} · ${String(activated)} ${activated > 1 ? 'activés' : 'activé'}`,
        ]),
    ...(team === null
      ? []
      : [`${String(team.members.length)} ${team.members.length > 1 ? 'membres' : 'membre'}`]),
  ].join(' · ');

  return (
    <div className="st-editor or-frame">
      <TerrainBand
        tone="dark"
        topo
        eyebrow={
          edition === null
            ? 'Accueil'
            : `Édition ${String(edition.year)} · ${editionDateRange(edition.startDate, edition.endDate)}`
        }
        title={event.name}
        body={
          topicCount === 0
            ? 'Rien d’urgent aujourd’hui.'
            : topicCount === 1
              ? 'Un sujet mérite votre attention.'
              : `${String(topicCount)} sujets méritent votre attention.`
        }
        footer={<span className="or-summary">{summary}</span>}
        secondaryAction={
          edition === null ? undefined : (
            <Link
              href={briefPath(organizationId, event.slug)}
              className="pk-btn pk-button-ghost-dark"
            >
              Voir le brief
            </Link>
          )
        }
        primaryAction={
          first === null ? undefined : first.target.screen === 'live' ? (
            <a href={address} className="pk-btn pk-button-primary" target="_blank" rel="noopener">
              {first.label} ↗
            </a>
          ) : (
            <Link href={hrefOf(first.target)} className="pk-btn pk-button-primary">
              {first.label}
            </Link>
          )
        }
      />

      {editor.events.length > 1 ? (
        <nav aria-label="Événements" className="st-events">
          {editor.events.map((candidate) => (
            <Link
              key={candidate.id}
              href={`/org/${organizationId}?evenement=${candidate.slug}`}
              aria-current={candidate.id === event.id ? 'page' : undefined}
              className="st-event"
            >
              {candidate.name}
            </Link>
          ))}
        </nav>
      ) : null}

      <section aria-labelledby="attention-title" className="or-attention">
        <h2 id="attention-title" className="pk-label">
          À retenir
        </h2>
        <ol>
          {items.map((item, index) => (
            <li key={item.key} className="or-topic" data-kind={item.kind}>
              <span className="or-topic-index" aria-hidden="true">
                {String(index + 1).padStart(2, '0')}
              </span>
              <div className="or-topic-main">
                <p className="pk-label or-topic-kind">{KIND_LABELS[item.kind]}</p>
                <h3 className="or-topic-title">{item.title}</h3>
                <p className="pk-body">{item.text}</p>
              </div>
              {/* Le premier geste est déjà l'appel à l'action de la scène : un seul par zone. */}
              {index === 0 || item.action === null ? null : item.action.target.screen === 'live' ? (
                <a
                  href={address}
                  className="pk-btn pk-button-secondary"
                  target="_blank"
                  rel="noopener"
                >
                  {item.action.label} ↗
                </a>
              ) : (
                <Link href={hrefOf(item.action.target)} className="pk-btn pk-button-secondary">
                  {item.action.label}
                </Link>
              )}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
