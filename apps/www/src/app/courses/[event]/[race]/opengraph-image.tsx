import { brandColors } from '@pluka/ui';
import { MARK_PATH, MARK_VIEWBOX } from '@pluka/ui/brand';
import { notFound } from 'next/navigation';
import { ImageResponse } from 'next/og';

import { RACE_PAGES, findRacePage } from '@/content/race-pages';
import { figuresOf, pointsOf, profileGeometry } from '@/lib/race-page';

/**
 * Image de partage d'une page de course — brief SEO du 2026-12-22, §3.5 et §5.
 *
 * Pas de logo ni de photo de la course : le profil altimétrique sert d'image.
 * Produite au build, comme l'icône Apple, depuis les mêmes données que la
 * page ; les couleurs viennent de `brandColors`, jamais écrites en dur. Une
 * barrière est un carré Aube : la forme la distingue, pas la couleur seule.
 */

type Params = { readonly event: string; readonly race: string };

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';
export const alt = 'Profil altimétrique de la course, avec ses barrières horaires';

export function generateStaticParams(): Params[] {
  return RACE_PAGES.map((page) => ({ event: page.event.slug, race: page.race.slug }));
}

const PROFILE = { width: 1072, height: 250 };

export default async function RaceOpenGraphImage({ params }: { readonly params: Promise<Params> }) {
  const { event, race } = await params;
  const page = findRacePage(event, race);
  if (page === undefined) notFound();

  const geometry = profileGeometry(pointsOf(page), PROFILE);
  const figures = figuresOf(page);

  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        width: '100%',
        height: '100%',
        padding: 64,
        background: brandColors.forest,
        color: brandColors.limestone,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <svg width="74" height="60" viewBox={MARK_VIEWBOX}>
          <path fill={brandColors.lichen} d={MARK_PATH} />
        </svg>
        {page.fictional ? (
          <div
            style={{
              display: 'flex',
              // Satori ne lit pas les variables CSS : des nombres, comme `padding: 64`.
              paddingTop: 8,
              paddingBottom: 8,
              paddingLeft: 16,
              paddingRight: 16,
              border: `2px solid ${brandColors.dawn}`,
              color: brandColors.dawn,
              fontSize: 26,
            }}
          >
            Course fictive
          </div>
        ) : null}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <div style={{ display: 'flex', fontSize: 30, color: brandColors.glacier }}>
          {page.event.name}
        </div>
        <div style={{ display: 'flex', fontSize: 64, fontWeight: 700, lineHeight: 1.1 }}>
          {`${page.race.name} ${String(page.year)}`}
        </div>
        {figures === '' ? null : (
          <div style={{ display: 'flex', marginTop: 8, fontSize: 32 }}>{figures}</div>
        )}
      </div>

      {geometry === null ? (
        <div style={{ display: 'flex', height: PROFILE.height }} />
      ) : (
        <svg
          width={PROFILE.width}
          height={PROFILE.height + 12}
          viewBox={`-6 -6 ${String(PROFILE.width + 12)} ${String(PROFILE.height + 12)}`}
        >
          <path d={geometry.area} fill={brandColors.lichen} fillOpacity={0.16} />
          <path
            d={geometry.line}
            fill="none"
            stroke={brandColors.lichen}
            strokeWidth={4}
            strokeLinejoin="round"
          />
          {geometry.cutoffs.map((cutoff) => (
            <rect
              key={`${cutoff.x.toFixed(0)}-${cutoff.y.toFixed(0)}`}
              x={cutoff.x - 9}
              y={cutoff.y - 9}
              width={18}
              height={18}
              fill={brandColors.dawn}
              stroke={brandColors.forest}
              strokeWidth={3}
            />
          ))}
        </svg>
      )}
    </div>,
    size,
  );
}
