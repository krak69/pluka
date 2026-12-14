import { describe, expect, it } from 'vitest';

import {
  MAX_ATTENTION_ITEMS,
  eventSiteChecklist,
  organizerAttention,
  type EventSiteEditor,
} from '../src/index.js';

/**
 * L'accueil organisateur — 00_PRODUCT_SPEC §26.
 *
 * Quatre sujets au plus, À faire d'abord, et aucune alerte par observation.
 */

const COMPLETE_SITE = {
  eventId: 'e',
  status: 'published',
  accentColor: null,
  headingFont: null,
  logoPath: 'e/logo.webp',
  coverPath: 'e/cover.webp',
  contactEmail: 'courses@trail.test',
  publishedAt: '2026-01-01T00:00:00Z',
  presentation: 'Une course de village.',
  venue: null,
  links: {
    results: null,
    live: null,
    volunteers: null,
    newsletter: null,
    facebook: null,
    instagram: null,
    strava: null,
  },
  video: null,
  volunteers: { text: null, contactName: null, email: null, phone: null, photoPath: null },
} satisfies NonNullable<EventSiteEditor['site']>;

function editor(overrides: Partial<EventSiteEditor> = {}): EventSiteEditor {
  return {
    organizationName: 'Org',
    permissions: { role: 'owner', canEdit: true, canPublish: true },
    events: [],
    event: { id: 'e', name: 'Trail', slug: 'trail', status: 'published' },
    site: COMPLETE_SITE,
    sections: [{ title: 'Douches', body: 'Au gymnase.', moment: 'after', topicKey: 'showers' }],
    figures: [],
    gallery: [{ id: 'p', path: 'e/p.webp', alt: null }],
    program: [],
    edition: {
      id: 'ed',
      year: 2026,
      slug: '2026',
      startDate: '2026-06-20',
      endDate: null,
      status: 'published',
      registrationUrl: 'https://inscriptions.example',
      registrationOpensAt: null,
      registrationClosesAt: null,
      bibPickupStartsAt: null,
    },
    races: [],
    documents: [],
    blockers: [],
    ...overrides,
  };
}

const keys = (input: EventSiteEditor, today = '2026-06-01') =>
  organizerAttention(input, null, today).map((item) => item.key);

describe('l’accueil organisateur', () => {
  it('site complet et en ligne : rien à faire, seulement ce qu’il faut savoir', () => {
    const items = organizerAttention(editor(), null, '2026-06-01');

    expect(items.map((item) => item.kind)).toEqual(['know', 'know']);
    expect(items[1]?.text).toBe('Dans 19 jours.');
  });

  it('réunit les manques du site en un seul sujet, qui ouvre le premier', () => {
    const items = organizerAttention(
      editor({ site: { ...COMPLETE_SITE, presentation: null, contactEmail: null } }),
      null,
      '2026-06-01',
    );

    expect(items.filter((item) => item.key === 'complete')).toHaveLength(1);
    expect(items[0]).toMatchObject({
      kind: 'todo',
      text: 'Il manque : présentation, adresse de contact.',
      action: { target: { screen: 'site', tab: 'presentation' } },
    });
  });

  it('classe À faire, À vérifier, À savoir, et s’arrête à quatre sujets', () => {
    const items = organizerAttention(
      editor({ site: { ...COMPLETE_SITE, status: 'draft', logoPath: null } }),
      { failed: 1, expired: 0 },
      '2026-06-01',
    );

    expect(items.map((item) => item.kind)).toEqual(['todo', 'todo', 'check', 'know']);
    expect(items.length).toBeLessThanOrEqual(MAX_ATTENTION_ITEMS);
  });

  it('ne propose pas à un lecteur ce qu’il ne peut pas faire', () => {
    const viewer = editor({
      permissions: { role: 'viewer', canEdit: false, canPublish: false },
      site: { ...COMPLETE_SITE, status: 'draft', logoPath: null },
    });

    expect(keys(viewer)).toEqual(['edition']);
  });

  it('un éditeur complète le site, mais ne le met pas en ligne', () => {
    const member = editor({
      permissions: { role: 'editor', canEdit: true, canPublish: false },
      site: { ...COMPLETE_SITE, status: 'draft', logoPath: null },
    });

    expect(keys(member)).toEqual(['complete', 'edition']);
  });

  it('dit ce qui bloque, et ne demande pas de mettre en ligne', () => {
    const blocked = editor({
      blockers: ['event_not_published'],
      site: { ...COMPLETE_SITE, status: 'draft' },
    });

    expect(keys(blocked)).toEqual(['blocker', 'edition']);
  });

  it('un site suspendu se dit, sans geste à proposer', () => {
    const suspended = editor({ site: { ...COMPLETE_SITE, status: 'suspended' } });
    const items = organizerAttention(suspended, null, '2026-06-01');

    expect(items[0]).toMatchObject({ key: 'suspended', action: null });
    expect(items.some((item) => item.key === 'publish')).toBe(false);
  });

  it('distingue le jour même, le lendemain et une édition passée', () => {
    const text = (today: string) =>
      organizerAttention(editor(), null, today).find((item) => item.key === 'edition');

    expect(text('2026-06-20')?.text).toBe('C’est aujourd’hui.');
    expect(text('2026-06-19')?.text).toBe('C’est demain.');
    expect(text('2026-06-21')?.title).toBe('L’édition 2026 est passée');
  });

  it('une course sur plusieurs jours reste en cours jusqu’à sa fin', () => {
    const edition = editor().edition;
    const multiDay = editor({
      edition: edition === null ? null : { ...edition, endDate: '2026-06-22' },
    });

    expect(
      organizerAttention(multiDay, null, '2026-06-21').find((item) => item.key === 'edition')?.text,
    ).toBe('C’est aujourd’hui.');
  });

  it('une contradiction passe avant les manques du site', () => {
    const items = organizerAttention(
      editor({ site: { ...COMPLETE_SITE, logoPath: null } }),
      null,
      '2026-06-01',
      { conflicts: 2, toCheck: 5, raceSlug: '42-km' },
    );

    expect(items[0]).toMatchObject({
      key: 'information-conflicts',
      kind: 'todo',
      title: '2 contradictions dans vos informations',
      action: { target: { screen: 'informations', raceSlug: '42-km' } },
    });
    expect(items[1]?.key).toBe('complete');
  });

  it('des informations à vérifier forment un seul sujet, à vérifier', () => {
    const items = organizerAttention(editor(), null, '2026-06-01', {
      conflicts: 0,
      toCheck: 1,
      raceSlug: '42-km',
    });

    expect(items[0]).toMatchObject({
      key: 'information-review',
      kind: 'check',
      title: 'Une information à vérifier',
    });
    expect(items.filter((item) => item.key.startsWith('information'))).toHaveLength(1);
  });

  it('des contenus signalés dans la Communauté : un sujet à faire, qui mène aux signalements', () => {
    const items = organizerAttention(
      editor({ site: { ...COMPLETE_SITE, logoPath: null } }),
      null,
      '2026-06-01',
      null,
      { reported: 2 },
    );

    expect(items[0]).toEqual({
      key: 'community-reports',
      kind: 'todo',
      title: '2 contenus à traiter dans la Communauté',
      text: 'Des participants les ont signalés. Masquez-les, ou gardez-les en ligne.',
      action: { label: 'Traiter les signalements', target: { screen: 'community' } },
    });
    // Ce que les participants écrivent passe avant l'habillage du site.
    expect(items[1]?.key).toBe('complete');
  });

  it('un seul contenu signalé se dit au singulier ; une contradiction passe encore avant', () => {
    const items = organizerAttention(
      editor(),
      null,
      '2026-06-01',
      { conflicts: 1, toCheck: 0, raceSlug: '42-km' },
      { reported: 1 },
    );

    expect(items.map((item) => item.key).slice(0, 2)).toEqual([
      'information-conflicts',
      'community-reports',
    ]);
    expect(items[1]?.title).toBe('Un contenu à traiter dans la Communauté');
  });

  it('rien de signalé, ou un rôle qui ne modère pas (rien de passé) : aucun sujet', () => {
    expect(keys(editor())).not.toContain('community-reports');
    expect(
      organizerAttention(editor(), null, '2026-06-01', null, { reported: 0 }).map(
        (item) => item.key,
      ),
    ).not.toContain('community-reports');
  });

  it('rien à décider : aucun sujet sur les informations', () => {
    const items = organizerAttention(editor(), null, '2026-06-01', {
      conflicts: 0,
      toCheck: 0,
      raceSlug: '42-km',
    });

    expect(items.some((item) => item.key.startsWith('information'))).toBe(false);
  });

  it('ne demande pas à un lecteur de vérifier ce qu’il ne peut pas trancher', () => {
    const items = organizerAttention(
      editor({ permissions: { role: 'viewer', canEdit: false, canPublish: false } }),
      null,
      '2026-06-01',
      { conflicts: 1, toCheck: 3, raceSlug: '42-km' },
    );

    expect(items.some((item) => item.key.startsWith('information'))).toBe(false);
  });

  it('sans événement, il n’y a rien à dire', () => {
    expect(organizerAttention(editor({ event: null }), null, '2026-06-01')).toEqual([]);
  });

  it('un site jamais enregistré a tout à compléter', () => {
    const checklist = eventSiteChecklist(editor({ site: null, sections: [], gallery: [] }));

    expect(checklist.filter((item) => item.done).map((item) => item.label)).toEqual([
      'Lien d’inscription',
    ]);
  });
});

describe('organizerAttention — questions sans réponse (0141)', () => {
  it('un thème sans réponse publiée devient un sujet à vérifier, avec son geste', () => {
    const item = organizerAttention(editor(), null, '2026-06-01', null, null, {
      label: 'Transport',
      participantCount: 14,
      others: 1,
    }).find((candidate) => candidate.key === 'questions');
    expect(item).toMatchObject({
      kind: 'check',
      title: 'Des participants cherchent une information : transport',
      text: '14 participants n’ont pas trouvé de réponse publiée ces 7 derniers jours, et un autre sujet est dans le même cas.',
      action: { label: 'Voir les questions', target: { screen: 'questions' } },
    });
  });

  it('sans agrégat, pas de sujet', () => {
    expect(
      organizerAttention(editor(), null, '2026-06-01').some((item) => item.key === 'questions'),
    ).toBe(false);
  });
});

describe('organizerAttention — course à compléter', () => {
  const course = {
    races: [
      { slug: 'court', name: 'Le court', missing: [] },
      { slug: 'long', name: 'Le long', missing: ['cutoffs', 'equipment'] as const },
      { slug: 'ultra', name: 'L’ultra', missing: ['equipment'] as const },
    ],
  };

  it('un seul sujet pour l’édition, compté par épreuve, qui ouvre la première concernée', () => {
    const item = organizerAttention(editor(), null, '2026-06-01', null, null, null, course).find(
      (candidate) => candidate.key === 'course',
    );
    expect(item).toMatchObject({
      kind: 'todo',
      title: 'Complétez votre course',
      text: 'Il manque : barrières horaires (1 épreuve) et matériel obligatoire (2 épreuves). Vos coureurs ne les retrouvent pas dans leur Plan.',
      action: {
        label: 'Compléter Le long',
        target: { screen: 'race', raceSlug: 'long', panel: 'parcours' },
      },
    });
  });

  it('seul le matériel manque : le geste ouvre le matériel', () => {
    const item = organizerAttention(editor(), null, '2026-06-01', null, null, null, {
      races: [{ slug: 'solo', name: 'Solo', missing: ['equipment'] }],
    }).find((candidate) => candidate.key === 'course');
    expect(item).toMatchObject({
      text: 'Il manque : matériel obligatoire. Vos coureurs ne les retrouvent pas dans leur Plan.',
      action: {
        label: 'Compléter la course',
        target: { screen: 'race', raceSlug: 'solo', panel: 'materiel' },
      },
    });
  });

  it('une course complète, ou un lecteur : pas de sujet', () => {
    const complete = { races: [{ slug: 'solo', name: 'Solo', missing: [] }] };
    expect(
      organizerAttention(editor(), null, '2026-06-01', null, null, null, complete).some(
        (item) => item.key === 'course',
      ),
    ).toBe(false);
    const reader = editor({ permissions: { role: 'viewer', canEdit: false, canPublish: false } });
    expect(
      organizerAttention(reader, null, '2026-06-01', null, null, null, course).some(
        (item) => item.key === 'course',
      ),
    ).toBe(false);
  });

  it('passe avant les manques du site', () => {
    const incomplete = editor({ site: { ...COMPLETE_SITE, logoPath: null } });
    const keys = organizerAttention(incomplete, null, '2026-06-01', null, null, null, course).map(
      (item) => item.key,
    );
    expect(keys.indexOf('course')).toBeLessThan(keys.indexOf('complete'));
  });
});

describe('organizerAttention — participants à vérifier', () => {
  it('un dossard en double est un sujet à vérifier, qui ouvre « À vérifier »', () => {
    const item = organizerAttention(editor(), null, '2026-06-01', null, null, null, null, {
      bibConflicts: 2,
      failedInvitations: 3,
    }).find((candidate) => candidate.key === 'participants-check');
    expect(item).toMatchObject({
      kind: 'check',
      title: '2 participants à vérifier',
      text: 'Leur dossard est attribué deux fois. Et 3 invitations ne sont pas parties.',
      action: { label: 'Vérifier', target: { screen: 'participants', panel: 'a-verifier' } },
    });
  });

  it('sans dossard en double, les invitations en échec suffisent', () => {
    const item = organizerAttention(editor(), null, '2026-06-01', null, null, null, null, {
      bibConflicts: 0,
      failedInvitations: 1,
    }).find((candidate) => candidate.key === 'participants-check');
    expect(item).toMatchObject({
      title: 'Une invitation de participant n’est pas partie',
      action: { target: { screen: 'participants', panel: 'echec' } },
    });
  });

  it('rien à reprendre : pas de sujet', () => {
    expect(
      organizerAttention(editor(), null, '2026-06-01', null, null, null, null, {
        bibConflicts: 0,
        failedInvitations: 0,
      }).some((item) => item.key === 'participants-check'),
    ).toBe(false);
  });
});
