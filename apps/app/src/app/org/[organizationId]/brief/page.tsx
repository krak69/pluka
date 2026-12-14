import { getOrganizerBrief, getOrganizerCourse } from '@pluka/domain';
import { TerrainBand } from '@pluka/ui';
import type { Metadata } from 'next';
import Link from 'next/link';

import { BriefShare, PrintButton } from '@/app/org/[organizationId]/brief/brief-share';
import { EditionPicker } from '@/components/edition-picker';
import { BriefBody } from '@/components/organizer-brief';
import { communityEnabled } from '@/lib/community';
import { sessionEventSiteContext } from '@/lib/event-site-editing';
import {
  briefPath,
  briefPresentation,
  organizerBriefContext,
  updatedLine,
} from '@/lib/organizer-brief';
import { courseHref } from '@/lib/organizer-course';
import {
  raceIntelligenceEnabled,
  raceIntelligenceWeatherEnabled,
  raceIntelligenceWeatherSegmentsEnabled,
} from '@/lib/race-intelligence';
import { requireSession } from '@/lib/session';

/**
 * Brief organisateur — 00_PRODUCT_SPEC §27 ; 05_ROUTES_FLOWS §6.4 ;
 * 06_DESIGN_SYSTEM §126 ; ACCEPTANCE §36 ; décisions du 2026-12-05.
 *
 * Une page, pas un onglet : on y vient par « Voir le brief » de l'Accueil et
 * de l'Analyse. Généré par PLUKA, jamais configuré : des données agrégées et
 * officielles, régénérées chaque nuit et à l'ouverture si elles ont plus
 * d'une heure. Tout membre le lit ; owner et admin le partagent sans compte.
 */
export const metadata: Metadata = { title: 'Brief organisateur' };

function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

export default async function OrganizerBriefPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly organizationId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ organizationId }, query] = await Promise.all([params, searchParams]);
  const eventSlug = typeof query.evenement === 'string' ? query.evenement : undefined;
  const yearParam = typeof query.edition === 'string' ? Number(query.edition) : undefined;
  const year = Number.isInteger(yearParam) ? yearParam : undefined;
  const session = await requireSession(briefPath(organizationId, eventSlug, year));

  const editor = await getOrganizerCourse(sessionEventSiteContext(session), {
    organizationId,
    today: today(),
    ...(eventSlug === undefined ? {} : { eventSlug }),
    ...(year === undefined ? {} : { year }),
  });
  const { event, edition } = editor;
  const back =
    event === null ? `/org/${organizationId}` : `/org/${organizationId}?evenement=${event.slug}`;

  if (event === null || edition === null) {
    return (
      <TerrainBand
        tone="dark"
        topo
        eyebrow="Brief avant-course"
        title="Brief organisation"
        body="Le Brief apparaîtra dès qu’une édition sera en préparation."
      />
    );
  }

  const view = await getOrganizerBrief(organizerBriefContext(session), {
    organizationId,
    editionId: edition.id,
  });
  const content = view.content;
  const brief =
    content === null
      ? null
      : briefPresentation(content, new Date(), {
          communityEnabled: communityEnabled(),
          intelligenceEnabled: raceIntelligenceEnabled(),
          weatherEnabled: raceIntelligenceEnabled() && raceIntelligenceWeatherEnabled(),
          weatherSegmentsEnabled:
            raceIntelligenceEnabled() &&
            raceIntelligenceWeatherEnabled() &&
            raceIntelligenceWeatherSegmentsEnabled(),
        });
  const selection = { event: event.slug, year: edition.year };
  const analysis = {
    href: courseHref(organizationId, 'analyse', selection, 'analyse'),
    label: 'Voir l’analyse',
  };

  return (
    <div className="ob-page st-editor or-frame">
      <Link href={back} className="so-back ob-noprint">
        ← Accueil
      </Link>
      <TerrainBand
        tone="dark"
        topo
        eyebrow={`Brief avant-course · ${event.name} ${String(edition.year)}${brief === null ? '' : ` · ${brief.stage}`}`}
        title="Brief organisation"
        body="Généré automatiquement par PLUKA. Données agrégées uniquement : aucune information personnelle de coureur."
        footer={
          <span className="or-summary">
            {updatedLine(view.generatedAt, content?.timezone ?? 'Europe/Paris')}
          </span>
        }
        secondaryAction={<PrintButton onDark />}
      />

      {editor.events.length > 1 ? (
        <nav aria-label="Événements" className="st-events ob-noprint">
          {editor.events.map((candidate) => (
            <Link
              key={candidate.id}
              href={briefPath(organizationId, candidate.slug)}
              aria-current={candidate.id === event.id ? 'page' : undefined}
              className="st-event"
            >
              {candidate.name}
            </Link>
          ))}
        </nav>
      ) : null}

      <div className="or-toolbar ob-noprint">
        <EditionPicker
          editions={editor.editions}
          currentId={edition.id}
          hrefOf={(candidate) => briefPath(organizationId, event.slug, candidate)}
        />
      </div>

      {brief === null ? (
        <p className="ob-unreadable">
          Ce Brief ne se lit plus. Il sera régénéré lors de la prochaine mise à jour.
        </p>
      ) : (
        <BriefBody
          brief={brief}
          nextChecks={{
            course: {
              href: courseHref(organizationId, 'informations', selection),
              label: 'Vérifier dans Ma course',
            },
            participants: {
              href: courseHref(organizationId, 'participants', selection, 'participants'),
              label: 'Voir les participants',
            },
            questions: {
              href: `${courseHref(organizationId, 'participants', selection, 'participants')}#participants-questions`,
              label: 'Voir les questions',
            },
            intelligence: analysis,
            conditions: analysis,
          }}
        />
      )}

      <div className="ob-noprint">
        <BriefShare
          organizationId={organizationId}
          editionId={edition.id}
          share={view.share}
          canShare={view.canShare}
        />
      </div>
    </div>
  );
}
