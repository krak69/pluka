import type { EditableFactRecord, FactCandidateReviewRecord } from '@pluka/db';
import {
  getOrganizerCourse,
  listCandidatesForReview,
  listRaceEquipment,
  listRaceFactsForEditing,
  type RaceEquipmentItem,
} from '@pluka/domain';
import { NavTabs, TrustBadge } from '@pluka/ui';
import Link from 'next/link';

import {
  CandidateForms,
  RestoreFactForm,
  RetireFactForm,
  ReviseFactForm,
} from '@/components/course-forms';
import { CourseFrame } from '@/components/course-frame';
import { sessionEventSiteContext } from '@/lib/event-site-editing';
import {
  courseHref,
  factCategoryLabel,
  factEditingContext,
  factReviewContext,
  factValue,
} from '@/lib/organizer-course';
import {
  comparePreviousEquipment,
  PREVIOUS_EQUIPMENT_STATE_LABELS,
  type PreviousEquipmentRow,
} from '@/lib/equipment-comparison';
import { requireSession } from '@/lib/session';

const REQUIREMENT_LABELS: Readonly<Record<string, string>> = {
  mandatory: 'Obligatoire',
  conditional: 'Conditionnel',
  recommended: 'Recommandé',
};

/**
 * Le matériel de la même épreuve, l'édition d'avant, pour comparer pendant la
 * revue (décision du 2026-12-14). Une aide : une erreur la fait disparaître,
 * jamais l'écran.
 */
async function previousEquipment(
  session: Awaited<ReturnType<typeof requireSession>>,
  organizationId: string,
  eventSlug: string,
  previousYear: number,
  raceSlug: string,
): Promise<readonly RaceEquipmentItem[]> {
  try {
    const previous = await getOrganizerCourse(sessionEventSiteContext(session), {
      organizationId,
      today: today(),
      eventSlug,
      year: previousYear,
    });
    if (previous.edition?.year !== previousYear) return [];
    const race = previous.races.find((candidate) => candidate.slug === raceSlug);
    return race === undefined
      ? []
      : await listRaceEquipment(factEditingContext(session), { raceId: race.id });
  } catch {
    return [];
  }
}

function PreviousEquipment({
  year,
  rows,
}: {
  readonly year: number;
  readonly rows: readonly PreviousEquipmentRow[];
}) {
  return (
    <section aria-labelledby="previous-equipment" className="or-card">
      <h2 id="previous-equipment" className="pk-h2">
        {`Matériel de l’édition ${String(year)}, pour comparer`}
      </h2>
      <p className="pk-field-hint">
        Une aide à la revue : rien n’est repris. Le matériel de cette année se publie à partir de
        ses propres documents.
      </p>
      <ul className="cr-previous-gear">
        {rows.map((row) => (
          <li key={row.factKey}>
            <span className="pk-body">
              {row.label}
              {row.requirement === null ? '' : ` · ${REQUIREMENT_LABELS[row.requirement] ?? ''}`}
            </span>
            <span className="pk-field-hint">{PREVIOUS_EQUIPMENT_STATE_LABELS[row.state]}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * Ma course · Informations — 00_PRODUCT_SPEC §28.1.
 *
 * Ce que PLUKA sait officiellement de chaque épreuve, en volets. Les exceptions
 * d'abord : l'écran s'ouvre sur ce qui attend une décision, et sur ce qui est
 * publié quand rien n'attend. L'organisation ne surveille pas de pipeline ; elle
 * tranche ce qui le demande.
 */
export const metadata = { title: 'Ma course' };

type SearchParams = Record<string, string | string[] | undefined>;

const NOTICES: Readonly<Record<string, string>> = {
  corrigee: 'Correction publiée.',
  retiree: 'Information retirée : les coureurs ne la voient plus.',
  restauree: 'Information restaurée.',
  publiee: 'Information publiée.',
  ecartee: 'Proposition écartée.',
};

function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

function sourceLabel(source: EditableFactRecord['source']): string | null {
  if (source === null) return null;
  return source.page === null ? source.title : `${source.title}, p. ${String(source.page)}`;
}

function Candidate({
  candidate,
  scope,
  canEdit,
}: {
  readonly candidate: FactCandidateReviewRecord;
  readonly scope: { readonly organizationId: string; readonly selection: string };
  readonly canEdit: boolean;
}) {
  const label = factCategoryLabel(candidate.category);
  const conflicting = candidate.status === 'conflict';

  return (
    <li className="or-topic" data-kind={conflicting ? 'todo' : 'check'}>
      <div className="or-topic-main">
        <p className="pk-label or-topic-kind">
          {conflicting ? 'Contradiction' : 'À vérifier'} · {label}
        </p>
        <h3 className="or-topic-title">{factValue(candidate)}</h3>
        {candidate.publishedValueText === null && candidate.publishedValueNumber === null ? null : (
          <p className="pk-body">
            Publié aujourd’hui :{' '}
            {factValue({
              valueText: candidate.publishedValueText,
              valueNumber: candidate.publishedValueNumber,
              unit: candidate.publishedUnit,
            })}
          </p>
        )}
        {candidate.excerpt === null ? null : (
          <p className="or-row-meta">
            « {candidate.excerpt} »
            {candidate.pageNumber === null ? '' : ` — page ${String(candidate.pageNumber)}`}
          </p>
        )}
      </div>
      {canEdit ? (
        <CandidateForms
          scope={scope}
          candidateId={candidate.candidateId}
          conflicting={conflicting}
          label={label}
        />
      ) : null}
    </li>
  );
}

function Fact({
  fact,
  scope,
  canEdit,
}: {
  readonly fact: EditableFactRecord;
  readonly scope: { readonly organizationId: string; readonly selection: string };
  readonly canEdit: boolean;
}) {
  const value = factValue(fact);
  const source = sourceLabel(fact.source);
  // Le matériel porte une exigence structurée : il se corrige depuis Épreuves.
  // Une vague, depuis Participants › Vagues (0081) : la base refuse ailleurs.
  const wave = fact.factKey.startsWith('start/wave/');
  const editable = canEdit && fact.category !== 'equipment' && !wave;

  return (
    <li className="cr-fact or-line">
      <div className="or-line-main">
        <span className="cr-fact-value">{value}</span>
        {source === null ? null : <span className="or-row-meta">{source}</span>}
        {wave && canEdit ? (
          <span className="or-row-meta">Se modifie dans Participants › Vagues.</span>
        ) : null}
      </div>
      <TrustBadge level={fact.trustLevel} />
      {!editable ? null : (
        <div className="cr-fact-actions">
          <details className="st-details">
            <summary>Corriger</summary>
            <ReviseFactForm
              scope={scope}
              factId={fact.factId}
              valueText={fact.valueText}
              valueNumber={fact.valueNumber}
              unit={fact.unit}
            />
          </details>
          <details className="st-details or-danger">
            <summary>Retirer</summary>
            <p className="pk-field-hint">
              Elle disparaît pour les coureurs, et se restaure à tout moment.
            </p>
            <RetireFactForm scope={scope} factId={fact.factId} label={value} />
          </details>
        </div>
      )}
    </li>
  );
}

export default async function CourseInformationPage({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly organizationId: string }>;
  readonly searchParams: Promise<SearchParams>;
}) {
  const { organizationId } = await params;
  const query = await searchParams;
  const eventSlug = typeof query.evenement === 'string' ? query.evenement : undefined;
  const yearParam = typeof query.edition === 'string' ? Number(query.edition) : undefined;
  const year = Number.isInteger(yearParam) ? yearParam : undefined;
  const raceSlug = typeof query.epreuve === 'string' ? query.epreuve : undefined;
  const notice = typeof query.fait === 'string' ? NOTICES[query.fait] : undefined;

  const session = await requireSession(`/org/${organizationId}/course/informations`);
  const course = await getOrganizerCourse(sessionEventSiteContext(session), {
    organizationId,
    today: today(),
    ...(eventSlug === undefined ? {} : { eventSlug }),
    ...(year === undefined ? {} : { year }),
  });
  const { event, edition, editions, races, permissions } = course;
  const race = races.find((candidate) => candidate.slug === raceSlug) ?? races[0] ?? null;

  const [facts, candidates] =
    race === null
      ? [[], []]
      : await Promise.all([
          listRaceFactsForEditing(factEditingContext(session), { raceId: race.id }),
          listCandidatesForReview(factReviewContext(session), { raceId: race.id, limit: 100 }),
        ]);

  const toDecide = candidates.filter((candidate) =>
    ['detected', 'needs_review', 'conflict'].includes(candidate.status),
  );
  const previousYear =
    edition === null ? undefined : editions.find((item) => item.year < edition.year)?.year;
  const previousGear =
    race === null || event === null || previousYear === undefined
      ? []
      : comparePreviousEquipment(
          await previousEquipment(session, organizationId, event.slug, previousYear, race.slug),
          toDecide
            .filter((candidate) => candidate.category === 'equipment')
            .map((candidate) => candidate.factKey),
          facts
            .filter((fact) => fact.category === 'equipment' && fact.archivedAt === null)
            .map((fact) => fact.factKey),
        );
  const published = facts.filter((fact) => fact.archivedAt === null);
  const retired = facts.filter((fact) => fact.archivedAt !== null);
  const categories = [...new Set(published.map((fact) => fact.category))];

  const panels = [
    { panel: 'a-verifier', label: `À vérifier (${String(toDecide.length)})` },
    { panel: 'publiees', label: `Publiées (${String(published.length)})` },
    ...(retired.length === 0
      ? []
      : [{ panel: 'retirees', label: `Retirées (${String(retired.length)})` }]),
  ];
  const panel =
    panels.find((item) => item.panel === query.volet)?.panel ??
    (toDecide.length === 0 ? 'publiees' : 'a-verifier');

  const selection = new URLSearchParams({
    ...(event === null ? {} : { evenement: event.slug }),
    ...(edition === null ? {} : { edition: String(edition.year) }),
    ...(race === null ? {} : { epreuve: race.slug }),
    volet: panel,
  }).toString();
  const scope = { organizationId, selection };

  return (
    <CourseFrame
      organizationId={organizationId}
      screen="informations"
      course={course}
      body="Ce que PLUKA sait officiellement de vos épreuves, et ce qui attend votre décision."
      footer={
        <span className="or-summary">
          {`${String(races.length)} ${races.length > 1 ? 'épreuves' : 'épreuve'} · ${String(toDecide.length)} à vérifier`}
        </span>
      }
    >
      {notice === undefined ? null : (
        <p className="pk-body st-notice" role="status">
          {notice}
        </p>
      )}

      {permissions.canEdit ? null : (
        <p className="pk-body st-readonly">
          Votre rôle permet de voir ces informations, pas de les modifier.
        </p>
      )}

      {race === null ? (
        <section className="or-card">
          <p className="pk-body">Aucune épreuve dans cette édition pour l’instant.</p>
        </section>
      ) : (
        <>
          <nav aria-label="Épreuves" className="st-events">
            {races.map((candidate) => (
              <Link
                key={candidate.id}
                href={courseHref(organizationId, 'informations', {
                  event: event?.slug,
                  year: edition?.year,
                  race: candidate.slug,
                })}
                className="st-event"
                aria-current={candidate.id === race.id ? 'page' : undefined}
              >
                {candidate.name}
              </Link>
            ))}
          </nav>

          <div className="st-panels">
            <NavTabs
              label={`Volets de ${race.name}`}
              className="or-subnav"
              tabs={panels.map((item) => ({
                href: courseHref(organizationId, 'informations', {
                  event: event?.slug,
                  year: edition?.year,
                  race: race.slug,
                  panel: item.panel,
                }),
                label: item.label,
                current: item.panel === panel,
              }))}
            />

            {panel !== 'a-verifier' ? null : toDecide.length === 0 ? (
              <section className="or-card">
                <h2 className="pk-h2">Rien à vérifier pour {race.name}</h2>
                <p className="pk-body">
                  Ce que PLUKA relève dans vos documents arrive ici, et rien n’est publié sans vous.{' '}
                  <Link
                    href={courseHref(organizationId, 'sources', {
                      event: event?.slug,
                      year: edition?.year,
                    })}
                    className="pk-link"
                  >
                    Ajouter un document
                  </Link>
                </p>
              </section>
            ) : (
              <section aria-label={`À vérifier pour ${race.name}`} className="or-attention">
                <ol>
                  {toDecide.map((candidate) => (
                    <Candidate
                      key={candidate.candidateId}
                      candidate={candidate}
                      scope={scope}
                      canEdit={permissions.canEdit}
                    />
                  ))}
                </ol>
              </section>
            )}

            {panel !== 'a-verifier' ||
            previousYear === undefined ||
            previousGear.length === 0 ? null : (
              <PreviousEquipment year={previousYear} rows={previousGear} />
            )}

            {panel !== 'publiees' ? null : published.length === 0 ? (
              <section className="or-card">
                <h2 className="pk-h2">Rien de publié pour {race.name}</h2>
                <p className="pk-body">
                  Les informations arrivent quand PLUKA analyse vos documents : règlement, guide
                  coureur, site. Une nouvelle édition repart sans information officielle : celles de
                  l’édition précédente se revalident à partir des documents de l’année. La distance,
                  le dénivelé et le départ saisis dans la fiche de l’épreuve deviennent officiels à
                  leur première modification.
                </p>
                {permissions.canEdit ? (
                  <div className="cr-fact-actions">
                    <Link
                      href={courseHref(organizationId, 'sources', {
                        event: event?.slug,
                        year: edition?.year,
                      })}
                      className="pk-btn pk-button-secondary"
                    >
                      Ajouter un document
                    </Link>
                  </div>
                ) : null}
              </section>
            ) : (
              categories.map((category) => (
                <section key={category} className="or-card">
                  <div className="cr-fact-head">
                    <h2 className="pk-h2">{factCategoryLabel(category)}</h2>
                    {category === 'equipment' && permissions.canEdit ? (
                      <Link
                        href={courseHref(organizationId, 'epreuves', {
                          event: event?.slug,
                          year: edition?.year,
                          race: race.slug,
                          panel: 'materiel',
                        })}
                        className="pk-link"
                      >
                        Corriger dans Épreuves
                      </Link>
                    ) : null}
                  </div>
                  <ul className="cr-facts">
                    {published
                      .filter((fact) => fact.category === category)
                      .map((fact) => (
                        <Fact
                          key={fact.factId}
                          fact={fact}
                          scope={scope}
                          canEdit={permissions.canEdit}
                        />
                      ))}
                  </ul>
                </section>
              ))
            )}

            {panel !== 'retirees' ? null : (
              <section className="or-card">
                <h2 className="pk-h2">Retirées</h2>
                <p className="pk-field-hint">
                  Invisibles des coureurs. Leur historique est conservé.
                </p>
                <ul className="cr-facts">
                  {retired.map((fact) => (
                    <li key={fact.factId} className="cr-fact or-line">
                      <div className="or-line-main">
                        <span className="cr-fact-value">{factValue(fact)}</span>
                        <span className="or-row-meta">{factCategoryLabel(fact.category)}</span>
                      </div>
                      {permissions.canEdit ? (
                        <RestoreFactForm
                          scope={scope}
                          factId={fact.factId}
                          label={factValue(fact)}
                        />
                      ) : null}
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </>
      )}
    </CourseFrame>
  );
}
