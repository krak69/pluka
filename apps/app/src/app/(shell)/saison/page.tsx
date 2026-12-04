import { getSeason } from '@pluka/domain';
import { TerrainBand } from '@pluka/ui';
import Link from 'next/link';

import { SeasonYears } from '@/app/(shell)/saison/season-view';
import { Icon } from '@/components/icon';
import { seasonContext } from '@/lib/season';
import { requireSession } from '@/lib/session';

/**
 * Ma saison — 00_PRODUCT_SPEC §11 ; 05_ROUTES_FLOWS §5.1 ; 04_ENTITLEMENTS
 * §50 ; décisions du 2026-12-04.
 *
 * La liste et l'état des courses sont pour tous ; ce que le coureur a retenu
 * de chaque course passée est PLUKA+ (`season.memory`).
 */

export const metadata = { title: 'Ma saison' };

export default async function SeasonPage() {
  const session = await requireSession('/saison');
  const view = await getSeason(seasonContext(session));

  return (
    <div className="so-page ss-page">
      <TerrainBand
        tone="dark"
        topo
        eyebrow="Mon espace"
        title="Ma saison"
        body={
          <p className="so-band-text">
            Tes courses, leur état de préparation et ce que tu en as retenu.
          </p>
        }
        primaryAction={
          <Link href="/recherche" className="pk-btn pk-button-ghost-dark ss-add">
            <Icon name="Plus" size={18} />
            Ajouter une course
          </Link>
        }
      />
      <SeasonYears view={view} now={new Date()} />
    </div>
  );
}
