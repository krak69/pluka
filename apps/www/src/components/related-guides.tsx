import { GuideCards } from '@/components/guide-cards';
import { Band, SectionHead } from '@/components/product-page';
import { siteGuides } from '@/lib/site-guides';

/**
 * Les guides relus qui renvoient vers une page produit (`related.href`) :
 * la page leur rend le lien. Rien tant qu'aucun guide relu ne la concerne.
 */
export async function RelatedGuides({
  path,
  tone = 'surface',
}: {
  readonly path: string;
  readonly tone?: 'plain' | 'surface';
}) {
  const guides = (await siteGuides()).filter((guide) => guide.related?.href === path);
  if (guides.length === 0) return null;

  return (
    <Band id="guides-lies" tone={tone}>
      <SectionHead id="guides-lies" eyebrow="Guides" title="Pour aller plus loin" />
      <GuideCards guides={guides} />
    </Band>
  );
}
