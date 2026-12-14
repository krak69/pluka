import Link from 'next/link';
import { notFound } from 'next/navigation';

import { Icon, type IconName } from '@/components/icon';
import { loadEventSite } from '@/lib/event-site';
import { loadPracticalGuide } from '@/lib/event-site-practical';

/**
 * Les infos pratiques d'un site, par moment — EVENT_SITE §3.3 ; gabarit « Site
 * de course » du 2026-12-14 : une rubrique par bloc, dans l'ordre où le coureur
 * en a besoin, et un sommaire en tête.
 *
 * Une page sans contenu n'existe pas : le menu ne la propose pas non plus.
 */
export const metadata = { title: 'Infos pratiques' };

const TOPIC_ICONS: Readonly<Record<string, IconName>> = {
  bib_pickup: 'IdentificationCard',
  access: 'Car',
  lodging: 'House',
  food: 'ForkKnife',
  contact: 'Phone',
  shuttles: 'Bus',
  companions: 'UsersThree',
  bag_drop: 'Backpack',
  showers: 'Drop',
  post_race_meal: 'ForkKnife',
  awards: 'Star',
};

export default async function SitePracticalPage({
  params,
}: {
  readonly params: Promise<{ readonly siteSlug: string }>;
}) {
  const { siteSlug } = await params;
  const [site, guide] = await Promise.all([loadEventSite(siteSlug), loadPracticalGuide(siteSlug)]);
  if (guide.length === 0) notFound();

  const rubrics = guide.flatMap((moment) =>
    moment.rubrics.map((rubric) => ({ ...rubric, moment: moment.title })),
  );

  return (
    <>
      <section className="es-rp-hd">
        <div className="es-wrap">
          <p className="es-lbl es-rp-k">
            {site.edition === null
              ? site.event.name
              : `${site.event.name} · édition ${String(site.edition.year)}`}
          </p>
          <h1 className="es-rp-t">Infos pratiques</h1>
          <nav className="es-toc" aria-label="Dans cette page">
            {rubrics.map((rubric) => (
              <Link key={rubric.key} href={`#${rubric.key}`}>
                {rubric.title}
              </Link>
            ))}
          </nav>
        </div>
      </section>

      {rubrics.map((rubric) => (
        <section key={rubric.key} id={rubric.key} className="es-sec">
          <div className="es-wrap es-ip-in">
            <div>
              <p className="es-lbl">{rubric.moment}</p>
              <div className="es-ip-bh">
                <Icon name={TOPIC_ICONS[rubric.key] ?? 'Info'} size={27} />
                <h2 className="es-sec-t">{rubric.title}</h2>
              </div>
            </div>
            <div>
              {rubric.body === null ? null : <p className="es-ip-ld">{rubric.body}</p>}
              {rubric.items.length === 0 ? null : (
                <dl className="es-rows">
                  {rubric.items.map((item) => (
                    <div key={item.value} className="es-row">
                      <dt>
                        {item.races.length === 0 ? 'Toutes les épreuves' : item.races.join(', ')}
                      </dt>
                      <dd>{item.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          </div>
        </section>
      ))}
    </>
  );
}
