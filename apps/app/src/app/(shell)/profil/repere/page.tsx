import { listMyCalibrationPairs } from '@pluka/domain';
import Link from 'next/link';
import { notFound } from 'next/navigation';

import { SpaceBand } from '@/components/course-band';
import { repereCalibrationContext, repereEnabled } from '@/lib/repere';
import { requireSession } from '@/lib/session';

import { CalibrationPairForm, RemovePairForm } from './pair-forms';

/**
 * Aider à calibrer le Repère PLUKA — docs/engines/REPERE_PLUKA.md §5.
 *
 * Le coureur donne des couples tirés de ses propres courses : une sortie, puis
 * une course faite ensuite. Ils restent les siens ; PLUKA n'en lit que des
 * échantillons anonymes pour ajuster le Repère. Bêta : derrière le flag.
 */
export const metadata = { title: 'Aider à calibrer le Repère' };

function clock(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.round((seconds % 3600) / 60);
  return `${String(hours)}h${String(minutes).padStart(2, '0')}`;
}

function day(date: string): string {
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${date}T00:00:00Z`));
}

export default async function RepereCalibrationPage() {
  if (!repereEnabled()) notFound();

  const session = await requireSession('/profil/repere');
  const pairs = await listMyCalibrationPairs(repereCalibrationContext(session));

  return (
    <div className="ap-page rn-page">
      <Link href="/profil" className="pk-link">
        Mon profil
      </Link>

      <SpaceBand
        eyebrow="Repère PLUKA · Bêta"
        title="Aider à calibrer le Repère"
        lead="Le Repère propose une plage de chrono à partir d’une sortie récente. Pour le rendre juste, PLUKA a besoin de vrais exemples : une sortie, puis une course que tu as courue quelques semaines ou mois après. Chaque couple que tu donnes aide à régler la plage."
      />
      <div className="rn-split">
        <div className="rn-main">
          <section className="rn-panel" aria-labelledby="rp-add-title">
            <header className="rn-panel-head">
              <div className="rn-panel-heading">
                <h2 id="rp-add-title" className="rn-panel-title">
                  Ajouter un couple
                </h2>
                <p className="rn-panel-sub">
                  Une sortie récente, puis la course que tu as courue ensuite.
                </p>
              </div>
            </header>
            <CalibrationPairForm />
          </section>

          {pairs.length === 0 ? null : (
            <section className="rn-panel" aria-labelledby="rp-pairs-title">
              <header className="rn-panel-head">
                <div className="rn-panel-heading">
                  <h2 id="rp-pairs-title" className="rn-panel-title">
                    Tes couples · {pairs.length}
                  </h2>
                </div>
              </header>
              <ul className="rp-pairs">
                {pairs.map((pair) => (
                  <li key={pair.id} className="rp-pair">
                    <span>
                      {pair.referenceDistanceKm} km · {pair.referenceElevationGainM} m D+ en{' '}
                      {clock(pair.referenceDurationSeconds)} ({day(pair.referenceDate)})
                    </span>
                    <span>
                      puis {pair.courseDistanceKm} km · {pair.courseElevationGainM} m D+ en{' '}
                      {clock(pair.courseDurationSeconds)} ({day(pair.courseDate)})
                    </span>
                    <RemovePairForm pairId={pair.id} />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>

        <aside className="rn-aside" aria-label="Confidentialité">
          <section className="rn-panel">
            <p className="rn-eyebrow">Tes données</p>
            <p className="rn-progress-empty">
              Tes couples restent les tiens. PLUKA n’en lit que des chiffres anonymes : ni ton nom,
              ni le nom des courses, ni les dates.
            </p>
            <dl className="rn-facts">
              <div>
                <dt>Couples donnés</dt>
                <dd>{pairs.length}</dd>
              </div>
            </dl>
          </section>
        </aside>
      </div>
    </div>
  );
}
