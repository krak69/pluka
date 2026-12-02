import type {
  CommunityModerationItem,
  CommunityModerationQueue,
  CommunityReportedItem,
} from '@pluka/domain';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { HideForm, ModerationButton } from '@/app/(shell)/communaute/moderation-forms';
import { CommunityText } from '@/components/community-text';
import { Icon } from '@/components/icon';
import {
  COMMUNITY_REPORT_REASON_LABELS,
  communityThreadHref,
  communityWhen,
  type CommunityReportReason,
} from '@/lib/community-format';

/**
 * La file de modération d'une édition — 03_PRIVACY_RLS §55 ; 05_ROUTES_FLOWS
 * §6.5 ; 0116.
 *
 * Deux listes : ce qui est signalé, un contenu par carte avec tous ses
 * signalements, et ce qui est masqué. Un signalement dit son motif, ses
 * précisions et sa date, jamais qui l'a fait. Un contenu supprimé par son
 * auteur n'a plus de texte : il ne reste que ses signalements à clore.
 */

/** Le motif le plus signalé, proposé au moment de masquer ; le plus ancien à égalité. */
function mostReported(item: CommunityReportedItem): CommunityReportReason | null {
  const counts = new Map<CommunityReportReason, number>();
  for (const report of item.reports) {
    counts.set(report.reason, (counts.get(report.reason) ?? 0) + 1);
  }
  let best: CommunityReportReason | null = null;
  for (const [reason, count] of counts) {
    if (best === null || count > (counts.get(best) ?? 0)) best = reason;
  }
  return best;
}

function plural(count: number, one: string, many: string): string {
  return `${String(count)} ${count > 1 ? many : one}`;
}

/** Le lien vers le contenu dans sa discussion : la réponse visée, ou le sujet. */
function discussionHref(item: CommunityModerationItem): string {
  return item.postId === null
    ? communityThreadHref(item.threadId)
    : `${communityThreadHref(item.threadId)}#reponse-${item.postId}`;
}

function ItemHead({
  item,
  children,
}: {
  readonly item: CommunityModerationItem;
  readonly children?: ReactNode;
}) {
  return (
    <div className="md-item-head">
      <span className="pk-label md-kind">{item.kind === 'thread' ? 'Sujet' : 'Réponse'}</span>
      {item.kind === 'post' && item.threadTitle !== null ? (
        <span className="md-context">dans «&nbsp;{item.threadTitle}&nbsp;»</span>
      ) : null}
      {children}
    </div>
  );
}

function ItemContent({
  item,
  now,
  timeZone,
}: {
  readonly item: CommunityModerationItem;
  readonly now: Date;
  readonly timeZone: string;
}) {
  if (item.status === 'deleted') {
    return (
      <p className="md-gone">
        Supprimé par son auteur&nbsp;: le contenu a disparu pour tous, il ne se rétablit pas.
      </p>
    );
  }
  return (
    <>
      {item.kind === 'thread' && item.threadTitle !== null ? (
        <p className="md-title">{item.threadTitle}</p>
      ) : null}
      <p className="md-byline">
        {item.authorLabel} · {communityWhen(item.createdAt, now, timeZone)}
      </p>
      {item.body === null || item.body === '' ? null : (
        <div className="md-body">
          <CommunityText text={item.body} />
        </div>
      )}
    </>
  );
}

function ReportedCard({
  item,
  now,
  timeZone,
}: {
  readonly item: CommunityReportedItem;
  readonly now: Date;
  readonly timeZone: string;
}) {
  return (
    <li className="md-item">
      <ItemHead item={item}>
        <span className="md-flag">
          {plural(item.reports.length, 'signalement', 'signalements')}
        </span>
        {item.status === 'hidden' ? <span className="md-state">Déjà masqué</span> : null}
      </ItemHead>
      <ItemContent item={item} now={now} timeZone={timeZone} />

      <ul className="md-reports" aria-label="Signalements">
        {item.reports.map((report) => (
          <li key={report.reportId} className="md-report">
            <span className="md-reason">{COMMUNITY_REPORT_REASON_LABELS[report.reason]}</span>
            <span className="md-when">{communityWhen(report.createdAt, now, timeZone)}</span>
            {report.details === null ? null : <q className="md-details">{report.details}</q>}
          </li>
        ))}
      </ul>

      <div className="md-actions">
        {item.status === 'published' ? (
          <>
            <HideForm
              threadId={item.threadId}
              postId={item.postId}
              suggested={mostReported(item)}
            />
            <ModerationButton gesture="keep" threadId={item.threadId} postId={item.postId} />
          </>
        ) : (
          // Masquer clôt les signalements sans toucher à un contenu déjà masqué ou supprimé (0116).
          <ModerationButton
            gesture="hide"
            threadId={item.threadId}
            postId={item.postId}
            label="Clore les signalements"
          />
        )}
        {item.status === 'deleted' ? null : (
          <Link href={discussionHref(item)} className="md-open">
            Voir dans la discussion
            <Icon name="ArrowRight" size={16} />
          </Link>
        )}
      </div>
    </li>
  );
}

/** Un contenu masqué : ici, et dans la vue « Masqués » de la Communauté. */
export function HiddenCard({
  item,
  now,
  timeZone,
}: {
  readonly item: CommunityModerationItem;
  readonly now: Date;
  readonly timeZone: string;
}) {
  return (
    <li className="md-item md-item-hidden">
      <ItemHead item={item}>
        <span className="md-state">Masqué {communityWhen(item.changedAt, now, timeZone)}</span>
      </ItemHead>
      <ItemContent item={item} now={now} timeZone={timeZone} />
      {/* Le motif que voit l'auteur (0117) ; un masquage plus ancien n'en a pas. */}
      <p className="md-reason-line">
        Motif&nbsp;:{' '}
        <strong>
          {item.hiddenReason === null
            ? 'non précisé'
            : COMMUNITY_REPORT_REASON_LABELS[item.hiddenReason]}
        </strong>
        {item.hiddenNote === null ? null : (
          <>
            {' '}
            — <q className="md-details">{item.hiddenNote}</q>
          </>
        )}
      </p>
      <div className="md-actions">
        <ModerationButton gesture="restore" threadId={item.threadId} postId={item.postId} />
        <Link href={discussionHref(item)} className="md-open">
          Voir dans la discussion
          <Icon name="ArrowRight" size={16} />
        </Link>
      </div>
    </li>
  );
}

export function ModerationQueue({
  queue,
  now,
  timeZone,
}: {
  readonly queue: CommunityModerationQueue;
  readonly now: Date;
  readonly timeZone: string;
}) {
  return (
    <>
      <section className="or-card md-section" aria-labelledby="md-reported-title">
        <div className="md-section-head">
          <h2 id="md-reported-title" className="pk-h2">
            À traiter
          </h2>
          <span className="cm-count-pill">{queue.reported.length}</span>
        </div>
        <p className="md-intro">
          Les contenus que des participants ont signalés. Masquez-les, ou gardez-les en ligne&nbsp;:
          leurs signalements se closent avec votre décision. Vous ne voyez jamais qui a signalé.
        </p>
        {queue.reported.length === 0 ? (
          <p className="md-empty">
            <Icon name="Check" size={18} />
            Aucun signalement à traiter.
          </p>
        ) : (
          <ul className="md-list">
            {queue.reported.map((item) => (
              <ReportedCard
                key={`${item.threadId}:${item.postId ?? ''}`}
                item={item}
                now={now}
                timeZone={timeZone}
              />
            ))}
          </ul>
        )}
      </section>

      <section className="or-card md-section" aria-labelledby="md-hidden-title">
        <div className="md-section-head">
          <h2 id="md-hidden-title" className="pk-h2">
            Contenus masqués
          </h2>
          <span className="cm-count-pill">{queue.hidden.length}</span>
        </div>
        <p className="md-intro">
          Les participants ne les voient plus&nbsp;; leur auteur, si, avec la mention «&nbsp;Masqué
          par la modération&nbsp;». Rétablir les remet en ligne.
        </p>
        {queue.hidden.length === 0 ? (
          <p className="md-empty">Aucun contenu masqué.</p>
        ) : (
          <ul className="md-list">
            {queue.hidden.map((item) => (
              <HiddenCard
                key={`${item.threadId}:${item.postId ?? ''}`}
                item={item}
                now={now}
                timeZone={timeZone}
              />
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
