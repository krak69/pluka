import { COMMUNITY_CATEGORIES, type CommunityModerationQueue } from '@pluka/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { HiddenNotice } from '@/app/(shell)/communaute/community-ui';
import {
  CategoryForm,
  HideForm,
  ModerationButton,
} from '@/app/(shell)/communaute/moderation-forms';
import { ModerationQueue } from '@/app/org/[organizationId]/communaute/moderation-queue';
import {
  COMMUNITY_HIDDEN_VIEW,
  COMMUNITY_REPORT_REASON_LABELS,
  communityListHref,
} from '@/lib/community-format';
import { courseHref } from '@/lib/organizer-course';

/**
 * Modération de la Communauté — 03_PRIVACY_RLS §55 ; 05_ROUTES_FLOWS §6.5 ;
 * 0116.
 *
 * La file montre un contenu par carte, ses signalements sans leur déclarant,
 * et les gestes que son état permet ; un contenu supprimé par son auteur n'a
 * plus ni texte ni lien, seulement ses signalements à clore.
 */

const EDITION = 'aaaaaaaa-0000-4000-8000-000000000012';
const THREAD = 'aaaaaaaa-0000-4000-8000-000000000191';
const POST = 'aaaaaaaa-0000-4000-8000-000000000192';
const GONE = 'aaaaaaaa-0000-4000-8000-000000000193';
const HIDDEN = 'aaaaaaaa-0000-4000-8000-000000000194';
const NOW = new Date('2026-12-02T12:00:00.000Z');

const QUEUE: CommunityModerationQueue = {
  reported: [
    {
      kind: 'post',
      threadId: THREAD,
      postId: POST,
      status: 'published',
      threadTitle: 'Bâtons autorisés ?',
      body: 'Achetez mes **bâtons** sur mon site.',
      authorLabel: 'Bruno',
      createdAt: '2026-12-02T09:00:00.000Z',
      changedAt: '2026-12-02T09:00:00.000Z',
      lastReportedAt: '2026-12-02T10:00:00.000Z',
      hiddenReason: null,
      hiddenNote: null,
      reports: [
        {
          reportId: 'r-1',
          reason: 'spam',
          details: 'Pub pour sa boutique',
          createdAt: '2026-12-02T09:30:00.000Z',
        },
        { reportId: 'r-2', reason: 'abuse', details: null, createdAt: '2026-12-02T10:00:00.000Z' },
      ],
    },
    {
      kind: 'thread',
      threadId: GONE,
      postId: null,
      status: 'deleted',
      threadTitle: null,
      body: null,
      authorLabel: 'Alice D.',
      createdAt: '2026-12-01T09:00:00.000Z',
      changedAt: '2026-12-02T08:00:00.000Z',
      lastReportedAt: '2026-12-01T10:00:00.000Z',
      hiddenReason: null,
      hiddenNote: null,
      reports: [
        { reportId: 'r-3', reason: 'other', details: null, createdAt: '2026-12-01T10:00:00.000Z' },
      ],
    },
  ],
  hidden: [
    {
      kind: 'thread',
      threadId: HIDDEN,
      postId: null,
      status: 'hidden',
      threadTitle: 'Navette du matin',
      body: 'Qui monte ?',
      authorLabel: 'Camille M.',
      createdAt: '2026-11-30T09:00:00.000Z',
      changedAt: '2026-12-01T18:00:00.000Z',
      hiddenReason: 'misinformation',
      hiddenNote: 'Horaire de navette faux.',
    },
  ],
};

function cards(markup: string): readonly string[] {
  return markup.split('<li class="md-item').slice(1);
}

/** Les motifs cochés d'avance dans un formulaire, balise par balise (l'ordre des attributs varie). */
function checkedReasons(markup: string): readonly string[] {
  return [...markup.matchAll(/<input\b[^>]*>/g)]
    .map((match) => match[0])
    .filter((tag) => tag.includes('name="reason"') && tag.includes('checked=""'))
    .map((tag) => /value="([a-z]+)"/u.exec(tag)?.[1] ?? '');
}

function gestures(card: string): readonly string[] {
  return [...card.matchAll(/name="gesture" value="([a-z]+)"/g)].map((match) => match[1] as string);
}

describe('file de modération', () => {
  const markup = renderToStaticMarkup(
    <ModerationQueue queue={QUEUE} now={NOW} timeZone="Europe/Paris" />,
  );
  const [reported, deleted, hidden] = cards(markup) as [string, string, string];

  it('une réponse signalée : son sujet, son texte, ses signalements ; masquer ou garder en ligne', () => {
    expect(reported).toContain('Réponse');
    expect(reported).toContain('Bâtons autorisés ?');
    expect(reported).toContain('<strong>bâtons</strong>');
    expect(reported).toContain('2 signalements');
    expect(reported).toContain('Publicité ou spam');
    expect(reported).toContain('Pub pour sa boutique');
    expect(gestures(reported)).toEqual(['hide', 'keep']);
    // Spam et propos blessants à égalité : le plus ancien est proposé.
    expect(checkedReasons(reported)).toEqual(['spam']);
    expect(reported).toContain(`href="/communaute/sujets/${THREAD}#reponse-${POST}"`);
  });

  it('§55 — aucun déclarant, aucun identifiant de compte', () => {
    expect(markup).not.toMatch(/déclar|signalé par|reporter/iu);
  });

  it('supprimé par son auteur : ni texte ni lien, ses signalements se closent', () => {
    expect(deleted).toContain('Supprimé par son auteur');
    expect(deleted).not.toContain('/communaute/sujets/');
    expect(gestures(deleted)).toEqual(['hide']);
    expect(deleted).toContain('Clore les signalements');
  });

  it('un contenu masqué se rétablit, et se relit dans sa discussion', () => {
    expect(hidden).toContain('md-item-hidden');
    expect(hidden).toContain(COMMUNITY_REPORT_REASON_LABELS.misinformation);
    expect(hidden).toContain('Horaire de navette faux.');
    expect(gestures(hidden)).toEqual(['restore']);
    expect(hidden).toContain(`href="/communaute/sujets/${HIDDEN}"`);
  });

  it('rien à traiter, rien de masqué : chaque liste le dit', () => {
    const empty = renderToStaticMarkup(
      <ModerationQueue queue={{ reported: [], hidden: [] }} now={NOW} timeZone="Europe/Paris" />,
    );
    expect(empty).toContain('Aucun signalement à traiter.');
    expect(empty).toContain('Aucun contenu masqué.');
  });
});

describe('geste de modération', () => {
  it('poste le geste et sa cible, rien d’autre', () => {
    const markup = renderToStaticMarkup(
      <ModerationButton gesture="hide" threadId={THREAD} postId={POST} variant="quiet" />,
    );
    const names = [...markup.matchAll(/<input[^>]*name="([^"]+)"/g)].map((match) => match[1]);

    expect(names).toEqual(['gesture', 'threadId', 'postId']);
    expect(markup).toContain('Masquer');
  });

  it('un sujet : pas de réponse visée', () => {
    const markup = renderToStaticMarkup(<ModerationButton gesture="restore" threadId={THREAD} />);
    expect(markup).not.toContain('name="postId"');
    expect(markup).toContain('Rétablir');
  });
});

describe('motif de masquage (0117)', () => {
  it('masquer demande un motif parmi ceux des signalements, et propose une précision', () => {
    const markup = renderToStaticMarkup(<HideForm threadId={THREAD} postId={POST} />);
    const names = [
      ...new Set(
        [...markup.matchAll(/<(?:input|textarea)[^>]*name="([^"]+)"/g)].map((match) => match[1]),
      ),
    ];

    expect(names).toEqual(['gesture', 'threadId', 'postId', 'reason', 'note']);
    expect(
      [...markup.matchAll(/name="reason"[^>]*value="([a-z]+)"/g)].map((match) => match[1]),
    ).toEqual(['spam', 'abuse', 'misinformation', 'privacy', 'other']);
    expect(markup).toContain('required=""');
    expect(markup).toContain('maxLength="500"');
    expect(markup).toContain('L’auteur verra ce motif');
  });

  it('l’auteur lit le motif, la précision, et comment contester', () => {
    const markup = renderToStaticMarkup(
      <HiddenNotice reason="privacy" note="Numéro de téléphone publié." mine what="réponse" />,
    );

    expect(markup).toContain('Masquée par la modération');
    expect(markup).toContain(COMMUNITY_REPORT_REASON_LABELS.privacy);
    expect(markup).toContain('Numéro de téléphone publié.');
    expect(markup).toContain('href="mailto:hello@pluka.run"');
  });

  it('la modération lit le motif ; un masquage plus ancien se dit « non précisé »', () => {
    const markup = renderToStaticMarkup(
      <HiddenNotice reason={null} note={null} mine={false} what="sujet" />,
    );

    expect(markup).toContain('non précisé');
    expect(markup).toContain('Les participants ne le voient plus.');
    expect(markup).not.toContain('mailto:');
  });
});

describe('vue « Masqués » de la Communauté', () => {
  it('une adresse à part, qui ne se confond pas avec une catégorie', () => {
    expect(communityListHref(EDITION, { view: COMMUNITY_HIDDEN_VIEW })).toBe(
      `/communaute?edition=${EDITION}&vue=masques`,
    );
    expect(communityListHref(EDITION, { category: 'race' })).not.toContain('vue=');
  });
});

describe('catégorie d’un sujet (0118)', () => {
  const markup = renderToStaticMarkup(<CategoryForm threadId={THREAD} current="other" />);

  it('poste le sujet et sa nouvelle catégorie, rien d’autre', () => {
    const names = [...markup.matchAll(/<(?:input|select)[^>]*name="([^"]+)"/g)].map(
      (match) => match[1],
    );
    expect(names).toEqual(['threadId', 'category']);
  });

  it('toutes les catégories, la catégorie actuelle choisie', () => {
    const options = [...markup.matchAll(/<option[^>]*value="([a-z_]+)"/g)].map((match) => match[1]);
    expect(options).toEqual([...COMMUNITY_CATEGORIES]);
    expect(markup).toMatch(/<option[^>]*value="other"[^>]*selected=""/u);
  });

  it('un geste nommé pour un lecteur d’écran', () => {
    expect(markup).toContain('Changer');
    expect(markup).toContain('la catégorie');
  });
});

describe('onglet Communauté de l’organisation', () => {
  it('garde l’événement et l’édition choisis', () => {
    expect(courseHref('org-1', 'communaute', { event: 'clochers', year: 2027 }, 'communaute')).toBe(
      '/org/org-1/communaute?evenement=clochers&edition=2027',
    );
  });
});
