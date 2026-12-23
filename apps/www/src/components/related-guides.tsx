import Link from 'next/link';

import { guidePath, publishedGuides } from '@/content/guides';

/**
 * Les guides relus qui renvoient vers une page produit (`related.href`) :
 * la page leur rend le lien. Rien tant qu'aucun guide relu ne la concerne.
 */
export function RelatedGuides({ path }: { readonly path: string }) {
  const guides = publishedGuides().filter((guide) => guide.related.href === path);
  if (guides.length === 0) return null;

  return (
    <section className="rp-section" aria-labelledby="guides-lies">
      <h2 id="guides-lies" className="rp-h2">
        Pour aller plus loin
      </h2>
      <ul className="rp-list">
        {guides.map((guide) => (
          <li key={guide.slug}>
            <Link href={guidePath(guide)}>{guide.h1}</Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
