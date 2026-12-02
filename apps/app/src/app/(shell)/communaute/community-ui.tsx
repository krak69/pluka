import Link from 'next/link';
import type { ReactNode } from 'react';

import { Avatar, type AvatarSource } from '@/components/avatar';
import { Icon } from '@/components/icon';
import { COMMUNITY_REPORT_REASON_LABELS, type CommunityReportReason } from '@/lib/community-format';
import { PLUKA_CONTACT_EMAIL } from '@/lib/contact';

/**
 * Pièces communes des écrans de la Communauté : la ligne d'un auteur, et le
 * rappel que ces échanges ne remplacent pas l'information officielle
 * (AC-COM-04).
 */

/**
 * L'auteur et le moment, en une ligne : sa photo ou son illustration (0115),
 * cerclée de Lichen quand c'est soi, pour se retrouver d'un coup d'œil.
 */
export function Byline({
  label,
  avatar,
  mine,
  when,
  children,
}: {
  readonly label: string;
  readonly avatar: AvatarSource;
  readonly mine: boolean;
  readonly when: string;
  readonly children?: ReactNode;
}) {
  return (
    <span className="cm-byline" data-mine={mine ? 'true' : undefined}>
      <Avatar avatar={avatar} size={30} />
      <span className="cm-byline-name">{mine ? 'Toi' : label}</span>
      <span className="cm-byline-when">{when}</span>
      {children}
    </span>
  );
}

/** Encart « Bon à savoir » : pour une règle, La course fait foi. */
export function TrustNote({ courseHref }: { readonly courseHref: string | null }) {
  return (
    <section className="cm-card cm-note" aria-labelledby="cm-note-title">
      <p id="cm-note-title" className="pk-label">
        Bon à savoir
      </p>
      <p className="cm-note-text">
        Ici, ce sont des conseils de participants. Pour une règle, un horaire ou le matériel
        obligatoire, l’information officielle fait foi.
      </p>
      {courseHref === null ? null : (
        <Link href={courseHref} className="cm-note-link">
          <Icon name="BookOpenText" size={16} />
          Ouvrir La course
        </Link>
      )}
    </section>
  );
}

/**
 * Un contenu masqué, vu par qui le voit encore : son auteur et la modération
 * (0117). Le motif et la précision de la modération ; pour l'auteur, la voie
 * de recours — un hébergeur lui doit les deux (CGU « La Communauté » ; DSA
 * art. 17). Masqué avant 0117, il n'a pas de motif : on le dit.
 */
export function HiddenNotice({
  reason,
  note,
  mine,
  what,
}: {
  readonly reason: CommunityReportReason | null;
  readonly note: string | null;
  readonly mine: boolean;
  readonly what: 'sujet' | 'réponse';
}) {
  const subject = what === 'sujet' ? 'il' : 'elle';

  return (
    <div className="cm-moderated" role="note">
      <p className="cm-moderated-title">Masqué{what === 'sujet' ? '' : 'e'} par la modération</p>
      <p>
        Motif&nbsp;:{' '}
        <strong>{reason === null ? 'non précisé' : COMMUNITY_REPORT_REASON_LABELS[reason]}</strong>
        {note === null ? null : (
          <>
            {' '}
            — <q className="cm-moderated-note">{note}</q>
          </>
        )}
      </p>
      {mine ? (
        <p>
          Toi seul{what === 'sujet' ? ' le' : ' la'} vois encore. Si tu penses que c’est une erreur,
          écris à <a href={`mailto:${PLUKA_CONTACT_EMAIL}`}>{PLUKA_CONTACT_EMAIL}</a>&nbsp;: la
          décision sera réexaminée.
        </p>
      ) : (
        <p>Les participants ne {subject === 'il' ? 'le' : 'la'} voient plus.</p>
      )}
    </div>
  );
}
