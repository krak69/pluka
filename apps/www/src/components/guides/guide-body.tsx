import {
  guideBlockText,
  type GuideBlock,
  type GuideBody as GuideBodyDoc,
  type GuideInline,
  type GuideOutlineEntry,
} from '@pluka/domain';
import Link from 'next/link';
import type { ReactNode } from 'react';

import { Callout } from '@/components/guides/nutrition-blocks';

/**
 * Le texte d'un guide écrit dans l'administration (0178), rendu en
 * composants React avec les classes de lecture des guides MDX
 * (`mdx-components.tsx`). Aucun HTML brut : un texte n'est jamais interprété
 * comme du balisage, et seuls les nœuds de la liste blanche existent ici —
 * le domaine a déjà refusé le reste.
 */

function InlineContent({ content }: { readonly content: readonly GuideInline[] | undefined }) {
  return (
    <>
      {(content ?? []).map((node, index) => {
        if (node.type === 'hardBreak') return <br key={index} />;
        let element: ReactNode = node.text;
        for (const mark of node.marks ?? []) {
          if (mark.type === 'bold') element = <strong>{element}</strong>;
          else if (mark.type === 'italic') element = <em>{element}</em>;
        }
        const link = node.marks?.find((mark) => mark.type === 'link');
        if (link?.type === 'link') {
          element = link.attrs.href.startsWith('/') ? (
            <Link href={link.attrs.href}>{element}</Link>
          ) : (
            <a href={link.attrs.href} rel="noopener">
              {element}
            </a>
          );
        }
        return <span key={index}>{element}</span>;
      })}
    </>
  );
}

function Blocks({
  blocks,
  anchors,
}: {
  readonly blocks: readonly GuideBlock[];
  readonly anchors: Map<GuideBlock, string>;
}) {
  return (
    <>
      {blocks.map((block, index) => (
        <Block key={index} block={block} anchors={anchors} />
      ))}
    </>
  );
}

function Block({
  block,
  anchors,
}: {
  readonly block: GuideBlock;
  readonly anchors: Map<GuideBlock, string>;
}) {
  switch (block.type) {
    case 'paragraph':
      return (block.content ?? []).length === 0 ? null : (
        <p className="rp-p">
          <InlineContent content={block.content} />
        </p>
      );
    case 'heading':
      return block.attrs.level === 2 ? (
        <h2 className="rp-h2 rp-h2-flow" id={anchors.get(block)}>
          <InlineContent content={block.content} />
        </h2>
      ) : (
        <h3 className="rp-h3" id={anchors.get(block)}>
          <InlineContent content={block.content} />
        </h3>
      );
    case 'bulletList':
    case 'orderedList': {
      const items = block.content.map((item, index) => (
        <li key={index}>
          {item.content.length === 1 && item.content[0]?.type === 'paragraph' ? (
            <InlineContent content={item.content[0].content} />
          ) : (
            <Blocks blocks={item.content} anchors={anchors} />
          )}
        </li>
      ));
      return block.type === 'bulletList' ? (
        <ul className="rp-list">{items}</ul>
      ) : (
        <ol className="rp-list rp-list-ordered" start={block.attrs?.start}>
          {items}
        </ol>
      );
    }
    case 'blockquote':
      return (
        <blockquote className="gd-quote">
          <Blocks blocks={block.content} anchors={anchors} />
        </blockquote>
      );
    case 'callout':
      return (
        <Callout tone={block.attrs.tone} title={block.attrs.title}>
          <Blocks blocks={block.content} anchors={anchors} />
        </Callout>
      );
    case 'table': {
      const [first, ...rest] = block.content;
      const headed = first?.content.every((cell) => cell.type === 'tableHeader') === true;
      const row = (cells: (typeof block.content)[number], key: number, inHead: boolean) => (
        <tr key={key}>
          {cells.content.map((cell, index) => {
            const content = cell.content.map((paragraph, at) => (
              <InlineContent key={at} content={paragraph.content} />
            ));
            return cell.type === 'tableHeader' ? (
              <th key={index} scope={inHead ? 'col' : 'row'}>
                {content}
              </th>
            ) : (
              <td key={index}>{content}</td>
            );
          })}
        </tr>
      );
      const bodyRows = headed ? rest : block.content;
      return (
        <div className="gd-table-scroll">
          <table className="rp-table">
            {headed && first !== undefined ? <thead>{row(first, 0, true)}</thead> : null}
            <tbody>{bodyRows.map((cells, index) => row(cells, index, false))}</tbody>
          </table>
        </div>
      );
    }
    case 'image':
      return (
        <figure className="gd-figure-image">
          {/* Image déposée par l'administration (bucket public `guide-images`). */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={block.attrs.src} alt={block.attrs.alt} loading="lazy" decoding="async" />
          {block.attrs.title === undefined ||
          block.attrs.title === null ||
          block.attrs.title === '' ? null : (
            <figcaption className="rp-caption">{block.attrs.title}</figcaption>
          )}
        </figure>
      );
    case 'horizontalRule':
      return <hr className="gd-rule" />;
  }
}

/** Ancres des titres, dans l'ordre du plan (`guideOutline`). */
function anchorsOf(
  body: GuideBodyDoc,
  outline: readonly GuideOutlineEntry[],
): Map<GuideBlock, string> {
  const anchors = new Map<GuideBlock, string>();
  // Mêmes titres que le plan : un titre vide n'y entre pas.
  const headings = body.content.filter(
    (block) => block.type === 'heading' && guideBlockText(block) !== '',
  );
  let at = 0;
  for (const heading of headings) {
    const entry = outline[at];
    if (entry === undefined) break;
    anchors.set(heading, entry.anchor);
    at += 1;
  }
  return anchors;
}

export function GuideBody({
  body,
  outline,
}: {
  readonly body: GuideBodyDoc;
  readonly outline: readonly GuideOutlineEntry[];
}) {
  return <Blocks blocks={body.content} anchors={anchorsOf(body, outline)} />;
}

/** Sommaire : à partir de trois sections, il aide à lire et à partager une partie. */
export function GuideToc({ outline }: { readonly outline: readonly GuideOutlineEntry[] }) {
  const sections = outline.filter((entry) => entry.level === 2);
  if (sections.length < 3) return null;
  return (
    <nav className="gd-toc" aria-label="Sommaire">
      <p className="gd-toc-title">Sommaire</p>
      <ol>
        {sections.map((entry) => (
          <li key={entry.anchor}>
            <a href={`#${entry.anchor}`}>{entry.text}</a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
