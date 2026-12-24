'use client';

import {
  Node,
  NodeViewContent,
  NodeViewWrapper,
  ReactNodeViewRenderer,
  mergeAttributes,
  type ReactNodeViewProps,
} from '@tiptap/react';

/**
 * Encadré d'un guide — le `Callout` des guides du code, dans l'éditeur :
 * un ton (information ou alerte), un titre, des paragraphes. Le site le rend
 * avec le même composant que les guides écrits dans le code.
 */

declare module '@tiptap/react' {
  interface Commands<ReturnType> {
    callout: {
      insertCallout: (tone: 'info' | 'warning') => ReturnType;
    };
  }
}

function CalloutView({ node, updateAttributes, editor }: ReactNodeViewProps) {
  const tone = node.attrs['tone'] === 'warning' ? 'warning' : 'info';
  const title = typeof node.attrs['title'] === 'string' ? node.attrs['title'] : '';

  return (
    <NodeViewWrapper className={`gd-ed-callout gd-ed-callout-${tone}`} data-callout="">
      <div className="gd-ed-callout-head" contentEditable={false}>
        <select
          aria-label="Ton de l’encadré"
          value={tone}
          disabled={!editor.isEditable}
          onChange={(event) => updateAttributes({ tone: event.target.value })}
        >
          <option value="info">Information</option>
          <option value="warning">Alerte</option>
        </select>
        <input
          aria-label="Titre de l’encadré"
          placeholder="Titre de l’encadré (obligatoire)"
          value={title}
          maxLength={120}
          disabled={!editor.isEditable}
          onChange={(event) => updateAttributes({ title: event.target.value })}
        />
      </div>
      <NodeViewContent className="gd-ed-callout-body" />
    </NodeViewWrapper>
  );
}

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'paragraph+',
  defining: true,

  addAttributes() {
    return {
      tone: { default: 'info' },
      title: { default: '' },
    };
  },

  parseHTML() {
    return [{ tag: 'aside[data-callout]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return ['aside', mergeAttributes(HTMLAttributes, { 'data-callout': '' }), 0];
  },

  addNodeView() {
    return ReactNodeViewRenderer(CalloutView);
  },

  addCommands() {
    return {
      insertCallout:
        (tone) =>
        ({ commands }) =>
          commands.insertContent({
            type: this.name,
            attrs: { tone, title: '' },
            content: [{ type: 'paragraph' }],
          }),
    };
  },
});
