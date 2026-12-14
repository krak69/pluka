import {
  getOrganizerCourse,
  getOrganizerRaceIntelligence,
  getRaceIntelligencePilot,
  raceIntelligenceWeatherWindow,
} from '@pluka/domain';
import { TerrainBand } from '@pluka/ui';
import Link from 'next/link';

import { EditionPicker } from '@/components/edition-picker';
import { NotWired } from '@/components/not-wired';
import { RaceAnalysisBody, RaceAnalysisMethod } from '@/components/race-analysis';
import { sessionEventSiteContext } from '@/lib/event-site-editing';
import { briefPath } from '@/lib/organizer-brief';
import { courseHref } from '@/lib/organizer-course';
import {
  raceIntelligenceContext,
  raceIntelligenceEnabled,
  raceIntelligenceWeatherEnabled,
  raceIntelligenceWeatherSegmentsEnabled,
  updatedOf,
} from '@/lib/race-intelligence';
import { requireSession } from '@/lib/session';

/**
 * Analyse — 05_ROUTES_FLOWS §6.1, 00_PRODUCT_SPEC §30 à §32 ; RACE_INTELLIGENCE
 * §103, §173, §174, §187 à §190 ; décisions du 2026-12-05.
 *
 * Race Intelligence bêta, pour les organisations pilotes activées par PLUKA
 * et derrière le flag `race_intelligence` ; la nuit et sa prévision (RI15)
 * derrière `weather_b2b_exposure`. Ailleurs, l'écran annonce ce
 * qu'il montrera, sans valeur inventée. Tout est agrégé et déjà masqué par
 * le worker ; la page lit une seule fonction par course.
 */
export const metadata = { title: 'Analyse' };

function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

/** L'édition choisie suit le lien, comme dans Ma course (05_ROUTES §12.1). */
function analysisPath(organizationId: string, eventSlug?: string, year?: number): string {
  return courseHref(organizationId, 'analyse', { event: eventSlug, year }, 'analyse');
}

function NotYet({ organizationId }: { readonly organizationId: string }) {
  return (
    <>
      <TerrainBand
        tone="dark"
        topo
        eyebrow="Analyse"
        title="Votre peloton, avant qu’il passe"
        body="Une lecture agrégée de la préparation de vos participants, jamais nominative."
        // Le Brief existe sans le moteur : il se lit d'ici aussi (décisions du 2026-12-05).
        primaryAction={
          <Link href={briefPath(organizationId)} className="pk-btn pk-button-primary">
            Voir le brief organisateur
          </Link>
        }
      />
      <NotWired
        area="Analyse"
        purpose="Quand le gros du peloton atteindra chaque ravitaillement, quelles barrières seront sous tension, et ce que vos participants cherchent sans trouver de réponse officielle."
        detail="Le moteur d’analyse n’est pas encore branché. Les tendances ne seront jamais calculées sur moins de 10 participants."
      />
    </>
  );
}

export default async function AnalysisPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly organizationId: string }>;
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ organizationId }, query] = await Promise.all([params, searchParams]);
  if (!raceIntelligenceEnabled()) return <NotYet organizationId={organizationId} />;

  const eventSlug = typeof query.evenement === 'string' ? query.evenement : undefined;
  const yearParam = typeof query.edition === 'string' ? Number(query.edition) : undefined;
  const year = Number.isInteger(yearParam) ? yearParam : undefined;
  const session = await requireSession(analysisPath(organizationId, eventSlug, year));
  const context = raceIntelligenceContext(session);
  const pilot = await getRaceIntelligencePilot(context, { organizationId });
  if (pilot === null) return <NotYet organizationId={organizationId} />;

  const editor = await getOrganizerCourse(sessionEventSiteContext(session), {
    organizationId,
    today: today(),
    ...(eventSlug === undefined ? {} : { eventSlug }),
    ...(year === undefined ? {} : { year }),
  });
  const { event, edition } = editor;
  const races = [...editor.races].sort((left, right) =>
    left.startDatetime.localeCompare(right.startDatetime),
  );
  const analyses = await Promise.all(
    races.map(async (race) => ({
      race,
      view: await getOrganizerRaceIntelligence(context, { raceId: race.id }),
    })),
  );
  const weatherOn = raceIntelligenceWeatherEnabled();
  const segmentsOn = weatherOn && raceIntelligenceWeatherSegmentsEnabled();
  const now = new Date().toISOString();
  const latest = analyses
    .flatMap(({ view }) => (view.state === 'ready' ? [view.run.completedAt] : []))
    .sort()
    .at(-1);

  return (
    <div className="ri-page or-frame">
      <TerrainBand
        tone="dark"
        topo
        eyebrow={`Analyse · Prévision PLUKA · version bêta${event === null || edition === null ? '' : ` · ${event.name} ${String(edition.year)}`}`}
        title="Votre peloton, avant qu’il passe"
        body="Une lecture agrégée de la préparation de vos participants, jamais nominative. Une estimation, recalculée chaque nuit et à chaque changement."
        {...(latest === undefined
          ? {}
          : {
              footer: (
                <span className="or-summary">
                  Dernière analyse : {updatedOf(latest, races[0]?.timezone ?? 'Europe/Paris')}
                </span>
              ),
            })}
        primaryAction={
          <Link
            href={briefPath(organizationId, event?.slug, edition?.year)}
            className="pk-btn pk-button-primary"
          >
            Voir le brief organisateur
          </Link>
        }
      />

      {editor.events.length > 1 ? (
        <nav aria-label="Événements" className="st-events">
          {editor.events.map((candidate) => (
            <Link
              key={candidate.id}
              href={analysisPath(organizationId, candidate.slug)}
              aria-current={candidate.id === event?.id ? 'page' : undefined}
              className="st-event"
            >
              {candidate.name}
            </Link>
          ))}
        </nav>
      ) : null}

      <div className="or-toolbar">
        <EditionPicker
          editions={editor.editions}
          currentId={edition?.id}
          hrefOf={(candidate) => analysisPath(organizationId, event?.slug, candidate)}
        />
      </div>

      {analyses.length === 0 ? (
        <p className="ri-empty">
          L’analyse apparaîtra dès qu’une édition aura ses épreuves et leurs inscrits.
        </p>
      ) : (
        analyses.map(({ race, view }) => (
          <section key={race.id} className="ri-race" aria-labelledby={`ri-race-${race.id}`}>
            <h2 id={`ri-race-${race.id}`} className="ri-race-title">
              {race.name}
            </h2>
            {view.state === 'ready' ? (
              <>
                {view.failedAt === null ? null : (
                  <p className="ri-stale" role="note">
                    La dernière mise à jour n’a pas abouti : l’analyse affichée date du{' '}
                    {updatedOf(view.run.completedAt, race.timezone)}.
                  </p>
                )}
                <RaceAnalysisBody
                  raceId={race.id}
                  analysis={view}
                  timezone={race.timezone}
                  raceStart={race.startDatetime}
                  weatherWindow={
                    weatherOn
                      ? raceIntelligenceWeatherWindow(race.startDatetime, race.timezone, now)
                      : null
                  }
                  weatherSegments={segmentsOn}
                />
              </>
            ) : view.state === 'pending' ? (
              <p className="ri-empty">
                {view.failedAt === null
                  ? 'Analyse en cours de préparation : elle apparaît dans les minutes qui suivent un changement, et chaque nuit.'
                  : 'L’analyse n’a pas pu être calculée. Un nouvel essai a lieu au prochain changement, et chaque nuit.'}
              </p>
            ) : (
              <p className="ri-empty">L’analyse n’est pas ouverte pour cette course.</p>
            )}
          </section>
        ))
      )}

      <RaceAnalysisMethod segments={segmentsOn} />
    </div>
  );
}
