import { getSharedOrganizerBrief } from '@pluka/domain';
import type { Metadata } from 'next';
import { headers } from 'next/headers';

import { PrintButton } from '@/app/org/[organizationId]/brief/brief-share';
import { BriefBody } from '@/components/organizer-brief';
import { communityEnabled } from '@/lib/community';
import { briefPresentation, sharedOrganizerBriefContext, updatedLine } from '@/lib/organizer-brief';
import {
  raceIntelligenceEnabled,
  raceIntelligenceWeatherEnabled,
  raceIntelligenceWeatherSegmentsEnabled,
} from '@/lib/race-intelligence';
import { underRateLimit } from '@/lib/rate-limit';

/**
 * Brief partagé — `/b/[token]` ; 03_PRIVACY_RLS §76, §77 ; ACCEPTANCE
 * AC-BRIEF-05 à 07 ; décisions du 2026-12-05.
 *
 * Aucune session, aucun compte. Le jeton est haché ici ; la base ne rend que
 * le snapshot agrégé. Jamais indexée, sans referrer (en-têtes de
 * `next.config.ts`), aucun lien vers l'espace organisateur. Rendue à chaque
 * demande : un lien révoqué ne sert plus rien.
 */
export const metadata: Metadata = {
  title: 'Brief organisation',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

export const dynamic = 'force-dynamic';

/** 60 ouvertures par tranche de 5 minutes et par adresse : large pour une équipe. */
const LIMIT = 60;
const WINDOW_MS = 5 * 60 * 1000;

function Closed({ title, text }: { readonly title: string; readonly text: string }) {
  return (
    <main className="ax-page">
      <section className="ax-closed" aria-labelledby="ob-closed-title">
        <p className="ax-eyebrow">Lien privé PLUKA</p>
        <h1 id="ob-closed-title" className="ax-title">
          {title}
        </h1>
        <p className="ax-text">{text}</p>
      </section>
    </main>
  );
}

export default async function SharedBriefPage({
  params,
}: {
  readonly params: Promise<{ readonly token: string }>;
}) {
  const { token } = await params;
  const forwarded = (await headers()).get('x-forwarded-for') ?? '';
  const address = forwarded.split(',')[0]?.trim() || 'inconnue';

  if (!underRateLimit(`brief:${address}`, LIMIT, WINDOW_MS)) {
    return (
      <Closed
        title="Trop de demandes"
        text="Ce lien a été ouvert trop souvent d’un coup. Réessayez dans quelques minutes."
      />
    );
  }

  const shared = await getSharedOrganizerBrief(sharedOrganizerBriefContext(), token);
  if (shared.state === 'expired') {
    return (
      <Closed
        title="Ce lien a expiré"
        text="Le Brief se partage jusqu’au lendemain de la course. Demandez un nouveau lien à l’organisation."
      />
    );
  }
  if (shared.state !== 'valid') {
    return (
      <Closed
        title="Ce lien n’est plus valide"
        text="Il a peut-être été remplacé ou révoqué. Demandez un nouveau lien à l’organisation."
      />
    );
  }

  const { content } = shared;
  const brief = briefPresentation(content, new Date(), {
    communityEnabled: communityEnabled(),
    intelligenceEnabled: raceIntelligenceEnabled(),
    weatherEnabled: raceIntelligenceEnabled() && raceIntelligenceWeatherEnabled(),
    weatherSegmentsEnabled:
      raceIntelligenceEnabled() &&
      raceIntelligenceWeatherEnabled() &&
      raceIntelligenceWeatherSegmentsEnabled(),
  });

  return (
    <main className="ob-shared">
      <header className="ob-shared-head">
        <p className="pk-label">
          Brief avant-course · {content.eventName} {content.editionYear} · {brief.stage}
        </p>
        <h1 className="ob-shared-title">Brief organisation</h1>
        <p className="ob-shared-meta">{updatedLine(shared.generatedAt, content.timezone)}</p>
        <p className="ob-shared-text">
          Généré automatiquement par PLUKA. Données agrégées uniquement : aucune information
          personnelle de coureur.
        </p>
        <div className="ob-noprint">
          <PrintButton onDark />
        </div>
      </header>
      <BriefBody brief={brief} />
    </main>
  );
}
