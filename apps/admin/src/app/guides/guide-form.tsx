'use client';

import { Input } from '@pluka/ui';
import type { JSONContent } from '@tiptap/react';
import Link from 'next/link';
import { useActionState, useEffect, useId, useState } from 'react';

import type { ActionState } from '@/app/actions';
import { saveGuideAction } from '@/app/guide-actions';

import { GuideEditor } from './guide-editor';

const INITIAL: ActionState = {};

/**
 * Un guide de l'éditeur — création et édition (0178).
 *
 * Aucune règle ici : `saveGuide` valide, la base garde. Les longueurs
 * affichées sont des repères (les conseils de référencement, sous le
 * formulaire, disent pourquoi) ; seules les bornes du domaine refusent.
 */
export interface GuideFormValues {
  readonly guideId: string | null;
  readonly slug: string;
  readonly title: string;
  readonly h1: string;
  readonly description: string;
  readonly body: JSONContent;
  readonly relatedLabel: string;
  readonly relatedHref: string;
  /** Publié au moins une fois : l'adresse est figée. */
  readonly slugLocked: boolean;
}

export const EMPTY_GUIDE: GuideFormValues = {
  guideId: null,
  slug: '',
  title: '',
  h1: '',
  description: '',
  body: { type: 'doc', content: [{ type: 'paragraph' }] },
  relatedLabel: '',
  relatedHref: '',
  slugLocked: false,
};

/** Pages produit qui affichent les guides reliés (`RelatedGuides` du site). */
const RELATED_PAGES = [
  { href: '/plan-de-course', label: 'Le plan de course avec PLUKA' },
  { href: '/nutrition', label: 'La nutrition avec PLUKA' },
  { href: '/preparation', label: 'La préparation avec PLUKA' },
  { href: '/assistance', label: 'L’assistance avec PLUKA' },
] as const;

function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/, '');
}

function Counter({
  value,
  ideal,
}: {
  readonly value: string;
  readonly ideal: readonly [number, number];
}) {
  const length = value.trim().length;
  const ok = length >= ideal[0] && length <= ideal[1];
  return (
    <span className={ok ? 'gd-counter is-ok' : 'gd-counter'}>
      {length} caractères · repère {ideal[0]} à {ideal[1]}
    </span>
  );
}

export function GuideForm({
  guide,
  siteUrl,
}: {
  readonly guide: GuideFormValues;
  readonly siteUrl: string;
}) {
  const [state, action, pending] = useActionState(saveGuideAction, INITIAL);
  const errors = state.fieldErrors ?? {};
  const ids = useId();

  const [title, setTitle] = useState(guide.title);
  const [h1, setH1] = useState(guide.h1);
  const [description, setDescription] = useState(guide.description);
  const [slug, setSlug] = useState(guide.slug);
  const [slugTouched, setSlugTouched] = useState(guide.guideId !== null);
  const [related, setRelated] = useState(guide.relatedHref);
  const [body, setBody] = useState<JSONContent>(guide.body);
  const [dirty, setDirty] = useState(false);

  // Quitter la page avec des modifications non enregistrées se confirme.
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const relatedPage = RELATED_PAGES.find((page) => page.href === related);
  const displayUrl = `${siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')}/guides/${slug || '…'}`;
  const bodyError = Object.entries(errors).find(([key]) => key.startsWith('body'))?.[1];

  return (
    <form
      action={action}
      className="gd-form"
      onChange={() => setDirty(true)}
      onSubmit={() => setDirty(false)}
    >
      {guide.guideId === null ? null : <input type="hidden" name="guideId" value={guide.guideId} />}
      <input type="hidden" name="body" value={JSON.stringify(body)} />
      <input type="hidden" name="relatedLabel" value={relatedPage?.label ?? ''} />

      <section className="ad-org-panel" aria-labelledby={`${ids}-text`}>
        <h2 id={`${ids}-text`} className="ad-org-panel-title">
          Le guide
        </h2>
        <Input
          id={`${ids}-h1`}
          name="h1"
          label="Titre affiché en haut de la page (h1)"
          required
          autoComplete="off"
          value={h1}
          onChange={(event) => {
            setH1(event.target.value);
            if (!slugTouched && !guide.slugLocked) setSlug(slugify(event.target.value));
          }}
          error={errors['h1']}
        />
        <p id={`${ids}-body-label`} className="pk-field-label gd-body-label">
          Texte
        </p>
        <GuideEditor
          initial={guide.body}
          labelId={`${ids}-body-label`}
          onChange={(json) => {
            setBody(json);
            setDirty(true);
          }}
        />
        {bodyError === undefined ? null : (
          <p className="pk-field-error" role="alert">
            Texte : {bodyError}
          </p>
        )}
      </section>

      <section className="ad-org-panel" aria-labelledby={`${ids}-seo`}>
        <h2 id={`${ids}-seo`} className="ad-org-panel-title">
          Référencement
        </h2>

        <div className="pk-field">
          <Input
            id={`${ids}-title`}
            name="title"
            label="Titre dans Google et dans l’onglet"
            required
            autoComplete="off"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            error={errors['title']}
          />
          <Counter value={title} ideal={[30, 65]} />
        </div>

        <div className="pk-field">
          <label className="pk-field-label" htmlFor={`${ids}-description`}>
            Description dans Google
          </label>
          <textarea
            id={`${ids}-description`}
            name="description"
            className="pk-input gd-textarea"
            rows={3}
            required
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            aria-invalid={errors['description'] === undefined ? undefined : true}
          />
          <Counter value={description} ideal={[120, 160]} />
          {errors['description'] === undefined ? null : (
            <p className="pk-field-error">{errors['description']}</p>
          )}
        </div>

        <div className="pk-field">
          <Input
            id={`${ids}-slug`}
            name="slug"
            label="Adresse de la page"
            required
            autoComplete="off"
            value={slug}
            readOnly={guide.slugLocked}
            onChange={(event) => {
              setSlugTouched(true);
              setSlug(
                slugify(event.target.value.replace(/\s/g, '-')) +
                  (event.target.value.endsWith('-') ? '-' : ''),
              );
            }}
            error={errors['slug']}
          />
          <span className="ad-muted">
            {guide.slugLocked
              ? 'Publié une fois : l’adresse ne change plus, pour ne pas casser les liens.'
              : 'Minuscules, chiffres et tirets. Elle se fige à la première publication.'}
          </span>
        </div>

        <div className="pk-field">
          <label className="pk-field-label" htmlFor={`${ids}-related`}>
            Page produit reliée
          </label>
          <select
            id={`${ids}-related`}
            name="relatedHref"
            className="pk-input"
            value={related}
            onChange={(event) => setRelated(event.target.value)}
          >
            <option value="">Aucune</option>
            {RELATED_PAGES.map((page) => (
              <option key={page.href} value={page.href}>
                {page.href}
              </option>
            ))}
          </select>
          <span className="ad-muted">La page choisie propose ce guide à ses visiteurs.</span>
        </div>

        <figure className="gd-snippet" aria-labelledby={`${ids}-snippet`}>
          <figcaption id={`${ids}-snippet`} className="pk-field-label">
            Aperçu dans les résultats de recherche
          </figcaption>
          <p className="gd-snippet-url">{displayUrl}</p>
          <p className="gd-snippet-title">
            {title.trim() === '' ? 'Titre du guide' : `${title.trim()} — PLUKA`}
          </p>
          <p className="gd-snippet-description">
            {description.trim() === '' ? 'La description du guide.' : description.trim()}
          </p>
        </figure>
      </section>

      <div className="ad-form-actions">
        <Link href="/guides" className="pk-btn pk-button-secondary">
          Retour aux guides
        </Link>
        <button
          type="submit"
          className="pk-btn pk-button-primary"
          disabled={pending}
          aria-busy={pending}
        >
          {guide.guideId === null ? 'Créer le brouillon' : 'Enregistrer'}
        </button>
      </div>

      {state.error === undefined ? null : (
        <p className="pk-field-error" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
