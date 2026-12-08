import {
  DomainError,
  can,
  getAskConversation,
  resolveEntitlements,
  type AskCitationView,
  type AskMessageView,
  type AskPersonalSourceView,
} from '@pluka/domain';
import { TrustBadge } from '@pluka/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AskComposer } from '@/components/ask-composer';
import { askContext } from '@/lib/ask';
import { askHref } from '@/lib/ask-href';
import { planContext } from '@/lib/plan';
import type { Session } from '@/lib/session';

/**
 * Demander à PLUKA — 00_PRODUCT_SPEC §22 ; 05_ROUTES_FLOWS §12.7 ; migration
 * 0138 ; prototype, panneau `askOpen`.
 *
 * Une même vue pour la page et le tiroir. Une conversation se lit dans
 * l'ordre ; chaque réponse dit d'où elle vient : la source, le document, la
 * page ou l'article, la date. Une réponse non trouvée ou indisponible le dit,
 * sans rien inventer.
 *
 * Tranche 2 (0144) : avec le Race Pass, PLUKA+ ou Organizer Included, une
 * réponse peut citer le Plan du coureur, sa nutrition, ses sacs, son
 * assistance ou ses Conditions ; la citation dit de quelle version ou de
 * quelle prévision il s'agit. Le Free le découvre par une ligne discrète.
 */

const SOURCE_TYPE_LABELS: Readonly<Record<string, string>> = {
  pdf: 'Document PDF',
  url: 'Page web',
  gpx: 'Trace GPX',
  organizer_input: 'Saisie de l’organisation',
};

function pagesOf(citation: AskCitationView): string | null {
  if (citation.pageStart === null) return null;
  return citation.pageEnd === null || citation.pageEnd === citation.pageStart
    ? `page ${String(citation.pageStart)}`
    : `pages ${String(citation.pageStart)} à ${String(citation.pageEnd)}`;
}

function dateOf(day: string | null): string | null {
  if (day === null) return null;
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}

const PERSONAL_LABELS: Readonly<Record<AskPersonalSourceView, string>> = {
  plan: 'Ton Plan',
  nutrition: 'Ta nutrition',
  bags: 'Tes sacs',
  assistance: 'Ton assistance',
  conditions: 'Tes Conditions',
};

function personalHref(participantRaceId: string, source: AskPersonalSourceView): string {
  const base = `/courses/${participantRaceId}`;
  switch (source) {
    case 'plan':
    case 'nutrition':
      return `${base}/plan`;
    case 'bags':
      return `${base}/preparation`;
    case 'assistance':
      return `${base}/assistance`;
    case 'conditions':
      return `${base}/plan/conditions`;
  }
}

function dayOf(instant: string | null): string | null {
  return instant === null ? null : dateOf(instant.slice(0, 10));
}

function PersonalCitation({
  citation,
  source,
  participantRaceId,
}: {
  readonly citation: AskCitationView;
  readonly source: AskPersonalSourceView;
  readonly participantRaceId: string | null;
}) {
  const label = PERSONAL_LABELS[source];
  const forecast = dayOf(citation.forecastFetchedAt);
  const where =
    source === 'conditions'
      ? forecast === null
        ? 'prévision pas encore disponible'
        : `prévision du ${forecast}`
      : citation.planVersion === null
        ? null
        : `Plan version ${String(citation.planVersion)}${citation.planGeneratedAt === null ? '' : ` du ${dayOf(citation.planGeneratedAt) ?? ''}`}`;

  return (
    <li className="ak-citation ak-citation-personal">
      <span className="ak-citation-title">
        {participantRaceId === null ? (
          label
        ) : (
          <Link href={personalHref(participantRaceId, source)}>{label}</Link>
        )}
      </span>
      {where === null ? null : <span className="ak-citation-where">{where}</span>}
    </li>
  );
}

function Citation({
  citation,
  participantRaceId,
}: {
  readonly citation: AskCitationView;
  readonly participantRaceId: string | null;
}) {
  if (citation.personalSource !== null) {
    return (
      <PersonalCitation
        citation={citation}
        source={citation.personalSource}
        participantRaceId={participantRaceId}
      />
    );
  }
  const where = [
    citation.sourceType === null ? null : (SOURCE_TYPE_LABELS[citation.sourceType] ?? null),
    pagesOf(citation),
    citation.sectionLabel,
    dateOf(citation.date),
  ].filter((part): part is string => part !== null);
  const title = citation.title ?? 'Information de la course';

  return (
    <li className="ak-citation">
      <span className="ak-citation-title">
        {citation.url === null ? (
          title
        ) : (
          <a href={citation.url} target="_blank" rel="noopener noreferrer">
            {title}
          </a>
        )}
      </span>
      {citation.trustLevel === null ? null : <TrustBadge level={citation.trustLevel} />}
      {where.length === 0 ? null : <span className="ak-citation-where">{where.join(' · ')}</span>}
      {citation.excerpt === null ? null : <q className="ak-citation-excerpt">{citation.excerpt}</q>}
    </li>
  );
}

/**
 * Deux faits tirés du même document (les deux vagues d'un départ, par exemple)
 * donneraient deux lignes identiques : une seule suffit. Les citations restent
 * toutes en base ; seul l'affichage les regroupe.
 */
export function distinctCitations(
  citations: readonly AskCitationView[],
): readonly AskCitationView[] {
  const seen = new Set<string>();
  return citations.filter((citation) => {
    const key = JSON.stringify([
      citation.personalSource,
      citation.personalSource === null ? null : citation.planVersion,
      citation.personalSource === null ? null : citation.forecastFetchedAt,
      citation.sourceType,
      citation.title,
      citation.url,
      citation.date,
      citation.pageStart,
      citation.pageEnd,
      citation.sectionLabel,
      citation.excerpt,
      citation.trustLevel,
    ]);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function Message({
  message,
  participantRaceId,
}: {
  readonly message: AskMessageView;
  readonly participantRaceId: string | null;
}) {
  if (message.role === 'user') {
    return (
      <li className="ak-message ak-question">
        <span className="pk-label">Toi</span>
        <p>{message.content}</p>
        {message.answerStatus === 'pending' ? (
          <p className="ak-pending" role="status">
            PLUKA cherche dans les informations de ta course…
          </p>
        ) : null}
      </li>
    );
  }
  return (
    <li className="ak-message ak-answer">
      <span className="pk-label">PLUKA</span>
      <p>{message.content}</p>
      {message.citations.length === 0 ? null : (
        <div className="ak-sources">
          <span className="pk-label">Sources</span>
          <ul className="ak-citations">
            {distinctCitations(message.citations).map((citation, index) => (
              <Citation key={index} citation={citation} participantRaceId={participantRaceId} />
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

/** La conversation, dans l'ordre. Exportée pour les tests de rendu. */
export function AskThread({
  messages,
  participantRaceId = null,
}: {
  readonly messages: readonly AskMessageView[];
  readonly participantRaceId?: string | null;
}) {
  return (
    <ol className="ak-thread" aria-label="Conversation">
      {messages.map((message) => (
        <Message key={message.id} message={message} participantRaceId={participantRaceId} />
      ))}
    </ol>
  );
}

export async function AskView({
  session,
  participantRaceId,
  conversationId,
  fresh,
  inDrawer,
}: {
  readonly session: Session;
  readonly participantRaceId: string;
  readonly conversationId: string | null;
  readonly fresh: boolean;
  readonly inDrawer: boolean;
}) {
  const uuid = /^[0-9a-f-]{36}$/i;
  const conversation = await getAskConversation(askContext(session), {
    participantRaceId,
    conversationId: conversationId !== null && uuid.test(conversationId) ? conversationId : null,
  }).catch((error: unknown) => {
    // La course d'un autre est introuvable, jamais interdite (03 §120).
    if (error instanceof DomainError && error.code === 'not_found') notFound();
    throw error;
  });

  // 04 §84 : le serveur décide ; la participation est déjà vérifiée ci-dessus.
  const personal = can(
    await resolveEntitlements(planContext(session), { participantRaceId }),
    'ask.personal_context',
  ).allowed;

  const shown = fresh ? null : conversation;
  const others = (conversation?.conversations ?? []).filter((item) => item.id !== shown?.id);

  return (
    <div className={inDrawer ? 'ak-page ak-in-drawer' : 'ak-page'}>
      <header className="ak-intro">
        <h1 id="ak-title" className="ak-title">
          Demander à PLUKA
        </h1>
        <p className="ak-lede">
          Une question sur ta course : règlement, matériel, ravitaillements, horaires. PLUKA ne
          calcule ni allure ni stratégie, et ne remplace pas l’organisation.
        </p>
      </header>

      {shown === null ? null : (
        <AskThread messages={shown.messages} participantRaceId={participantRaceId} />
      )}

      <AskComposer
        participantRaceId={participantRaceId}
        conversationId={shown?.id ?? null}
        pending={shown?.pending ?? false}
        inDrawer={inDrawer}
      />

      {personal ? null : (
        <p className="ak-upsell">
          Avec le Race Pass, PLUKA répond aussi à partir de ton Plan, de ton assistance et des
          Conditions à J-14.{' '}
          <Link href={`/offre?course=${participantRaceId}`}>Voir le Race Pass</Link>
        </p>
      )}

      {shown === null && others.length === 0 ? null : (
        <nav aria-label="Tes conversations" className="ak-history">
          {shown === null ? null : (
            <Link href={askHref(participantRaceId, { fresh: true })} replace className="ak-new">
              Nouvelle question
            </Link>
          )}
          {others.length === 0 ? null : (
            <>
              <span className="pk-label">Tes questions précédentes</span>
              <ul className="ak-history-list">
                {others.map((item) => (
                  <li key={item.id}>
                    <Link href={askHref(participantRaceId, { conversationId: item.id })} replace>
                      {item.title ?? 'Conversation'}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </nav>
      )}
    </div>
  );
}
