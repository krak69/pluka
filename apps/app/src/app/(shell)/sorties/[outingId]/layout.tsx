import { TerrainBand } from '@pluka/ui';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Icon } from '@/components/icon';
import { SubTabs } from '@/components/sub-tabs';
import { OUTING_STATUS_LABELS, outingMeta } from '@/lib/outing-format';
import { readOuting } from '@/lib/outings';

/**
 * L'espace d'une sortie — 05_ROUTES_FLOWS §5.1 : quatre onglets, quatre
 * routes (`sortieTab` du prototype). La bande de terrain vit ici pour ne pas
 * clignoter d'un onglet à l'autre.
 */
export default async function OutingLayout({
  children,
  params,
}: {
  readonly children: ReactNode;
  readonly params: Promise<{ readonly outingId: string }>;
}) {
  const { outingId } = await params;
  const { outing } = await readOuting(outingId);
  const base = `/sorties/${outing.id}`;

  return (
    <div className="so-page">
      <Link href="/sorties" className="so-back">
        <Icon name="ArrowLeft" />
        Mes sorties
      </Link>

      <TerrainBand
        tone="dark"
        topo
        eyebrow={`Mes sorties · ${OUTING_STATUS_LABELS[outing.status]}`}
        title={outing.name}
        body={
          outing.linkedRace === null ? (
            <p className="so-band-text">Sortie libre, sans course associée.</p>
          ) : (
            <p className="so-band-text so-band-link">
              <Icon name="LinkSimple" size={16} />
              <span>
                Liée à ta préparation de{' '}
                <Link href={`/courses/${outing.linkedRace.participantRaceId}`}>
                  {outing.linkedRace.name}
                </Link>
              </span>
            </p>
          )
        }
        footer={outingMeta(outing)}
      />

      <SubTabs
        label="Sections de la sortie"
        tabs={[
          { href: base, label: 'Vue d’ensemble' },
          { href: `${base}/plan`, label: 'Plan' },
          { href: `${base}/nutrition`, label: 'Nutrition' },
          { href: `${base}/materiel`, label: 'Matériel' },
        ]}
      />

      {children}
    </div>
  );
}
