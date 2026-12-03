'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

import { Icon } from '@/components/icon';
import { paceStrips, type PaceNoteRow } from '@/lib/pace-notes';

/**
 * Le bracelet PaceNotes : ce qui s'imprime, et le bouton qui l'imprime.
 *
 * Le bracelet est posé à la racine du document : à l'impression, tout le reste
 * de la page s'efface (shell.css, `@media print`), sans pages blanches. Il se
 * découpe en bandes étroites, chacune avec son en-tête : une bande découpée se
 * lit seule. À l'écran il ne s'affiche pas ; le tableau de la carte dit la même
 * chose aux lecteurs d'écran.
 */
export function PaceNotesPrint({
  title,
  meta,
  basis,
  rows,
  timed,
}: {
  readonly title: string;
  readonly meta: string;
  /** Ce sur quoi les allures sont calées : « ta durée visée », « ton Plan ». */
  readonly basis: string;
  readonly rows: readonly PaceNoteRow[];
  readonly timed: boolean;
}) {
  const [host, setHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    setHost(document.body);
  }, []);

  return (
    <>
      <button
        type="button"
        className="pk-btn pk-button-secondary pn-print-button"
        onClick={() => window.print()}
      >
        <Icon name="Printer" size={18} />
        Imprimer le bracelet
      </button>
      {host === null
        ? null
        : createPortal(
            <div className="pn-print" aria-hidden="true">
              <p className="pn-print-title">
                <strong>PaceNotes</strong> · {title}
              </p>
              <p className="pn-print-meta">{meta}</p>
              <div className="pn-strips">
                {paceStrips(rows).map((strip) => (
                  <div
                    key={strip[0]?.index}
                    className="pn-strip"
                    data-timed={timed ? 'true' : undefined}
                  >
                    <div className="pn-strip-row pn-strip-head">
                      <span>Km</span>
                      <span>Allure</span>
                      <span>Temps</span>
                      {timed ? <span>Heure</span> : null}
                    </div>
                    {strip.map((row) => (
                      <div key={row.index} className="pn-strip-row">
                        <span className="pn-strip-km">{row.km}</span>
                        <span>{row.pace}</span>
                        <span>{row.elapsed}</span>
                        {timed ? <span>{row.clock}</span> : null}
                        {row.points.length === 0 && row.stop === null ? null : (
                          <span className="pn-strip-point">
                            {[...row.points, ...(row.stop === null ? [] : [row.stop])].join(' · ')}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
              <p className="pn-print-note">
                Allure en min/km, temps depuis le départ, arrêts compris. Calculés par PLUKA sur le
                relief et {basis}.
              </p>
            </div>,
            host,
          )}
    </>
  );
}
