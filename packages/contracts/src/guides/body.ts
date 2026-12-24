import { z } from 'zod';

/**
 * Le texte d'un guide écrit dans l'administration (0178, 01_ARCHITECTURE §4.1).
 *
 * C'est le JSON de l'éditeur, réduit à une liste blanche : ce qui n'est pas
 * décrit ici est refusé à l'écriture et ignoré à l'affichage. Les attributs
 * inconnus d'un nœud connu sont retirés. Le site le rend en composants React,
 * jamais en HTML brut : aucun texte n'est interprété comme du balisage.
 *
 * Pas de titre de niveau 1 : le h1 est celui de la page.
 */

/** Une page du site (`/nutrition`, `/guides/...#ancre`) ou une adresse https. */
export const guideHrefSchema = z
  .string()
  .trim()
  .max(2000)
  .refine(
    (href) => /^\/(?!\/)[^\s]*$/.test(href) || /^https:\/\/[^\s/]+\.[^\s]+$/.test(href),
    'un lien mène à une page du site (/…) ou à une adresse https',
  );

const textMarkSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('bold') }),
  z.object({ type: z.literal('italic') }),
  z.object({ type: z.literal('link'), attrs: z.object({ href: guideHrefSchema }) }),
]);

export type GuideMark = z.infer<typeof textMarkSchema>;

const textSchema = z.object({
  type: z.literal('text'),
  text: z.string().min(1).max(20_000),
  marks: z.array(textMarkSchema).max(4).optional(),
});

const hardBreakSchema = z.object({ type: z.literal('hardBreak') });

const inlineSchema = z.discriminatedUnion('type', [textSchema, hardBreakSchema]);

export type GuideInline = z.infer<typeof inlineSchema>;

const inlineContent = z.array(inlineSchema).max(2_000).optional();

const paragraphSchema = z.object({ type: z.literal('paragraph'), content: inlineContent });

export type GuideParagraph = z.infer<typeof paragraphSchema>;

export interface GuideListItem {
  readonly type: 'listItem';
  readonly content: readonly GuideBlock[];
}

export type GuideBlock =
  | GuideParagraph
  | {
      readonly type: 'heading';
      readonly attrs: { readonly level: 2 | 3 };
      readonly content?: readonly GuideInline[] | undefined;
    }
  | { readonly type: 'bulletList'; readonly content: readonly GuideListItem[] }
  | {
      readonly type: 'orderedList';
      readonly attrs?: { readonly start?: number | undefined } | undefined;
      readonly content: readonly GuideListItem[];
    }
  | { readonly type: 'blockquote'; readonly content: readonly GuideBlock[] }
  | {
      readonly type: 'callout';
      readonly attrs: { readonly tone: 'info' | 'warning'; readonly title: string };
      readonly content: readonly GuideBlock[];
    }
  | { readonly type: 'table'; readonly content: readonly GuideTableRow[] }
  | {
      readonly type: 'image';
      readonly attrs: {
        readonly src: string;
        readonly alt: string;
        readonly title?: string | null | undefined;
      };
    }
  | { readonly type: 'horizontalRule' };

export interface GuideTableRow {
  readonly type: 'tableRow';
  readonly content: readonly GuideTableCell[];
}

export interface GuideTableCell {
  readonly type: 'tableCell' | 'tableHeader';
  readonly content: readonly GuideParagraph[];
}

const listItemSchema: z.ZodType<GuideListItem> = z.lazy(() =>
  z.object({ type: z.literal('listItem'), content: z.array(blockSchema).min(1).max(50) }),
);

const tableCellSchema: z.ZodType<GuideTableCell> = z.object({
  type: z.enum(['tableCell', 'tableHeader']),
  content: z.array(paragraphSchema).min(1).max(20),
});

const tableRowSchema: z.ZodType<GuideTableRow> = z.object({
  type: z.literal('tableRow'),
  content: z.array(tableCellSchema).min(1).max(12),
});

const blockSchema: z.ZodType<GuideBlock> = z.lazy(() =>
  z.discriminatedUnion('type', [
    paragraphSchema,
    z.object({
      type: z.literal('heading'),
      attrs: z.object({ level: z.union([z.literal(2), z.literal(3)]) }),
      content: inlineContent,
    }),
    z.object({ type: z.literal('bulletList'), content: z.array(listItemSchema).min(1).max(100) }),
    z.object({
      type: z.literal('orderedList'),
      attrs: z.object({ start: z.number().int().min(0).max(1_000).optional() }).optional(),
      content: z.array(listItemSchema).min(1).max(100),
    }),
    z.object({ type: z.literal('blockquote'), content: z.array(blockSchema).min(1).max(50) }),
    z.object({
      type: z.literal('callout'),
      attrs: z.object({
        tone: z.enum(['info', 'warning']),
        title: z.string().trim().min(1, 'un encadré a un titre').max(120),
      }),
      content: z.array(blockSchema).min(1).max(50),
    }),
    z.object({ type: z.literal('table'), content: z.array(tableRowSchema).min(1).max(60) }),
    z.object({
      type: z.literal('image'),
      attrs: z.object({
        src: z
          .string()
          .trim()
          .regex(/^https?:\/\/[^\s]+$/, 'une image a une adresse web'),
        alt: z
          .string()
          .trim()
          .min(3, 'une image a un texte alternatif, qui la décrit (accessibilité)')
          .max(300),
        title: z.string().trim().max(300).nullish(),
      }),
    }),
    z.object({ type: z.literal('horizontalRule') }),
  ]),
);

export const guideBodySchema = z.object({
  type: z.literal('doc'),
  content: z.array(blockSchema).max(800),
});

export type GuideBody = z.infer<typeof guideBodySchema>;
