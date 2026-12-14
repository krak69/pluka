import Link from 'next/link';
import { notFound } from 'next/navigation';

import { SITE_PROGRAM_VISIBLE, siteProgram } from '@/app/site/program';
import { loadEventSite } from '@/lib/event-site';

/**
 * Le programme d'un site, jour par jour — EVENT_SITE §3.9.
 *
 * Une page sans contenu n'existe pas : le menu ne la propose pas non plus.
 */
export const metadata = { title: 'Programme' };

export default async function SiteProgramPage({
  params,
}: {
  readonly params: Promise<{ readonly siteSlug: string }>;
}) {
  if (!SITE_PROGRAM_VISIBLE) notFound();

  const site = await loadEventSite((await params).siteSlug);
  const days = siteProgram(site.program, site.races);
  if (days.length === 0) notFound();

  return (
    <>
      <section className="es-rp-hd">
        <div className="es-wrap">
          <p className="es-lbl es-rp-k">
            {site.edition === null
              ? site.event.name
              : `${site.event.name} · édition ${String(site.edition.year)}`}
          </p>
          <h1 className="es-rp-t">Programme</h1>
        </div>
      </section>
      <section className="es-sec">
        <div className="es-wrap">
          <div className="es-pg is-page">
            {days.map((day) => (
              <div key={day.key} className="es-pg-d">
                <h2 className="es-pg-dt">{day.label}</h2>
                <ol className="es-pg-l">
                  {day.entries.map((entry) => (
                    <li
                      key={entry.key}
                      className={`es-pg-it${entry.href === null ? '' : ' is-start'}`}
                    >
                      <span className="es-pg-tm">{entry.time}</span>
                      <span className="es-pg-dot" aria-hidden="true" />
                      <span>
                        <span className="es-pg-tt">
                          {entry.href === null ? (
                            entry.title
                          ) : (
                            <Link href={entry.href}>{entry.title}</Link>
                          )}
                        </span>
                        {entry.location === null ? null : (
                          <span className="es-pg-sb">{entry.location}</span>
                        )}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
