import Link from 'next/link';

import { Icon } from '@/components/icon';
import { guidePath } from '@/content/guides';
import { formatDay } from '@/lib/race-page';

/**
 * Cartes des guides : toute la carte est cliquable, mais le seul lien est le
 * titre (un seul arrêt au clavier, un nom de lien explicite).
 */
export function GuideCards({
  guides,
  headingLevel = 'h3',
}: {
  readonly guides: readonly {
    readonly slug: string;
    readonly h1: string;
    readonly description: string;
    readonly reviewedOn: string | null;
  }[];
  /** `h2` sur `/guides`, où les cartes sont le premier niveau sous le h1. */
  readonly headingLevel?: 'h2' | 'h3';
}) {
  const Heading = headingLevel;
  return (
    <ul className="lp-grid-3 pp-guides">
      {guides.map((guide) => (
        <li key={guide.slug} className="lp-card pp-guide">
          <p className="lp-card-kicker">
            <Icon name="BookOpenText" size={18} className="lp-ico-forest" />
            Guide
          </p>
          <Heading className="pp-guide-title">
            <Link href={guidePath(guide)}>{guide.h1}</Link>
          </Heading>
          <p className="lp-p">{guide.description}</p>
          <p className="pp-guide-meta">
            <span>
              {guide.reviewedOn === null
                ? 'Brouillon'
                : `Mis à jour le ${formatDay(guide.reviewedOn)}`}
            </span>
            <Icon name="ArrowRight" size={18} />
          </p>
        </li>
      ))}
    </ul>
  );
}
