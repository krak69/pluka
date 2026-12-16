import { getSeason, listMyRaceRequests } from '@pluka/domain';
import { TerrainBand } from '@pluka/ui';
import Link from 'next/link';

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
 * de chaque course passée est PLUKA+ (`season.memory`).
 *
 * Les courses demandées (0166) attendent leur fiche : elles s'affichent à
 * part, sans date ni Plan, et sans délai promis — 00_PRODUCT_SPEC §4.2.
 */

const REQUEST_STATUS = {
  pending: 'Fiche en préparation',
  ready: 'Fiche publiée — cherche-la pour t’inscrire',
  declined: 'PLUKA ne peut pas préparer cette course pour l’instant',
} as const;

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
      {requests.length === 0 ? null : (
        <section className="ss-requests" aria-labelledby="ss-requests-title">
          <h2 id="ss-requests-title" className="pk-h2">
            En préparation
          </h2>
          <p className="ss-requests-lead">
            Les courses que tu as demandées. Ton profil et ton objectif restent à ta main ; ton Plan
            s’ouvrira quand la fiche sera publiée.
          </p>
          <ul className="ss-requests-list">
            {requests.map((request) => (
              <li key={request.id} className="ss-request">
                {request.status === 'ready' ? (
                  <Link href={`/recherche?q=${encodeURIComponent(request.name)}`}>
                    {request.name}
                  </Link>
                ) : (
                  <span className="ss-request-name">{request.name}</span>
                )}
                <span className="ss-request-status">{REQUEST_STATUS[request.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <SeasonYears view={view} now={new Date()} />
    </div>
  );
}
