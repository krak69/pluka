import {
  civilMoment,
  getEditionReferralCode,
  getOrganizerCourse,
  getParticipantImport,
  getQuestionInsights,
  getRaceAdoption,
  isEditionParticipantsIncluded,
  listContactOptouts,
  countParticipantReminders,
  listEditionParticipants,
  listSharedEmergencyContacts,
  listParticipantInvitations,
  listStartWaves,
  suggestColumns,
} from '@pluka/domain';
import { NavTabs, StatusBadge } from '@pluka/ui';
import Link from 'next/link';

import { CourseFrame } from '@/components/course-frame';
import {
  ColumnsForm,
  CommitImportForm,
  DeleteStartWaveForm,
  DiscardImportForm,
  ImportFileForm,
  ParticipantCorrection,
  RemindInvitationsForm,
  SendInvitationsForm,
  StartWaveForm,
  WithdrawForm,
} from '@/components/participant-forms';
import { EmergencyContactReveal } from '@/components/emergency-contact-reveal';
import { organizerEmergencyContext } from '@/lib/emergency-contacts';
import { sessionEventSiteContext } from '@/lib/event-site-editing';
import { QuestionInsights } from '@/components/question-insights';
import { courseHref, participantImportContext } from '@/lib/organizer-course';
import {
  PARTICIPANT_STATUS_LABELS,
  matchesParticipantSearch,
  pageOf,
  parseParticipantStatus,
  participantStatus,
  statusCounts,
} from '@/lib/participant-filters';
import { questionInsightsContext } from '@/lib/question-insights';
import {
  participantInvitationsEnabled,
  sessionParticipantInvitationContext,
} from '@/lib/participant-invitations';
import { referralContext, referralLink } from '@/lib/referral';
import { requireSession } from '@/lib/session';

/**
 * Participants — 00_PRODUCT_SPEC §29.
 *
 * La liste d'une édition, et son import : fichier, colonnes, vérification. La
 * liste ne dit que ce qui sert au travail : aucun Plan, aucune préparation,
 * aucun signal ; l'e-mail seulement à qui peut inviter (03_PRIVACY_RLS §19, §28).
 * L'épreuve et le volet tiennent dans l'adresse : une correction y ramène. Une
 * vague à déclarer reste une mention neutre, pas une alerte : seul le dossard en
 * double met une ligne à vérifier.
 */
export const metadata = { title: 'Participants' };

type SearchParams = Record<string, string | string[] | undefined>;

function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

function count(value: string | string[] | undefined): number {
  const parsed = typeof value === 'string' ? Number(value) : 0;
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

function plural(value: number, one: string, many: string): string {
  return `${String(value)} ${value > 1 ? many : one}`;
}

/** Le bilan d'un import : un fichier repris compte ses mises à jour, pas seulement ses créations. */
function importOutcome(imported: string, query: SearchParams): string {
  const updated = count(query.majs);
  const ignored = count(query.ignores);
  const kept = count(query.gardes);
  const withdrawn = count(query.retires);

  return [
    plural(count(imported), 'participant importé', 'participants importés'),
    ...(updated === 0 ? [] : [`${String(updated)} mis à jour`]),
    ...(ignored === 0 ? [] : [`${String(ignored)} déjà dans la liste`]),
    ...(kept === 0
      ? []
      : [plural(kept, 'correction à la main gardée', 'corrections à la main gardées')]),
    ...(withdrawn === 0 ? [] : [plural(withdrawn, 'retiré, non rétabli', 'retirés, non rétablis')]),
  ]
    .join(', ')
    .concat('.');
}

function fullName(person: {
  readonly firstName: string | null;
  readonly lastName: string | null;
}): string {
  return (
    [person.firstName, person.lastName].filter((part) => part !== null).join(' ') || 'Sans nom'
  );
}

/** Ce que l'organisation voit d'une invitation : son état, jamais le lien (0069). */
const INVITATION_BADGES: Readonly<
  Record<string, { readonly label: string; readonly tone: 'neutral' | 'warning' | 'success' }>
> = {
  pending: { label: 'Envoi en cours', tone: 'neutral' },
  sent: { label: 'Invité', tone: 'neutral' },
  expired: { label: 'Invitation expirée', tone: 'warning' },
  revoked: { label: 'Importé', tone: 'neutral' },
};

/**
 * L'adoption d'une épreuve — §36, 0080. Secondaire : une ligne, pas un tableau
 * de bord. Sous 10 activés, la base ne rend aucun chiffre de préparation (§70).
 */
function AdoptionLine({
  name,
  adoption,
  inviting,
}: {
  readonly name: string | null;
  readonly adoption: {
    readonly registered: number;
    readonly invited: number;
    readonly activated: number;
    readonly withPlan: number | null;
    readonly withNutrition: number | null;
    readonly withAssistance: number | null;
  };
  readonly inviting: boolean;
}) {
  const reach = [
    plural(adoption.registered, 'inscrit', 'inscrits'),
    ...(inviting ? [plural(adoption.invited, 'invité', 'invités')] : []),
    plural(adoption.activated, 'activé', 'activés'),
  ].join(' · ');
  const preparation =
    adoption.withPlan === null ||
    adoption.withNutrition === null ||
    adoption.withAssistance === null
      ? null
      : [
          plural(adoption.withPlan, 'Plan', 'Plans'),
          `${String(adoption.withNutrition)} avec Nutrition`,
          `${String(adoption.withAssistance)} avec Assistance`,
        ].join(' · ');

  return (
    <li className="cr-fact">
      {name === null ? null : <span className="cr-fact-value">{name}</span>}
      <span className="or-row-meta">{reach}</span>
      <span className="or-row-meta">
        {preparation ??
          (adoption.activated === 0
            ? 'Aucun participant activé pour l’instant.'
            : 'Groupe trop petit pour afficher une analyse agrégée.')}
      </span>
    </li>
  );
}

/** Une case de la liste : son libellé ne se montre que lorsque les colonnes se replient. */
function Cell({ label, value }: { readonly label: string; readonly value: string | null }) {
  return (
    <span className="pa-cell">
      <span className="pa-cell-label">{label} </span>
      {value ?? '—'}
    </span>
  );
}

/** L'option achetée à l'inscription (canal B), dite à l'organisation qui l'a vendue. */
const PARTNER_SALE_LABELS: Readonly<Record<'pending' | 'granted' | 'conflict', string>> = {
  pending: 'Option PLUKA · à activer',
  granted: 'Option PLUKA · activée',
  conflict: 'Option PLUKA · en conflit',
};

/** « 2026-03-01 » → « 01/03/2026 » : un jour civil, sans fuseau à appliquer. */
function civilDay(day: string): string {
  const [year, month, date] = day.split('-');
  return `${date ?? ''}/${month ?? ''}/${year ?? ''}`;
}

/**
 * La date qui fonde le tarif early bird (§6.5.3). Une date transmise par le
 * fichier est la référence ; sans elle, PLUKA retient le jour d'arrivée du
 * participant, et le dit.
 */
function RegistrationCell({
  registration,
}: {
  readonly registration: { readonly day: string; readonly origin: 'verified' | 'declared' } | null;
}) {
  return (
    <span className="pa-cell">
      <span className="pa-cell-label">Inscrit le </span>
      {registration === null ? '—' : civilDay(registration.day)}
      {/* Sans date dans le fichier, c'est son jour d'arrivée dans PLUKA : on le dit. */}
      {registration?.origin === 'declared' ? (
        <span className="or-row-meta pa-cell-note">arrivée PLUKA</span>
      ) : null}
    </span>
  );
}

export default async function ParticipantsPage({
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
  const importId = typeof query.import === 'string' ? query.import : undefined;

  const session = await requireSession(`/org/${organizationId}/participants`);
  const course = await getOrganizerCourse(sessionEventSiteContext(session), {
    organizationId,
    today: today(),
    ...(eventSlug === undefined ? {} : { eventSlug }),
    ...(year === undefined ? {} : { year }),
  });
  const { event, edition, races, permissions } = course;
  const context = participantImportContext(session);

  const list =
    edition === null
      ? {
          total: 0,
          toCheck: { bibs: 0 },
          pendingWaves: 0,
          partnerSales: { open: false, pending: 0, granted: 0, conflict: 0 },
          waveOptions: [],
          participants: [],
          withdrawn: [],
        }
      : await listEditionParticipants(context, { editionId: edition.id });
  // Owner et admin importent ; le même rang que la base (0060).
  const canImport = permissions.canPublish;
  // 0101 : les contacts d'urgence que des coureurs ont choisi de partager. Seuls
  // le propriétaire et les admins y ont droit ; la base le revérifie.
  const sharedEmergency =
    edition === null || !canImport
      ? new Set<string>()
      : await listSharedEmergencyContacts(organizerEmergencyContext(session), {
          editionId: edition.id,
        }).catch(() => new Set<string>());
  // Canal A (0087) : le lien de l'édition. Illisible, le bloc ne s'affiche pas.
  const referral =
    edition === null
      ? null
      : await getEditionReferralCode(referralContext(session), { editionId: edition.id }).catch(
          () => null,
        );
  const current =
    importId === undefined || !canImport ? null : await getParticipantImport(context, { importId });

  // Coupé en production jusqu'à la validation juridique : sans le flag, rien ne change.
  const inviting = participantInvitationsEnabled() && edition !== null;
  const invitationContext = sessionParticipantInvitationContext(session);
  const waves = edition === null ? [] : await listStartWaves(context, { editionId: edition.id });
  const adoption =
    edition === null ? [] : await getRaceAdoption(invitationContext, { editionId: edition.id });
  const [invitations, included, optouts] =
    !inviting || edition === null
      ? [[], false, []]
      : await Promise.all([
          listParticipantInvitations(invitationContext, { editionId: edition.id }),
          isEditionParticipantsIncluded(invitationContext, { editionId: edition.id }),
          listContactOptouts(invitationContext, { editionId: edition.id }),
        ]);
  // 0075 : ces adresses ont refusé d'être contactées ; aucun envoi ne les recontacte.
  const declined = new Set(optouts);
  const invitationOf = new Map(
    invitations.map((invitation) => [invitation.participantRaceId, invitation]),
  );
  const invitable = list.participants.filter((participant) => {
    if (participant.activated || participant.email === null || declined.has(participant.id)) {
      return false;
    }
    const invitation = invitationOf.get(participant.id);
    if (invitation === undefined || invitation.sendFailed) return true;
    return invitation.status !== 'pending' && invitation.status !== 'sent';
  }).length;
  const sentCount = typeof query.invitations === 'string' ? count(query.invitations) : null;
  const remindedCount = typeof query.relances === 'string' ? count(query.relances) : null;
  // 0156 : invités depuis 7 jours au moins, sans réponse, relancés moins de 3 fois.
  const remindable =
    inviting && edition !== null && canImport
      ? await countParticipantReminders(invitationContext, { editionId: edition.id }).catch(() => 0)
      : 0;

  const race = races.find((candidate) => candidate.slug === query.epreuve) ?? null;
  // 0139 : ce que les participants demandent à PLUKA, agrégé. Un échec ne cache pas la page.
  const insights = await Promise.all(
    races
      .filter((candidate) => race === null || candidate.id === race.id)
      .map(async (candidate) => ({
        race: candidate,
        view: await getQuestionInsights(questionInsightsContext(session), {
          raceId: candidate.id,
        }).catch(() => null),
      })),
  );
  const rows =
    race === null
      ? list.participants
      : list.participants.filter((participant) => participant.raceId === race.id);
  const withdrawn =
    race === null
      ? list.withdrawn
      : list.withdrawn.filter((participant) => participant.raceName === race.name);
  const flagged = rows.filter((participant) => participant.bibConflict);
  const panels = [
    { panel: 'tous', label: `Tous (${String(race === null ? list.total : rows.length)})` },
    ...(flagged.length === 0
      ? []
      : [{ panel: 'a-verifier', label: `À vérifier (${String(flagged.length)})` }]),
    ...(withdrawn.length === 0
      ? []
      : [{ panel: 'retires', label: `Retirés (${String(withdrawn.length)})` }]),
    { panel: 'vagues', label: 'Vagues' },
  ];
  const panel = panels.find((item) => item.panel === query.volet)?.panel ?? 'tous';
  const shown = panel === 'a-verifier' ? flagged : rows;

  // Recherche et filtre : dans l'adresse, sur la liste déjà lue (participant-filters).
  const search = typeof query.q === 'string' ? query.q.slice(0, 100) : '';
  const statusOf = (participant: (typeof rows)[number]) =>
    participantStatus(
      {
        activated: participant.activated,
        email: participant.email,
        declined: declined.has(participant.id),
        invitation: invitationOf.get(participant.id) ?? null,
      },
      canImport,
    );
  const statuses = statusCounts(shown.map(statusOf));
  const requestedStatus = parseParticipantStatus(query.statut);
  const status = statuses.some((entry) => entry.status === requestedStatus)
    ? requestedStatus
    : null;
  const filtered = shown.filter(
    (participant) =>
      matchesParticipantSearch(participant, search) &&
      (status === null || statusOf(participant) === status),
  );
  const filtering = search.trim() !== '' || status !== null;
  const paged = pageOf(filtered, query.page);
  const listHref = ({ filters, page }: { readonly filters: boolean; readonly page: number }) => {
    const params = new URLSearchParams({
      ...(event === null ? {} : { evenement: event.slug }),
      ...(edition === null ? {} : { edition: String(edition.year) }),
      ...(race === null ? {} : { epreuve: race.slug }),
      ...(panel === 'tous' ? {} : { volet: panel }),
      ...(!filters || search.trim() === '' ? {} : { q: search.trim() }),
      ...(!filters || status === null ? {} : { statut: status }),
      ...(page <= 1 ? {} : { page: String(page) }),
    });
    const encoded = params.toString();
    return `/org/${organizationId}/participants${encoded === '' ? '' : `?${encoded}`}#participants-list`;
  };
  const pageHref = (page: number) => listHref({ filters: true, page });
  const pendingWaves = rows.filter((participant) => participant.declaredWaveName !== null).length;
  const href = (selected: { readonly race?: string | undefined; readonly panel?: string }) =>
    courseHref(
      organizationId,
      'participants',
      { event: event?.slug, year: edition?.year, ...selected },
      'participants',
    );

  const selection = new URLSearchParams({
    ...(event === null ? {} : { evenement: event.slug }),
    ...(edition === null ? {} : { edition: String(edition.year) }),
    ...(race === null ? {} : { epreuve: race.slug }),
    volet: panel,
  }).toString();
  const scope = { organizationId, selection };
  const activated = list.participants.filter((participant) => participant.activated).length;
  const imported = typeof query.importes === 'string' ? query.importes : undefined;
  const outcome = imported === undefined ? null : importOutcome(imported, query);

  const firstRow = current?.rows[0]?.data ?? {};
  const headers = current?.headers ?? [];
  const effects = current?.effects;
  const validCount = current?.counts['valid'] ?? 0;
  const errorCount = current?.counts['error'] ?? 0;
  const skippedCount = current?.counts['skipped'] ?? 0;
  const refused =
    current?.status === 'imported'
      ? current.exceptions.filter((exception) => exception.status === 'error')
      : [];

  return (
    <CourseFrame
      organizationId={organizationId}
      screen="participants"
      eyebrow="Participants"
      course={course}
      section="participants"
      body="Votre liste d’inscrits. Leur préparation reste la leur : vous n’y avez jamais accès."
      footer={
        <span className="or-summary">
          {`${String(list.total)} ${list.total > 1 ? 'participants' : 'participant'} · ${String(activated)} sur PLUKA`}
        </span>
      }
    >
      {outcome === null ? null : (
        <p className="pk-body st-notice" role="status">
          {outcome}{' '}
          <Link href={`/org/${organizationId}/participants?${selection}`} className="pk-link">
            Fermer
          </Link>
        </p>
      )}

      {sentCount === null ? null : (
        <p className="pk-body st-notice" role="status">
          {sentCount === 0
            ? 'Aucune invitation à envoyer : chaque participant avec une adresse est déjà invité ou sur PLUKA.'
            : `${plural(sentCount, 'invitation envoyée', 'invitations envoyées')} : les e-mails partent dans quelques minutes.`}{' '}
          <Link href={`/org/${organizationId}/participants?${selection}`} className="pk-link">
            Fermer
          </Link>
        </p>
      )}

      {remindedCount === null ? null : (
        <p className="pk-body st-notice" role="status">
          {remindedCount === 0
            ? 'Personne à relancer pour l’instant : une relance attend 7 jours après l’invitation précédente.'
            : `${plural(remindedCount, 'relance envoyée', 'relances envoyées')} : les e-mails partent dans quelques minutes.`}{' '}
          <Link href={`/org/${organizationId}/participants?${selection}`} className="pk-link">
            Fermer
          </Link>
        </p>
      )}

      {refused.length === 0 ? null : (
        <section aria-labelledby="import-refused" className="pa-check">
          <h2 id="import-refused" className="pk-label">
            À corriger · {errorCount}{' '}
            {errorCount > 1 ? 'lignes non importées' : 'ligne non importée'}
          </h2>
          <ul className="cr-facts">
            {refused.map((exception) => (
              <li key={exception.rowNumber} className="cr-fact">
                <span className="cr-fact-value">Ligne {exception.rowNumber + 1}</span>
                <span className="or-row-meta">{exception.message}</span>
              </li>
            ))}
          </ul>
          <p className="pk-field-hint">
            {refused.length < errorCount
              ? `Les ${String(refused.length)} premières sur ${String(errorCount)}. `
              : ''}
            Corrigez ces lignes dans votre fichier et relancez l’import : les autres ne seront pas
            doublées.
          </p>
        </section>
      )}

      {edition === null ? (
        <section className="or-card">
          <p className="pk-body">
            Les participants se rattachent à une édition : il n’y en a pas encore.
          </p>
        </section>
      ) : current !== null && current.status === 'mapping' ? (
        <section aria-labelledby="import-columns" className="or-card">
          <h2 id="import-columns" className="pk-h2">
            Vos colonnes
          </h2>
          <p className="pk-body">
            {current.fileName ?? 'Votre fichier'} : {current.rows.length}{' '}
            {current.rows.length > 1 ? 'lignes' : 'ligne'}. PLUKA propose une correspondance, à vous
            de la vérifier.
          </p>
          <ColumnsForm
            scope={scope}
            importId={current.id}
            eventSlug={event?.slug ?? ''}
            year={edition.year}
            headers={headers}
            columns={{ ...suggestColumns(headers), ...current.columns }}
            samples={firstRow}
          />
          <p className="pk-field-hint">
            Sexe, date de naissance, nationalité et indices sont conservés à part : vous ne les
            reverrez pas, ils ne serviront qu’à des analyses d’ensemble. Importez uniquement ce que
            vos participants ont accepté de vous confier.
          </p>
          <DiscardImportForm scope={scope} importId={current.id} />
        </section>
      ) : current !== null && current.status === 'validating' ? (
        <section aria-labelledby="import-check" className="or-card">
          <h2 id="import-check" className="pk-h2">
            Vérification
          </h2>
          <p className="pk-body">
            {validCount} {validCount > 1 ? 'lignes prêtes' : 'ligne prête'}
            {errorCount === 0 ? '' : `, ${String(errorCount)} à corriger`}
            {skippedCount === 0 ? '' : `, ${String(skippedCount)} en double`}.
          </p>
          {effects === undefined || effects.created === validCount ? null : (
            <ul className="pa-effects">
              {effects.created === 0 ? null : (
                <li>{plural(effects.created, 'nouveau participant', 'nouveaux participants')}</li>
              )}
              {effects.updated === 0 ? null : (
                <li>{effects.updated} mis à jour : dossard ou vague</li>
              )}
              {effects.unchanged === 0 ? null : <li>{effects.unchanged} déjà à jour</li>}
              {effects.kept === 0 ? null : (
                <li>
                  {plural(
                    effects.kept,
                    'correction à la main gardée',
                    'corrections à la main gardées',
                  )}
                  , le fichier dit autre chose
                </li>
              )}
              {effects.withdrawn === 0 ? null : (
                <li>{plural(effects.withdrawn, 'retiré, non rétabli', 'retirés, non rétablis')}</li>
              )}
            </ul>
          )}
          {current.partnerSales.rows === 0 ? null : current.partnerSales.open ? (
            <p className="pk-body">
              {plural(current.partnerSales.rows, 'option PLUKA achetée', 'options PLUKA achetées')}
              {current.partnerSales.new === current.partnerSales.rows
                ? ''
                : ` dont ${String(current.partnerSales.new)} nouvelle${
                    current.partnerSales.new > 1 ? 's' : ''
                  } — une référence déjà importée n’est pas comptée deux fois`}
              . Chaque acheteur reçoit son Race Pass en activant son espace, ou tout de suite s’il
              est déjà sur PLUKA.
            </p>
          ) : (
            <p className="pk-field-hint">
              La colonne Option PLUKA est ignorée : la vente de l’option à l’inscription n’est pas
              ouverte pour cette édition. Écrivez à PLUKA pour l’ouvrir.
            </p>
          )}
          {current.exceptions.length === 0 ? null : (
            <ul className="cr-facts">
              {current.exceptions.map((exception) => (
                <li key={exception.rowNumber} className="cr-fact">
                  <span className="cr-fact-value">Ligne {exception.rowNumber + 1}</span>
                  <span className="or-row-meta">{exception.message}</span>
                </li>
              ))}
            </ul>
          )}
          {current.unknownWaves.rows === 0 ? null : (
            <>
              <p className="pk-body">
                {current.unknownWaves.rows}{' '}
                {current.unknownWaves.rows > 1
                  ? 'lignes ont une vague inconnue'
                  : 'ligne a une vague inconnue'}{' '}
                sur cette édition. Ces coureurs seront importés et leur vague est gardée : elle se
                rattachera dès qu’elle sera déclarée sur l’épreuve. D’ici là, ils partent à l’heure
                de départ de l’épreuve.
              </p>
              <ul className="cr-facts">
                {current.unknownWaves.shown.map((group) => (
                  <li key={`${group.raceName}|${group.wave}`} className="cr-fact">
                    <span className="cr-fact-value">
                      {group.raceName} · {group.wave}
                    </span>
                    <span className="or-row-meta">
                      {group.rows} {group.rows > 1 ? 'lignes' : 'ligne'}
                    </span>
                  </li>
                ))}
              </ul>
              {current.unknownWaves.groups <= current.unknownWaves.shown.length ? null : (
                <p className="pk-field-hint">
                  {current.unknownWaves.shown.length} vagues sur {current.unknownWaves.groups}.
                  Vérifiez que la colonne Vague est la bonne.
                </p>
              )}
            </>
          )}
          <p className="pk-field-hint">
            Les lignes à corriger ne sont pas importées : corrigez votre fichier et relancez. Une
            personne déjà présente n’est jamais doublée, seuls son dossard et sa vague se
            complètent. Une case vide n’efface rien.
          </p>
          <div className="or-inline-form">
            <CommitImportForm
              scope={scope}
              importId={current.id}
              created={effects?.created ?? 0}
              updated={effects?.updated ?? 0}
            />
            <DiscardImportForm scope={scope} importId={current.id} />
          </div>
        </section>
      ) : canImport ? null : (
        <p className="pk-body st-readonly">
          Un propriétaire ou un administrateur importe la liste.
        </p>
      )}

      {edition === null ? null : (
        <>
          {races.length < 2 ? null : (
            <nav aria-label="Épreuves" className="st-events">
              <Link
                href={href({})}
                className="st-event"
                aria-current={race === null ? 'page' : undefined}
              >
                Toutes
              </Link>
              {races.map((candidate) => (
                <Link
                  key={candidate.id}
                  href={href({ race: candidate.slug })}
                  className="st-event"
                  aria-current={candidate.id === race?.id ? 'page' : undefined}
                >
                  {candidate.name}
                </Link>
              ))}
            </nav>
          )}

          <NavTabs
            label="Volets de la liste"
            className="or-subnav"
            tabs={panels.map((item) => ({
              href: href({ race: race?.slug, panel: item.panel }),
              label: item.label,
              current: item.panel === panel,
            }))}
          />

          {adoption.length === 0 ? null : (
            <section aria-labelledby="participants-adoption" className="or-card">
              <h2 id="participants-adoption" className="pk-h2">
                Sur PLUKA
              </h2>
              <ul className="cr-facts">
                {races
                  .filter((candidate) => race === null || candidate.id === race.id)
                  .map((candidate) => {
                    const line = adoption.find((item) => item.raceId === candidate.id);
                    return line === undefined ? null : (
                      <AdoptionLine
                        key={candidate.id}
                        name={races.length > 1 ? candidate.name : null}
                        adoption={line}
                        inviting={inviting}
                      />
                    );
                  })}
              </ul>
              <p className="pk-field-hint">
                Des nombres, jamais qui : vous ne voyez ni les Plans, ni la Nutrition, ni
                l’Assistance de vos participants. Sous 10 participants activés sur une épreuve, ces
                chiffres restent masqués.
              </p>
            </section>
          )}

          {insights.every(({ view }) => view === null) ? null : (
            <section aria-labelledby="participants-questions" className="or-card">
              <h2 id="participants-questions" className="pk-h2">
                Ce que vos participants cherchent
              </h2>
              <p className="pk-field-hint">
                Les questions posées à PLUKA ces 7 derniers jours, regroupées. Aucune question
                individuelle ni identité n’est montrée, et un regroupement de moins de 10
                participants ne s’affiche pas.
              </p>
              {query.fait === 'reponse-publiee' ? (
                <p className="pk-body st-notice" role="status">
                  Réponse publiée : vos coureurs la voient dans Course, et PLUKA s’en sert pour
                  répondre aux prochaines questions.
                </p>
              ) : null}
              {insights.map(({ race: candidate, view }) =>
                view === null ? null : (
                  <QuestionInsights
                    key={candidate.id}
                    raceName={races.length > 1 ? candidate.name : null}
                    insights={view}
                    informationHref={courseHref(organizationId, 'informations', {
                      event: event?.slug,
                      year: edition?.year,
                      race: candidate.slug,
                    })}
                    sourcesHref={courseHref(organizationId, 'sources', {
                      event: event?.slug,
                      year: edition?.year,
                    })}
                    answer={
                      permissions.canEdit
                        ? {
                            organizationId,
                            selection,
                            raceId: candidate.id,
                            equipmentHref: courseHref(organizationId, 'epreuves', {
                              event: event?.slug,
                              year: edition?.year,
                              race: candidate.slug,
                              panel: 'materiel',
                            }),
                          }
                        : null
                    }
                  />
                ),
              )}
            </section>
          )}

          {panel === 'vagues' ? (
            <section aria-labelledby="participants-waves" className="or-card">
              <h2 id="participants-waves" className="pk-h2">
                Vagues de départ
              </h2>
              <p className="pk-body">
                Une vague a un nom et une heure de départ. C’est une information officielle : vos
                coureurs la voient, et leur Plan part de cette heure.
              </p>
              {races
                .filter((candidate) => race === null || candidate.id === race.id)
                .map((candidate) => {
                  const start = civilMoment(candidate.startDatetime, candidate.timezone);
                  const ofRace = waves.filter((wave) => wave.raceId === candidate.id);
                  const declared = ofRace.filter((wave) => wave.waveId !== null);
                  const pending = ofRace.filter((wave) => wave.waveId === null);
                  return (
                    <div key={candidate.id} className="pa-waves">
                      {races.length > 1 ? <h3 className="pk-label">{candidate.name}</h3> : null}
                      {declared.length === 0 && pending.length === 0 ? (
                        <p className="pk-field-hint">
                          Aucune vague : tous partent à l’heure de l’épreuve.
                        </p>
                      ) : (
                        <ul className="cr-facts">
                          {declared.map((wave) => {
                            const moment =
                              wave.startDatetime === null
                                ? start
                                : civilMoment(wave.startDatetime, candidate.timezone);
                            return (
                              <li key={wave.waveId} className="cr-fact">
                                <span className="cr-fact-value">{wave.name}</span>
                                <span className="or-row-meta">
                                  {`Départ le ${moment.day.split('-').reverse().join('/')} à ${moment.time} · ${plural(wave.participants, 'inscrit', 'inscrits')}`}
                                </span>
                                {canImport && wave.waveId !== null ? (
                                  <div className="cr-fact-actions">
                                    <StartWaveForm
                                      scope={scope}
                                      raceId={candidate.id}
                                      waveId={wave.waveId}
                                      timeZone={candidate.timezone}
                                      name={wave.name}
                                      day={moment.day}
                                      time={moment.time}
                                      participants={wave.participants}
                                    />
                                    <DeleteStartWaveForm
                                      scope={scope}
                                      waveId={wave.waveId}
                                      name={wave.name}
                                      participants={wave.participants}
                                    />
                                  </div>
                                ) : null}
                              </li>
                            );
                          })}
                          {pending.map((wave) => (
                            <li key={`a-declarer-${wave.name}`} className="cr-fact">
                              <span className="cr-fact-value">{wave.name}</span>
                              <span className="or-row-meta">
                                {`À déclarer · ${plural(wave.participants, 'inscrit', 'inscrits')} venus de votre fichier`}
                              </span>
                              {canImport ? (
                                <StartWaveForm
                                  scope={scope}
                                  raceId={candidate.id}
                                  timeZone={candidate.timezone}
                                  name={wave.name}
                                  day={start.day}
                                  time={start.time}
                                  participants={wave.participants}
                                />
                              ) : null}
                            </li>
                          ))}
                        </ul>
                      )}
                      {canImport ? (
                        <StartWaveForm
                          scope={scope}
                          raceId={candidate.id}
                          timeZone={candidate.timezone}
                          name=""
                          day={start.day}
                          time={start.time}
                          participants={0}
                        />
                      ) : null}
                    </div>
                  );
                })}
              {canImport ? null : (
                <p className="pk-body st-readonly">
                  Un propriétaire ou un administrateur déclare les vagues.
                </p>
              )}
            </section>
          ) : (
            <section aria-labelledby="participants-list" className="or-card">
              <h2 id="participants-list" className="pk-h2">
                {panel === 'retires' ? 'Retirés' : panel === 'a-verifier' ? 'À vérifier' : 'Liste'}
              </h2>

              {canImport && current === null && panel === 'tous' ? (
                <div className="or-adds">
                  <details className="st-details or-add" open={list.total === 0}>
                    <summary className="pk-btn pk-button-secondary">Importer des inscrits</summary>
                    <ImportFileForm scope={scope} editionId={edition.id} />
                  </details>
                  {referral === null || !referral.active ? null : (
                    <details className="st-details or-add">
                      <summary className="pk-btn pk-button-secondary">
                        Lien pour votre confirmation d’inscription
                      </summary>
                      <p className="pk-body">
                        Ajoutez ce lien à l’e-mail ou à la page de confirmation de votre
                        inscription. Vos inscrits y retrouvent leur épreuve et préparent leur course
                        avec PLUKA ; les Race Pass achetés par ce lien vous sont attribués. Le prix
                        est le même pour eux.
                      </p>
                      <label className="pk-field-label" htmlFor="referral-link">
                        Votre lien
                      </label>
                      <input
                        id="referral-link"
                        className="pk-input"
                        readOnly
                        value={referralLink(referral.code)}
                      />
                      <label className="pk-field-label" htmlFor="referral-text">
                        Texte prêt à coller
                      </label>
                      <textarea
                        id="referral-text"
                        className="pk-input"
                        readOnly
                        rows={4}
                        value={`Préparez votre course avec PLUKA : temps de passage, barrières horaires, ravitos, nutrition et assistance, construits sur le parcours officiel de ${event?.name ?? 'notre course'}. ${referralLink(referral.code)}`}
                      />
                      <p className="pk-field-hint">Code de l’édition : {referral.code}</p>
                    </details>
                  )}
                  {inviting && list.total > 0 ? (
                    <details className="st-details or-add">
                      <summary className="pk-btn pk-button-secondary">
                        Inviter les participants
                      </summary>
                      <p className="pk-body">
                        Chaque participant reçoit un lien personnel, valable jusqu’au départ de son
                        épreuve. Son espace est déjà prérempli : il choisit son objectif et obtient
                        son Plan.
                      </p>
                      <p className="pk-field-hint">
                        {included
                          ? 'L’accès complet à la préparation leur est offert par votre organisation.'
                          : 'L’accès premium n’est pas inclus pour cette édition : ils démarrent avec la version gratuite.'}{' '}
                        Seules les épreuves publiées et pas encore parties sont concernées. Ne sont
                        pas invités : un participant retiré, déjà sur PLUKA, qui a refusé d’être
                        contacté, ou de moins de 15 ans d’après sa date de naissance.
                      </p>
                      {remindable === 0 ? null : (
                        <>
                          <p className="pk-field-hint">
                            Relancer : un rappel aux invités qui n’ont pas activé PLUKA depuis 7
                            jours au moins. Trois relances au plus par participant, jamais après le
                            départ de son épreuve.
                          </p>
                          <RemindInvitationsForm
                            scope={scope}
                            editionId={edition.id}
                            label={`Relancer ${plural(remindable, 'participant', 'participants')}`}
                          />
                        </>
                      )}
                      {invitable === 0 ? (
                        <p className="pk-field-hint">
                          Tous les participants avec une adresse sont déjà invités ou sur PLUKA.
                        </p>
                      ) : (
                        <SendInvitationsForm
                          scope={scope}
                          editionId={edition.id}
                          label={`Inviter ${plural(invitable, 'participant', 'participants')}`}
                        />
                      )}
                    </details>
                  ) : null}
                  {list.total === 0 ? null : (
                    // Un lien simple, jamais préchargé : chaque export est inscrit au journal (0157).
                    <a
                      href={`/org/${organizationId}/participants/export?${new URLSearchParams({
                        ...(event === null ? {} : { evenement: event.slug }),
                        edition: String(edition.year),
                      }).toString()}`}
                      className="pk-btn pk-button-secondary"
                      download
                    >
                      Exporter la liste (CSV)
                    </a>
                  )}
                </div>
              ) : null}

              {panel === 'a-verifier' && canImport ? (
                <p className="pk-field-hint">
                  Ces dossards apparaissent plusieurs fois : ouvrez Corriger sur chaque ligne.
                </p>
              ) : null}

              {panel === 'tous' &&
              list.partnerSales.pending + list.partnerSales.granted + list.partnerSales.conflict >
                0 ? (
                <p className="pk-field-hint">
                  Option PLUKA :{' '}
                  {plural(list.partnerSales.granted, 'Race Pass activé', 'Race Pass activés')}
                  {list.partnerSales.pending === 0
                    ? ''
                    : `, ${String(list.partnerSales.pending)} en attente d’activation`}
                  {list.partnerSales.conflict === 0
                    ? ''
                    : `, ${String(list.partnerSales.conflict)} en conflit : le participant avait déjà acheté son Race Pass, l’option est à lui rembourser`}
                  .
                </p>
              ) : null}

              {panel === 'tous' && pendingWaves > 0 ? (
                <p className="pk-field-hint">
                  {plural(
                    pendingWaves,
                    'participant attend que sa vague soit déclarée.',
                    'participants attendent que leur vague soit déclarée.',
                  )}
                </p>
              ) : null}

              {panel === 'retires' ? (
                <p className="pk-field-hint">
                  Ils ne sont plus dans la liste et leur trace est gardée. Un import ne les rétablit
                  pas.
                </p>
              ) : null}

              {panel !== 'retires' && shown.length === 0 ? (
                <p className="pk-field-hint">
                  {race === null
                    ? `Aucun participant pour l’édition ${String(edition.year)}.`
                    : `Aucun participant sur ${race.name}.`}
                </p>
              ) : (
                <>
                  {panel === 'retires' ? null : (
                    <form
                      method="get"
                      action={`/org/${organizationId}/participants`}
                      className="pa-filters"
                      role="search"
                      aria-label="Chercher un participant"
                    >
                      {event === null ? null : (
                        <input type="hidden" name="evenement" value={event.slug} />
                      )}
                      <input type="hidden" name="edition" value={String(edition.year)} />
                      {race === null ? null : (
                        <input type="hidden" name="epreuve" value={race.slug} />
                      )}
                      {panel === 'tous' ? null : <input type="hidden" name="volet" value={panel} />}
                      <span className="pa-filter">
                        <label className="pk-field-label" htmlFor="participants-q">
                          Chercher
                        </label>
                        <input
                          id="participants-q"
                          className="pk-input"
                          type="search"
                          name="q"
                          defaultValue={search}
                          placeholder={canImport ? 'Nom, e-mail ou dossard' : 'Nom ou dossard'}
                          maxLength={100}
                        />
                      </span>
                      {statuses.length <= 1 ? null : (
                        <span className="pa-filter">
                          <label className="pk-field-label" htmlFor="participants-statut">
                            Statut
                          </label>
                          <select
                            id="participants-statut"
                            className="pk-input"
                            name="statut"
                            defaultValue={status ?? ''}
                          >
                            <option value="">Tous les statuts</option>
                            {statuses.map((entry) => (
                              <option key={entry.status} value={entry.status}>
                                {`${PARTICIPANT_STATUS_LABELS[entry.status]} (${String(entry.count)})`}
                              </option>
                            ))}
                          </select>
                        </span>
                      )}
                      <button type="submit" className="pk-btn pk-button-secondary">
                        Filtrer
                      </button>
                      {filtering ? (
                        <Link href={listHref({ filters: false, page: 1 })} className="pk-link">
                          Effacer
                        </Link>
                      ) : null}
                    </form>
                  )}
                  {panel === 'retires' ? null : (
                    <p className="pk-field-hint" role="status">
                      {filtering
                        ? filtered.length === 0
                          ? 'Aucun participant ne correspond.'
                          : `${plural(filtered.length, 'participant correspond', 'participants correspondent')} sur ${String(shown.length)}.`
                        : paged.pages > 1
                          ? `${String(shown.length)} participants, par pages de 50.`
                          : null}
                    </p>
                  )}
                  {panel !== 'retires' && paged.items.length === 0 ? null : (
                    <div className="pa-head" aria-hidden="true">
                      <span>Participant</span>
                      <span>Épreuve</span>
                      <span>Dossard</span>
                      <span>Vague</span>
                      <span>Inscrit le</span>
                      <span>Statut</span>
                      <span />
                    </div>
                  )}
                  <ul className="pa-rows">
                    {panel === 'retires'
                      ? withdrawn.map((participant) => (
                          <li key={participant.id} className="pa-row">
                            <span className="pa-name">
                              <span className="cr-fact-value">{fullName(participant)}</span>
                            </span>
                            <Cell label="Épreuve" value={participant.raceName} />
                            <Cell label="Dossard" value={participant.bib} />
                            <Cell label="Vague" value={null} />
                            <RegistrationCell registration={null} />
                            <span className="pa-badges">
                              <StatusBadge tone="neutral">Retiré</StatusBadge>
                            </span>
                            {canImport ? (
                              <WithdrawForm
                                scope={scope}
                                participantRaceId={participant.id}
                                withdrawn={false}
                              />
                            ) : null}
                          </li>
                        ))
                      : paged.items.map((participant) => {
                          const wave = participant.waveName ?? participant.declaredWaveName;

                          return (
                            <li
                              key={participant.id}
                              className={participant.bibConflict ? 'pa-row pa-flagged' : 'pa-row'}
                            >
                              <span className="pa-name">
                                <span className="cr-fact-value">{fullName(participant)}</span>
                                {participant.email === null ? null : (
                                  <span className="or-row-meta">{participant.email}</span>
                                )}
                                {participant.bibConflict ? (
                                  <span className="pa-flag">
                                    Dossard {participant.bib} en double
                                  </span>
                                ) : null}
                                {canImport && sharedEmergency.has(participant.id) ? (
                                  <EmergencyContactReveal participantRaceId={participant.id} />
                                ) : null}
                              </span>
                              <Cell label="Épreuve" value={participant.raceName} />
                              <Cell label="Dossard" value={participant.bib} />
                              <Cell
                                label="Vague"
                                value={
                                  participant.declaredWaveName === null
                                    ? participant.waveName
                                    : `${participant.declaredWaveName} (à déclarer)`
                                }
                              />
                              <RegistrationCell registration={participant.registration} />
                              <span className="pa-badges">
                                {participant.bibConflict ? (
                                  <StatusBadge tone="warning">À vérifier</StatusBadge>
                                ) : null}
                                {participant.partnerSale === null ? null : (
                                  <StatusBadge
                                    tone={
                                      participant.partnerSale === 'granted'
                                        ? 'success'
                                        : participant.partnerSale === 'conflict'
                                          ? 'warning'
                                          : 'neutral'
                                    }
                                  >
                                    {PARTNER_SALE_LABELS[participant.partnerSale]}
                                  </StatusBadge>
                                )}
                                {(() => {
                                  const invitation = participant.activated
                                    ? undefined
                                    : invitationOf.get(participant.id);
                                  const badge =
                                    invitation === undefined
                                      ? null
                                      : invitation.sendFailed
                                        ? { label: 'Envoi en échec', tone: 'warning' as const }
                                        : (INVITATION_BADGES[invitation.status] ?? null);

                                  return participant.activated ? (
                                    <StatusBadge tone="success">Sur PLUKA</StatusBadge>
                                  ) : declined.has(participant.id) ? (
                                    <StatusBadge tone="neutral">
                                      A refusé d’être contacté
                                    </StatusBadge>
                                  ) : (
                                    <StatusBadge tone={badge?.tone ?? 'neutral'}>
                                      {badge?.label ?? 'Importé'}
                                    </StatusBadge>
                                  );
                                })()}
                              </span>
                              {canImport ? (
                                // La clé referme le panneau dès que la valeur enregistrée change.
                                <ParticipantCorrection
                                  key={`${participant.bib ?? ''}|${wave ?? ''}`}
                                  scope={scope}
                                  participantRaceId={participant.id}
                                  bib={participant.bib}
                                  wave={wave}
                                  waves={list.waveOptions.filter(
                                    (option) => option.raceId === participant.raceId,
                                  )}
                                  canWithdraw={!participant.activated}
                                  invite={
                                    inviting &&
                                    !participant.activated &&
                                    participant.email !== null &&
                                    !declined.has(participant.id) ? (
                                      <SendInvitationsForm
                                        scope={scope}
                                        editionId={edition.id}
                                        participantRaceId={participant.id}
                                        label={
                                          invitationOf.has(participant.id)
                                            ? 'Renvoyer l’invitation'
                                            : 'Inviter'
                                        }
                                      />
                                    ) : undefined
                                  }
                                />
                              ) : null}
                            </li>
                          );
                        })}
                  </ul>
                  {panel === 'retires' || paged.pages <= 1 ? null : (
                    <nav className="pa-pages" aria-label="Pages de la liste">
                      {paged.page > 1 ? (
                        <Link href={pageHref(paged.page - 1)} className="pk-link">
                          ← Précédents
                        </Link>
                      ) : (
                        <span />
                      )}
                      <span className="pk-field-hint">
                        {`Page ${String(paged.page)} sur ${String(paged.pages)}`}
                      </span>
                      {paged.page < paged.pages ? (
                        <Link href={pageHref(paged.page + 1)} className="pk-link">
                          Suivants →
                        </Link>
                      ) : (
                        <span />
                      )}
                    </nav>
                  )}
                  {panel === 'retires' || list.total <= list.participants.length ? null : (
                    <p className="pk-field-hint">
                      Les {list.participants.length} premiers sur {list.total}.
                    </p>
                  )}
                </>
              )}
            </section>
          )}
        </>
      )}
    </CourseFrame>
  );
}
