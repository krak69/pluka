import { getSeason, listMyRaceRequests } from '@pluka/domain';
import { TerrainBand } from '@pluka/ui';
import Link from 'next/link';

import { RequestedRaces } from '@/app/(shell)/saison/requested-races';
import { SeasonYears } from '@/app/(shell)/saison/season-view';
import { Icon } from '@/components/icon';
import { raceCatalogueContext } from '@/lib/race-catalogue';
import { seasonContext } from '@/lib/season';
import { requireSession } from '@/lib/session';

/**
 * Ma saison — 00_PRODUCT_SPEC §11 ; 05_ROUTES_FLOWS §5.1 ; 04_ENTITLEMENTS
 * §50 ; décisions du 2026-12-04.
 *
 * La liste et l'état des courses sont pour tous ; ce que le coureur a retenu
 * de chaque course passée relève du Pass Saison (`season.memory`).
 *
 * Les courses demandées (0166) attendent leur fiche : elles s'affichent à
 * part, sans date ni Plan, et sans délai promis — 00_PRODUCT_SPEC §4.2.
 */

export const metadata = { title: 'Ma saison' };

export default async function SeasonPage() {
  const session = await requireSession('/saison');
  const [view, requests] = await Promise.all([
    getSeason(seasonContext(session)),
    listMyRaceRequests(raceCatalogueContext(session)),
  ]);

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
      <RequestedRaces requests={requests} />
      {/* Une course demandée suffit à commencer la saison : pas d'invitation à en trouver une. */}
      {view.years.length === 0 && requests.length > 0 ? null : (
        <SeasonYears view={view} now={new Date()} />
      )}
    </div>
  );
}
