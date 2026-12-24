import type { GuideBlock, GuideBody, GuideInline } from '@pluka/contracts';

/**
 * Lecture pure du texte d'un guide (0178) : texte brut, plan, temps de
 * lecture, ancres. Partagée par l'administration (conseils de référencement)
 * et par le site (ancres des titres). Aucune horloge, aucun réseau.
 */

function inlineText(content: readonly GuideInline[] | undefined): string {
  return (content ?? []).map((node) => (node.type === 'text' ? node.text : ' ')).join('');
}

function blockText(block: GuideBlock): string {
  switch (block.type) {
    case 'paragraph':
    case 'heading':
      return inlineText(block.content);
    case 'bulletList':
    case 'orderedList':
      return block.content.map((item) => item.content.map(blockText).join(' ')).join(' ');
    case 'blockquote':
      return block.content.map(blockText).join(' ');
    case 'callout':
      return [block.attrs.title, ...block.content.map(blockText)].join(' ');
    case 'table':
      return block.content
        .map((row) => row.content.map((cell) => cell.content.map(blockText).join(' ')).join(' '))
        .join(' ');
    case 'image':
      return '';
    case 'horizontalRule':
      return '';
  }
}

/** Le texte lisible d'un bloc, sans mise en forme. */
export function guideBlockText(block: GuideBlock): string {
  return blockText(block).replace(/\s+/g, ' ').trim();
}

export function guidePlainText(body: GuideBody): string {
  return body.content
    .map(guideBlockText)
    .filter((text) => text !== '')
    .join('\n');
}

export function guideWordCount(body: GuideBody): number {
  const text = guidePlainText(body);
  return text === '' ? 0 : text.split(/\s+/).length;
}

/** Minutes de lecture, à 220 mots par minute, jamais moins d'une. */
export function guideReadingMinutes(body: GuideBody): number {
  return Math.max(1, Math.ceil(guideWordCount(body) / 220));
}

/** L'ancre d'un titre : minuscules, sans accents, tirets. */
export function headingAnchor(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export interface GuideOutlineEntry {
  readonly level: 2 | 3;
  readonly text: string;
  /** Unique dans le guide : un titre répété prend un suffixe. */
  readonly anchor: string;
}

/** Les titres du guide, dans l'ordre, avec des ancres uniques. */
export function guideOutline(body: GuideBody): readonly GuideOutlineEntry[] {
  const seen = new Map<string, number>();
  const outline: GuideOutlineEntry[] = [];

  for (const block of body.content) {
    if (block.type !== 'heading') continue;
    const text = guideBlockText(block);
    if (text === '') continue;
    const base = headingAnchor(text) || 'section';
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    outline.push({
      level: block.attrs.level,
      text,
      anchor: count === 1 ? base : `${base}-${count}`,
    });
  }

  return outline;
}

function linksOf(blocks: readonly GuideBlock[]): string[] {
  const hrefs: string[] = [];
  const fromInline = (content: readonly GuideInline[] | undefined) => {
    for (const node of content ?? []) {
      if (node.type !== 'text') continue;
      for (const mark of node.marks ?? []) if (mark.type === 'link') hrefs.push(mark.attrs.href);
    }
  };
  for (const block of blocks) {
    switch (block.type) {
      case 'paragraph':
      case 'heading':
        fromInline(block.content);
        break;
      case 'bulletList':
      case 'orderedList':
        for (const item of block.content) hrefs.push(...linksOf(item.content));
        break;
      case 'blockquote':
      case 'callout':
        hrefs.push(...linksOf(block.content));
        break;
      case 'table':
        for (const row of block.content)
          for (const cell of row.content) hrefs.push(...linksOf(cell.content));
        break;
      default:
        break;
    }
  }
  return hrefs;
}

/** Les liens du guide, dans l'ordre. */
export function guideLinks(body: GuideBody): readonly string[] {
  return linksOf(body.content);
}

function imagesOf(blocks: readonly GuideBlock[]): { src: string; alt: string }[] {
  const images: { src: string; alt: string }[] = [];
  for (const block of blocks) {
    if (block.type === 'image') images.push({ src: block.attrs.src, alt: block.attrs.alt });
    else if (block.type === 'blockquote' || block.type === 'callout')
      images.push(...imagesOf(block.content));
    else if (block.type === 'bulletList' || block.type === 'orderedList')
      for (const item of block.content) images.push(...imagesOf(item.content));
  }
  return images;
}

export function guideImages(
  body: GuideBody,
): readonly { readonly src: string; readonly alt: string }[] {
  return imagesOf(body.content);
}
