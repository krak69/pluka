import Link from 'next/link';
import type { ReactNode } from 'react';

import { CourseBand } from '@/components/course-band';
import { Icon } from '@/components/icon';
import { SubTabs } from '@/components/sub-tabs';
import { readRaceOutingTest } from '@/lib/outings';
import { requireSession } from '@/lib/session';
import { strategyTestBand, type StrategyTestBand } from '@/lib/strategy-test';

/**
 * Préparation — trois onglets, trois routes (`05_ROUTES_FLOWS.md` §5.2).
 *
 * Le bandeau est construit dans le layout, qui connaît la participation par ses
 * propres paramètres : un layout reçoit les segments dynamiques au-dessus de
 * lui, pas ceux de ses enfants.
 *
 * Au-dessus des onglets, « Sorties de préparation » (00 §19.5, prototype
 * `prepSortie*`) : tester sa stratégie et son matériel sur une sortie liée à
 * la course, avant le jour J.
 */
export default async function PreparationLayout({
  children,
  params,
}: {
  readonly children: ReactNode;
  readonly params: Promise<{ readonly participantRaceId: string }>;
}) {
  const { participantRaceId } = await params;
  const base = `/courses/${participantRaceId}/preparation`;
  const session = await requireSession(base);
  const test = await readRaceOutingTest(session, participantRaceId);
  const band = test === null ? null : strategyTestBand(test);

  return (
    <div className="ap-page rn-page">
      <CourseBand
        participantRaceId={participantRaceId}
        title="Préparation"
        lead="Ton matériel, tes sacs et ce qu’il reste à faire avant le départ."
      />
      {band === null ? null : <OutingsBand band={band} />}
      <SubTabs
        label="Sections de la préparation"
        tabs={[
          { href: `${base}/materiel`, label: 'Matériel' },
          { href: `${base}/sacs`, label: 'Sacs' },
          { href: `${base}/todo`, label: 'À faire' },
        ]}
      />
      {children}
    </div>
  );
}

function OutingsBand({ band }: { readonly band: StrategyTestBand }) {
  return (
    <section className="st-band" aria-labelledby="st-band-title">
      <span className="st-band-icon" aria-hidden="true">
        <Icon name="Flask" size={22} />
      </span>
      <div className="st-band-body">
        <div className="st-band-head">
          <h2 id="st-band-title" className="st-band-title">
            Sorties de préparation
          </h2>
          {band.badge === null ? null : (
            <span className="st-band-badge">
              <span className="pk-visually-hidden">Sorties incluses utilisées : </span>
              {band.badge}
            </span>
          )}
        </div>
        <p className="st-band-text">{band.text}</p>
      </div>
      <div className="st-band-actions">
        <Link href="/sorties" className="st-band-link">
          Mes sorties
        </Link>
        {band.action.primary ? (
          <Link href={band.action.href} className="pk-btn pk-button-secondary st-test">
            {band.action.label}
          </Link>
        ) : (
          <Link href={band.action.href} className="st-band-link st-band-link-offer">
            {band.action.label}
          </Link>
        )}
      </div>
    </section>
  );
}
