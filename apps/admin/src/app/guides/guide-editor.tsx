'use client';

import { Image } from '@tiptap/extension-image';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { Placeholder } from '@tiptap/extensions';
import {
  EditorContent,
  useEditor,
  useEditorState,
  type Editor,
  type JSONContent,
} from '@tiptap/react';
import { StarterKit } from '@tiptap/starter-kit';
import { useId, useState, type ReactNode } from 'react';

import { uploadGuideImageAction } from '@/app/guide-actions';
import { AdminIcon, type AdminIconName } from '@/components/admin-icon';

import { Callout } from './callout-node';

/**
 * Éditeur des guides — décision de Clément du 2026-12-24.
 *
 * Ce que l'éditeur permet est exactement la liste blanche de
 * `guideBodySchema` (0178) : titres de niveau 2 et 3, paragraphes, gras,
 * italique, liens, listes, citations, encadrés, tableaux simples, images
 * déposées ici avec un texte alternatif, séparateurs. Pas de titre de niveau 1
 * (c'est celui de la page), pas de code, pas de couleur.
 *
 * Il écrit le JSON de l'éditeur dans un champ caché : le formulaire poste un
 * document structuré, jamais du HTML. Le serveur le revalide.
 *
 * Tab quitte l'éditeur (WCAG 2.1.2, pas de piège au clavier) ; dans un
 * tableau, il passe à la cellule suivante, comme partout.
 */

const PlainCell = TableCell.extend({ content: 'paragraph+' });
const PlainHeader = TableHeader.extend({ content: 'paragraph+' });

const LINK_PATTERN = /^(\/(?!\/)\S*|https:\/\/\S+\.\S+)$/;

function ToolButton({
  label,
  icon,
  active = false,
  disabled = false,
  onClick,
  children,
}: {
  readonly label: string;
  readonly icon?: AdminIconName;
  readonly active?: boolean;
  readonly disabled?: boolean;
  readonly onClick: () => void;
  readonly children?: ReactNode;
}) {
  return (
    <button
      type="button"
      className={active ? 'gd-ed-tool is-active' : 'gd-ed-tool'}
      aria-label={children === undefined ? label : undefined}
      aria-pressed={active}
      title={label}
      disabled={disabled}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {icon === undefined ? null : <AdminIcon name={icon} size={18} />}
      {children}
    </button>
  );
}

type Panel = 'link' | 'image' | null;

function Toolbar({ editor }: { readonly editor: Editor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      h2: current.isActive('heading', { level: 2 }),
      h3: current.isActive('heading', { level: 3 }),
      bold: current.isActive('bold'),
      italic: current.isActive('italic'),
      bulletList: current.isActive('bulletList'),
      orderedList: current.isActive('orderedList'),
      blockquote: current.isActive('blockquote'),
      link: current.isActive('link'),
      table: current.isActive('table'),
      image: current.isActive('image'),
      imageAlt: current.isActive('image')
        ? String(current.getAttributes('image')['alt'] ?? '')
        : '',
      canUndo: current.can().undo(),
      canRedo: current.can().redo(),
    }),
  });
  const [panel, setPanel] = useState<Panel>(null);
  const [href, setHref] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);
  const [alt, setAlt] = useState('');
  const [imageError, setImageError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const ids = useId();

  const chain = () => editor.chain().focus();

  function openLink() {
    setHref(String(editor.getAttributes('link')['href'] ?? ''));
    setLinkError(null);
    setPanel(panel === 'link' ? null : 'link');
  }

  function applyLink() {
    const value = href.trim();
    if (value === '') {
      chain().extendMarkRange('link').unsetLink().run();
      setPanel(null);
      return;
    }
    if (!LINK_PATTERN.test(value)) {
      setLinkError('Une page du site (/nutrition) ou une adresse https://…');
      return;
    }
    chain().extendMarkRange('link').setLink({ href: value }).run();
    setPanel(null);
  }

  async function uploadImage(form: HTMLFormElement | null, input: HTMLInputElement | null) {
    const chosen = input?.files?.[0];
    if (chosen === undefined) {
      setImageError('Choisissez une image.');
      return;
    }
    if (alt.trim().length < 3) {
      setImageError(
        'Décrivez l’image en quelques mots : ce texte est lu aux personnes qui ne la voient pas.',
      );
      return;
    }
    setUploading(true);
    setImageError(null);
    const data = new FormData();
    data.set('image', chosen);
    const result = await uploadGuideImageAction(data);
    setUploading(false);
    if ('error' in result) {
      setImageError(result.error);
      return;
    }
    chain().setImage({ src: result.url, alt: alt.trim() }).run();
    form?.reset();
    setAlt('');
    setPanel(null);
  }

  return (
    <div className="gd-ed-toolbar-wrap">
      <div className="gd-ed-toolbar" role="toolbar" aria-label="Mise en forme">
        <ToolButton
          label="Titre de section (niveau 2)"
          icon="TextHTwo"
          active={state.h2}
          onClick={() => chain().toggleHeading({ level: 2 }).run()}
        />
        <ToolButton
          label="Sous-titre (niveau 3)"
          icon="TextHThree"
          active={state.h3}
          onClick={() => chain().toggleHeading({ level: 3 }).run()}
        />
        <span className="gd-ed-sep" aria-hidden="true" />
        <ToolButton
          label="Gras"
          icon="TextB"
          active={state.bold}
          onClick={() => chain().toggleBold().run()}
        />
        <ToolButton
          label="Italique"
          icon="TextItalic"
          active={state.italic}
          onClick={() => chain().toggleItalic().run()}
        />
        <ToolButton
          label="Lien"
          icon="LinkSimple"
          active={state.link || panel === 'link'}
          onClick={openLink}
        />
        <span className="gd-ed-sep" aria-hidden="true" />
        <ToolButton
          label="Liste à puces"
          icon="ListBullets"
          active={state.bulletList}
          onClick={() => chain().toggleBulletList().run()}
        />
        <ToolButton
          label="Liste numérotée"
          icon="ListNumbers"
          active={state.orderedList}
          onClick={() => chain().toggleOrderedList().run()}
        />
        <ToolButton
          label="Citation"
          icon="Quotes"
          active={state.blockquote}
          onClick={() => chain().toggleBlockquote().run()}
        />
        <span className="gd-ed-sep" aria-hidden="true" />
        <ToolButton
          label="Encadré information"
          icon="Info"
          onClick={() => chain().insertCallout('info').run()}
        />
        <ToolButton
          label="Encadré alerte"
          icon="Warning"
          onClick={() => chain().insertCallout('warning').run()}
        />
        <ToolButton
          label="Tableau"
          icon="Table"
          active={state.table}
          onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}
        />
        <ToolButton
          label="Image"
          icon="Image"
          active={panel === 'image'}
          onClick={() => {
            setImageError(null);
            setPanel(panel === 'image' ? null : 'image');
          }}
        />
        <ToolButton
          label="Séparateur"
          icon="Minus"
          onClick={() => chain().setHorizontalRule().run()}
        />
        <span className="gd-ed-sep" aria-hidden="true" />
        <ToolButton
          label="Annuler"
          icon="ArrowUUpLeft"
          disabled={!state.canUndo}
          onClick={() => chain().undo().run()}
        />
        <ToolButton
          label="Rétablir"
          icon="ArrowUUpRight"
          disabled={!state.canRedo}
          onClick={() => chain().redo().run()}
        />
      </div>

      {state.table ? (
        <div className="gd-ed-context" role="toolbar" aria-label="Tableau">
          <span className="gd-ed-context-label">Tableau</span>
          <ToolButton label="Ajouter une ligne" onClick={() => chain().addRowAfter().run()}>
            + ligne
          </ToolButton>
          <ToolButton label="Ajouter une colonne" onClick={() => chain().addColumnAfter().run()}>
            + colonne
          </ToolButton>
          <ToolButton label="Supprimer la ligne" onClick={() => chain().deleteRow().run()}>
            − ligne
          </ToolButton>
          <ToolButton label="Supprimer la colonne" onClick={() => chain().deleteColumn().run()}>
            − colonne
          </ToolButton>
          <ToolButton label="Ligne d’en-tête" onClick={() => chain().toggleHeaderRow().run()}>
            En-tête
          </ToolButton>
          <ToolButton label="Supprimer le tableau" onClick={() => chain().deleteTable().run()}>
            Supprimer
          </ToolButton>
        </div>
      ) : null}

      {state.image ? (
        <div className="gd-ed-context">
          <label className="gd-ed-context-label" htmlFor={`${ids}-alt-edit`}>
            Texte alternatif
          </label>
          <input
            id={`${ids}-alt-edit`}
            className="pk-input"
            value={state.imageAlt}
            maxLength={300}
            onChange={(event) =>
              editor.chain().updateAttributes('image', { alt: event.target.value }).run()
            }
          />
        </div>
      ) : null}

      {panel === 'link' ? (
        <div className="gd-ed-panel">
          <label className="pk-field-label" htmlFor={`${ids}-href`}>
            Adresse du lien
          </label>
          <div className="gd-ed-panel-row">
            <input
              id={`${ids}-href`}
              className="pk-input"
              value={href}
              placeholder="/guides/temps-de-passage-trail ou https://…"
              autoFocus
              onChange={(event) => setHref(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  applyLink();
                }
                if (event.key === 'Escape') setPanel(null);
              }}
            />
            <button type="button" className="pk-btn pk-button-primary" onClick={applyLink}>
              Appliquer
            </button>
          </div>
          <p className="ad-muted">
            Laissez vide pour retirer le lien. Privilégiez les pages du site.
          </p>
          {linkError === null ? null : (
            <p className="pk-field-error" role="alert">
              {linkError}
            </p>
          )}
        </div>
      ) : null}

      {panel === 'image' ? (
        <ImagePanel
          ids={ids}
          alt={alt}
          setAlt={setAlt}
          uploading={uploading}
          error={imageError}
          onUpload={uploadImage}
        />
      ) : null}
    </div>
  );
}

function ImagePanel({
  ids,
  alt,
  setAlt,
  uploading,
  error,
  onUpload,
}: {
  readonly ids: string;
  readonly alt: string;
  readonly setAlt: (value: string) => void;
  readonly uploading: boolean;
  readonly error: string | null;
  readonly onUpload: (
    form: HTMLFormElement | null,
    input: HTMLInputElement | null,
  ) => Promise<void>;
}) {
  // Pas de <form> imbriqué dans le formulaire du guide : un simple groupe.
  return (
    <div className="gd-ed-panel" role="group" aria-labelledby={`${ids}-image-title`}>
      <p id={`${ids}-image-title`} className="pk-field-label">
        Ajouter une image
      </p>
      <div className="gd-ed-panel-grid">
        <div className="pk-field">
          <label className="pk-field-label" htmlFor={`${ids}-file`}>
            Fichier (JPEG, PNG, WebP ou AVIF, 5 Mo au plus)
          </label>
          <input
            id={`${ids}-file`}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/avif"
          />
        </div>
        <div className="pk-field">
          <label className="pk-field-label" htmlFor={`${ids}-alt`}>
            Texte alternatif (obligatoire)
          </label>
          <input
            id={`${ids}-alt`}
            className="pk-input"
            value={alt}
            maxLength={300}
            placeholder="Un coureur remplit ses flasques au ravitaillement"
            onChange={(event) => setAlt(event.target.value)}
          />
        </div>
      </div>
      <button
        type="button"
        className="pk-btn pk-button-primary"
        disabled={uploading}
        aria-busy={uploading}
        onClick={(event) => {
          const panel = event.currentTarget.closest('.gd-ed-panel');
          void onUpload(null, panel?.querySelector<HTMLInputElement>('input[type="file"]') ?? null);
        }}
      >
        {uploading ? 'Envoi…' : 'Insérer l’image'}
      </button>
      {error === null ? null : (
        <p className="pk-field-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function GuideEditor({
  initial,
  onChange,
  labelId,
}: {
  readonly initial: JSONContent;
  readonly onChange: (json: JSONContent) => void;
  readonly labelId: string;
}) {
  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        strike: false,
        underline: false,
        link: { openOnClick: false, autolink: false, linkOnPaste: true },
      }),
      Placeholder.configure({
        placeholder: 'Commencez par un paragraphe qui répond directement à la question du titre…',
      }),
      Callout,
      Table.configure({ resizable: false }),
      TableRow,
      PlainHeader,
      PlainCell,
      Image.configure({ inline: false, allowBase64: false }),
    ],
    content: initial,
    editorProps: {
      attributes: {
        class: 'gd-ed-content',
        'aria-labelledby': labelId,
        'aria-multiline': 'true',
        role: 'textbox',
      },
    },
    onUpdate: ({ editor: current }) => onChange(current.getJSON()),
  });

  if (editor === null) {
    return <div className="gd-ed gd-ed-loading">Chargement de l’éditeur…</div>;
  }

  return (
    <div className="gd-ed">
      <Toolbar editor={editor} />
      <EditorContent editor={editor} />
    </div>
  );
}
