import {
  DomainError,
  getAskConversation,
  type AskCitationView,
  type AskMessageView,
} from '@pluka/domain';
import { TrustBadge } from '@pluka/ui';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AskComposer } from '@/components/ask-composer';
import { askContext } from '@/lib/ask';
import { askHref } from '@/lib/ask-href';
import type { Session } from '@/lib/session';

/**
 * Demander à PLUKA — 00_PRODUCT_SPEC §22 ; 05_ROUTES_FLOWS §12.7 ; migration
 * 0138 ; prototype, panneau `askOpen`.
 *
 * Une même vue pour la page et le tiroir. Une conversation se lit dans
 * l'ordre ; chaque réponse dit d'où elle vient : la source, le document, la
 * page ou l'article, la date. Une réponse non trouvée ou indisponible le dit,
 * sans rien inventer.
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

function Citation({ citation }: { readonly citation: AskCitationView }) {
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

function Message({ message }: { readonly message: AskMessageView }) {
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
            {message.citations.map((citation, index) => (
              <Citation key={index} citation={citation} />
            ))}
          </ul>
        </div>
      )}
    </li>
  );
}

/** La conversation, dans l'ordre. Exportée pour les tests de rendu. */
export function AskThread({ messages }: { readonly messages: readonly AskMessageView[] }) {
  return (
    <ol className="ak-thread" aria-label="Conversation">
      {messages.map((message) => (
        <Message key={message.id} message={message} />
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

      {shown === null ? null : <AskThread messages={shown.messages} />}

      <AskComposer
        participantRaceId={participantRaceId}
        conversationId={shown?.id ?? null}
        pending={shown?.pending ?? false}
        inDrawer={inDrawer}
      />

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
