import {
  DbError,
  type EventSiteEditingRepository,
  type EventSiteEditionRecord,
  type EventSiteRaceRecord,
  type EventSiteRecord,
  type SaveEventSiteInput,
} from '@pluka/db';
import { beforeEach, describe, expect, it } from 'vitest';

import {
  EventSiteImageRejected,
  civilToInstant,
  currentSiteEdition,
  duplicateEdition,
  getEventSiteEditor,
  getOrganizerCourse,
  removeEventSiteImage,
  addEventSiteGalleryPhoto,
  parseSiteVideoUrl,
  removeEventSiteGalleryPhoto,
  saveEventSite,
  siteVideoPlayerUrl,
  setEventSiteDocumentPublic,
  setEventSiteStatus,
  uploadEventSiteImage,
  type EventSiteImageContext,
} from '../src/index.js';

/**
 * L'éditeur du site — EVENT_SITE §4, §5, §8.
 *
 * Owner, admin et editor éditent ; owner et admin publient ; un viewer voit.
 * Un non-membre ne sait pas que l'organisation existe. Rien n'est écrit sous
 * clé de service avant que le rôle soit vérifié.
 */

const ORG = 'aaaaaaaa-0000-4000-8000-000000000001';
const OTHER_ORG = 'aaaaaaaa-0000-4000-8000-000000000002';
const EVENT = 'aaaaaaaa-0000-4000-8000-000000000011';
const EDITION = 'aaaaaaaa-0000-4000-8000-000000000012';
const RACE = 'aaaaaaaa-0000-4000-8000-000000000013';
const FOREIGN_RACE = 'bbbbbbbb-0000-4000-8000-000000000013';
const DOCUMENT = 'aaaaaaaa-0000-4000-8000-000000000091';
const PHOTO = 'aaaaaaaa-0000-4000-8000-0000000000a1';
const FOREIGN_DOCUMENT = 'bbbbbbbb-0000-4000-8000-000000000091';

type Role = 'owner' | 'admin' | 'editor' | 'viewer';

interface World {
  role: Role | null;
  eventSlug: string;
  eventStatus: 'draft' | 'published' | 'archived';
  site: EventSiteRecord | null;
  saved: SaveEventSiteInput[];
  statuses: string[];
  images: { kind: string; path: string | null }[];
  failSetImage: boolean;
  uploads: string[];
  removed: string[];
  processed: number;
  rejectImage: boolean;
  documentToggles: { sourceId: string; isPublic: boolean }[];
  gallery: { id: string; path: string; alt: string | null }[];
  duplicates: unknown[];
  duplicateTaken: boolean;
}

let world: World;

const edition: EventSiteEditionRecord = {
  id: EDITION,
  year: 2026,
  slug: 'trail-de-test-2026',
  startDate: '2026-06-20',
  endDate: null,
  status: 'published',
  registrationUrl: null,
  registrationOpensAt: null,
  registrationClosesAt: null,
  bibPickupStartsAt: null,
};

const race: EventSiteRaceRecord = {
  id: RACE,
  name: '80K',
  slug: '80k',
  startDatetime: '2026-06-20T04:00:00Z',
  timezone: 'Europe/Paris',
  distanceKm: 80,
  elevationGainM: null,
  startLocationName: null,
  registrationUrl: null,
  bibCount: null,
  priceLabel: null,
  publicVisibility: 'public',
  status: 'published',
};

function repository(): EventSiteEditingRepository {
  return {
    listOrganizationEvents: (organizationId) =>
      Promise.resolve(
        organizationId === ORG
          ? [{ id: EVENT, name: 'Trail de Test', slug: world.eventSlug, status: world.eventStatus }]
          : [],
      ),
    findSite: () => Promise.resolve(world.site),
    listSections: () => Promise.resolve([]),
    listFigures: () => Promise.resolve([]),
    listGallery: () => Promise.resolve(world.gallery),
    addGalleryPhoto: (_eventId, path, alt) => {
      world.gallery.push({ id: PHOTO, path, alt });
      return Promise.resolve();
    },
    removeGalleryPhoto: (photoId) => {
      world.gallery = world.gallery.filter((photo) => photo.id !== photoId);
      return Promise.resolve();
    },
    listProgram: () =>
      Promise.resolve([
        {
          startsAt: '2026-06-19T22:30:00Z',
          timezone: 'Europe/Paris',
          title: 'Briefing',
          location: null,
        },
      ]),
    listEditions: () => Promise.resolve([edition]),
    listRaces: () => Promise.resolve([race]),
    duplicateEdition: (sourceEditionId, year, startDate, endDate) => {
      if (world.duplicateTaken) {
        return Promise.reject(
          new DbError({ code: 'conflict', operation: 'duplicate_edition', message: 'pris' }),
        );
      }
      world.duplicates.push({ sourceEditionId, year, startDate, endDate });
      return Promise.resolve();
    },
    save: (input) => {
      world.saved.push(input);
      return Promise.resolve();
    },
    setStatus: (_eventId, status) => {
      world.statuses.push(status);
      return Promise.resolve();
    },
    setImage: (_eventId, kind, path) => {
      if (world.failSetImage) {
        return Promise.reject(
          new DbError({
            code: 'permission_denied',
            operation: 'set_event_site_image',
            message: 'non',
          }),
        );
      }
      world.images.push({ kind, path });
      return Promise.resolve();
    },
    listDocuments: () =>
      Promise.resolve([
        {
          id: DOCUMENT,
          title: 'Règlement 2026',
          sourceType: 'pdf',
          hasFile: true,
          url: null,
          publicDownloadAt: null,
        },
      ]),
    setDocumentPublic: (sourceId, isPublic) => {
      world.documentToggles.push({ sourceId, isPublic });
      return Promise.resolve();
    },
  };
}

function context(): EventSiteImageContext {
  return {
    repositories: {
      eventSiteEditing: repository(),
      organizationTeam: {
        listOwnMemberships: () =>
          Promise.resolve(
            world.role === null
              ? []
              : [
                  {
                    organizationId: ORG,
                    organizationName: 'Org A',
                    role: world.role,
                    suspended: false,
                  },
                ],
          ),
      },
    },
    actor: { userId: '55555555-5555-4555-8555-555555555555' },
    assets: {
      upload: (path) => {
        world.uploads.push(path);
        return Promise.resolve();
      },
      remove: (paths) => {
        world.removed.push(...paths);
        return Promise.resolve();
      },
    },
    images: {
      process: () => {
        world.processed += 1;
        if (world.rejectImage) return Promise.reject(new EventSiteImageRejected());
        return Promise.resolve({
          bytes: new Uint8Array([1, 2, 3]),
          contentType: 'image/webp',
          extension: 'webp',
        });
      },
    },
  };
}

function site(overrides: Partial<EventSiteRecord> = {}): EventSiteRecord {
  return {
    eventId: EVENT,
    status: 'draft',
    accentColor: null,
    headingFont: null,
    logoPath: null,
    coverPath: null,
    contactEmail: null,
    publishedAt: null,
    presentation: null,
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
    ...overrides,
  };
}

const SAVE = {
  organizationId: ORG,
  eventId: EVENT,
  accentColor: '#B8322A',
  headingFont: 'oswald',
  contactEmail: 'courses@trail.test',
  sections: [{ title: ' Hébergement ', body: 'Gîte du col.' }],
  registration: {
    editionId: EDITION,
    editionUrl: 'https://inscriptions.example/2026',
    races: [{ raceId: RACE, url: '' }],
  },
};

const IMAGE = {
  organizationId: ORG,
  eventId: EVENT,
  kind: 'logo',
  contentType: 'image/png',
  bytes: new Uint8Array([137, 80, 78, 71]),
};

beforeEach(() => {
  world = {
    role: 'editor',
    eventSlug: 'trail-de-test',
    eventStatus: 'published',
    site: null,
    saved: [],
    statuses: [],
    images: [],
    failSetImage: false,
    uploads: [],
    removed: [],
    processed: 0,
    rejectImage: false,
    documentToggles: [],
    gallery: [],
    duplicates: [],
    duplicateTaken: false,
  };
});

describe('lire l’éditeur', () => {
  it('dit au lecteur ce qu’il peut faire, sans rien lui ouvrir de plus', async () => {
    world.role = 'viewer';
    const editor = await getEventSiteEditor(context(), {
      organizationId: ORG,
      today: '2026-10-16',
    });

    expect(editor.permissions).toMatchObject({ canEdit: false, canPublish: false });
    expect(editor.event?.slug).toBe('trail-de-test');
    expect(editor.edition?.id).toBe(EDITION);
  });

  it('ne confirme pas l’existence d’une organisation à un non-membre', async () => {
    world.role = null;
    await expect(
      getEventSiteEditor(context(), { organizationId: ORG, today: '2026-10-16' }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('nomme ce qui garderait le site hors ligne', async () => {
    world.eventStatus = 'draft';
    world.eventSlug = 'app';
    const editor = await getEventSiteEditor(context(), {
      organizationId: ORG,
      today: '2026-10-16',
    });

    expect(editor.blockers).toEqual(['event_not_published', 'slug_not_subdomain']);
  });
});

describe('enregistrer le contenu', () => {
  const links = {
    results: 'https://chrono.example/2026',
    live: '',
    volunteers: '',
    newsletter: '',
    facebook: '',
    instagram: '',
    strava: '',
  };

  it('une rubrique proposée prend son titre et son moment dans la liste', async () => {
    await saveEventSite(context(), {
      ...SAVE,
      sections: [
        { title: 'Envoyé par le client', body: 'À 18 h.', moment: 'before', topicKey: 'showers' },
      ],
    });

    expect(world.saved[0]?.sections).toEqual([
      { title: 'Douches', body: 'À 18 h.', moment: 'after', topicKey: 'showers' },
    ]);
  });

  it('une rubrique ajoutée garde le moment choisi, et exige un titre', async () => {
    await saveEventSite(context(), {
      ...SAVE,
      sections: [
        { title: 'Garderie', body: 'Pour les enfants.', moment: 'during', topicKey: null },
      ],
    });
    expect(world.saved[0]?.sections[0]?.moment).toBe('during');

    await expect(
      saveEventSite(context(), {
        ...SAVE,
        sections: [{ title: ' ', body: 'Sans titre.', moment: 'during', topicKey: null }],
      }),
    ).rejects.toMatchObject({
      code: 'validation',
      details: { 'sections.0.title': 'titre requis' },
    });
  });

  it('refuse une rubrique inconnue, ou écrite deux fois', async () => {
    await expect(
      saveEventSite(context(), { ...SAVE, sections: [{ body: 'x', topicKey: 'inconnue' }] }),
    ).rejects.toMatchObject({ code: 'validation' });
    await expect(
      saveEventSite(context(), {
        ...SAVE,
        sections: [
          { body: 'a', topicKey: 'food' },
          { body: 'b', topicKey: 'food' },
        ],
      }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('nettoie la présentation et les liens ; un champ vidé retire le lien', async () => {
    await saveEventSite(context(), {
      ...SAVE,
      content: {
        presentation: '  Une course de village.  ',
        venue: '',
        figures: [{ value: ' 300 ', label: 'coureurs' }],
        links,
      },
    });

    expect(world.saved[0]?.content).toMatchObject({
      presentation: 'Une course de village.',
      venue: null,
      figures: [{ value: '300', label: 'coureurs' }],
      links: { results: 'https://chrono.example/2026', live: null },
    });
  });

  it('refuse un lien qui n’est pas https et un cinquième chiffre', async () => {
    const base = { presentation: '', venue: '', figures: [], links };

    await expect(
      saveEventSite(context(), {
        ...SAVE,
        content: { ...base, links: { ...links, facebook: 'http://facebook.example/x' } },
      }),
    ).rejects.toMatchObject({ code: 'validation' });
    await expect(
      saveEventSite(context(), {
        ...SAVE,
        content: {
          ...base,
          figures: Array.from({ length: 5 }, () => ({ value: '1', label: 'x' })),
        },
      }),
    ).rejects.toMatchObject({ code: 'validation' });
  });
});

describe('la galerie', () => {
  const PHOTO_INPUT = {
    organizationId: ORG,
    eventId: EVENT,
    alt: ' Le départ ',
    contentType: 'image/png',
    bytes: new Uint8Array([137, 80, 78, 71]),
  };

  it('éditeur : dépose la photo réencodée sous le dossier de l’événement', async () => {
    await addEventSiteGalleryPhoto(context(), PHOTO_INPUT);

    expect(world.processed).toBe(1);
    expect(world.gallery).toEqual([
      {
        id: PHOTO,
        path: expect.stringMatching(new RegExp(`^${EVENT}/gallery-`)),
        alt: 'Le départ',
      },
    ]);
  });

  it('viewer : refusé avant tout traitement', async () => {
    world.role = 'viewer';

    await expect(addEventSiteGalleryPhoto(context(), PHOTO_INPUT)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(world.processed).toBe(0);
  });

  it('refuse une treizième photo, avant tout traitement', async () => {
    world.gallery = Array.from({ length: 12 }, (_, index) => ({
      id: `aaaaaaaa-0000-4000-8000-0000000001${String(index).padStart(2, '0')}`,
      path: `${EVENT}/gallery-${String(index)}.webp`,
      alt: null,
    }));

    await expect(addEventSiteGalleryPhoto(context(), PHOTO_INPUT)).rejects.toMatchObject({
      code: 'validation',
    });
    expect(world.processed).toBe(0);
  });

  it('retire la photo et son fichier ; une photo inconnue n’existe pas', async () => {
    world.gallery = [{ id: PHOTO, path: `${EVENT}/gallery-1.webp`, alt: null }];

    await expect(
      removeEventSiteGalleryPhoto(context(), {
        organizationId: ORG,
        eventId: EVENT,
        photoId: FOREIGN_DOCUMENT,
      }),
    ).rejects.toMatchObject({ code: 'not_found' });

    await removeEventSiteGalleryPhoto(context(), {
      organizationId: ORG,
      eventId: EVENT,
      photoId: PHOTO,
    });

    expect(world.gallery).toEqual([]);
    expect(world.removed).toEqual([`${EVENT}/gallery-1.webp`]);
  });
});

describe('la vidéo', () => {
  const base = {
    presentation: '',
    venue: '',
    figures: [],
    links: {
      results: '',
      live: '',
      volunteers: '',
      newsletter: '',
      facebook: '',
      instagram: '',
      strava: '',
    },
  };

  it('garde un fournisseur et un identifiant', async () => {
    await saveEventSite(context(), {
      ...SAVE,
      content: { ...base, video: 'https://youtu.be/dQw4w9WgXcQ?si=abc' },
    });

    expect(world.saved[0]?.content?.video).toEqual({ provider: 'youtube', id: 'dQw4w9WgXcQ' });
  });

  it('un champ vide retire la vidéo ; une autre adresse est refusée', async () => {
    await saveEventSite(context(), { ...SAVE, content: { ...base, video: ' ' } });
    expect(world.saved[0]?.content?.video).toBeNull();

    await expect(
      saveEventSite(context(), {
        ...SAVE,
        content: { ...base, video: 'https://evil.example/watch?v=dQw4w9WgXcQ' },
      }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'youtube', 'dQw4w9WgXcQ'],
    ['https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=10', 'youtube', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/shorts/dQw4w9WgXcQ', 'youtube', 'dQw4w9WgXcQ'],
    ['https://www.youtube.com/embed/dQw4w9WgXcQ', 'youtube', 'dQw4w9WgXcQ'],
    ['https://vimeo.com/76979871', 'vimeo', '76979871'],
    ['https://player.vimeo.com/video/76979871', 'vimeo', '76979871'],
  ])('reconnaît %s', (url, provider, id) => {
    expect(parseSiteVideoUrl(url)).toEqual({ provider, id });
  });

  it.each([
    ['http://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    ['https://www.youtube.com/watch'],
    ['https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ'],
    ['https://vimeo.com/channels/staffpicks'],
    ['pas une adresse'],
  ])('refuse %s', (url) => {
    expect(parseSiteVideoUrl(url)).toBeNull();
  });

  it('construit le lecteur sans cookie de suivi', () => {
    expect(siteVideoPlayerUrl({ provider: 'youtube', id: 'dQw4w9WgXcQ' })).toContain(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    );
    expect(siteVideoPlayerUrl({ provider: 'vimeo', id: '76979871' })).toContain('dnt=1');
  });
});

describe('le périmètre de Ma course', () => {
  it('prend l’édition courante, et dit les droits du rôle', async () => {
    world.role = 'viewer';
    const course = await getOrganizerCourse(context(), {
      organizationId: ORG,
      today: '2026-06-01',
    });

    expect(course.edition?.id).toBe(EDITION);
    expect(course.races.map((candidate) => candidate.id)).toEqual([RACE]);
    expect(course.permissions.canEdit).toBe(false);
  });

  it('dit si le site PLUKA répond au public', async () => {
    const online = () =>
      getOrganizerCourse(context(), { organizationId: ORG, today: '2026-06-01' });

    expect((await online()).siteOnline).toBe(false);

    world.site = { status: 'draft' } as EventSiteRecord;
    expect((await online()).siteOnline).toBe(false);

    world.site = { status: 'published' } as EventSiteRecord;
    expect((await online()).siteOnline).toBe(true);
  });

  it('retombe sur l’édition courante pour une année inconnue', async () => {
    const course = await getOrganizerCourse(context(), {
      organizationId: ORG,
      today: '2026-06-01',
      year: 1999,
    });

    expect(course.edition?.id).toBe(EDITION);
  });

  it('ne confirme pas l’organisation à un non-membre', async () => {
    world.role = null;

    await expect(
      getOrganizerCourse(context(), { organizationId: ORG, today: '2026-06-01' }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('préparer l’édition suivante', () => {
  const NEXT = {
    organizationId: ORG,
    eventId: EVENT,
    sourceEditionId: EDITION,
    year: '2027',
    startDate: '2027-06-19',
    endDate: '',
  };

  it('éditeur : part de l’édition choisie, avec ses nouvelles dates', async () => {
    await duplicateEdition(context(), NEXT);

    expect(world.duplicates).toEqual([
      { sourceEditionId: EDITION, year: 2027, startDate: '2027-06-19', endDate: null },
    ]);
  });

  it('viewer : refusé', async () => {
    world.role = 'viewer';

    await expect(duplicateEdition(context(), NEXT)).rejects.toMatchObject({ code: 'forbidden' });
    expect(world.duplicates).toEqual([]);
  });

  it('refuse une date hors de l’année, une fin avant le début, une année prise', async () => {
    await expect(
      duplicateEdition(context(), { ...NEXT, startDate: '2028-06-19' }),
    ).rejects.toMatchObject({ code: 'validation' });
    await expect(
      duplicateEdition(context(), { ...NEXT, endDate: '2027-06-18' }),
    ).rejects.toMatchObject({ code: 'validation' });

    world.duplicateTaken = true;
    await expect(duplicateEdition(context(), NEXT)).rejects.toMatchObject({
      code: 'validation',
      details: { year: 'L’édition 2027 existe déjà.' },
    });
  });

  it('ne part pas d’une édition d’un autre événement', async () => {
    await expect(
      duplicateEdition(context(), { ...NEXT, sourceEditionId: FOREIGN_RACE }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('un jour et une heure redits en instant', () => {
  it('suit l’heure d’été et l’heure d’hiver', () => {
    expect(civilToInstant('2026-06-20', '06:00', 'Europe/Paris')).toBe('2026-06-20T04:00:00.000Z');
    expect(civilToInstant('2026-12-20', '06:00', 'Europe/Paris')).toBe('2026-12-20T05:00:00.000Z');
  });

  it('reste juste juste après le changement d’heure', () => {
    expect(civilToInstant('2026-03-29', '03:30', 'Europe/Paris')).toBe('2026-03-29T01:30:00.000Z');
  });

  it('traverse minuit sans changer de jour', () => {
    expect(civilToInstant('2026-06-20', '00:30', 'Europe/Paris')).toBe('2026-06-19T22:30:00.000Z');
  });
});

describe('le programme', () => {
  const line = { day: '2026-06-19', time: '18:30', title: ' Briefing ', location: '' };

  it('nettoie les lignes', async () => {
    await saveEventSite(context(), { ...SAVE, program: [line] });

    expect(world.saved[0]?.program).toEqual([
      { day: '2026-06-19', time: '18:30', title: 'Briefing', location: null },
    ]);
  });

  it('redit chaque ligne en jour et heure civils, même passé minuit', async () => {
    const editor = await getEventSiteEditor(context(), {
      organizationId: ORG,
      today: '2026-06-01',
    });

    expect(editor.program).toEqual([
      { day: '2026-06-20', time: '00:30', title: 'Briefing', location: null },
    ]);
  });

  it('exige une heure, un intitulé et un jour qui existe', async () => {
    await expect(
      saveEventSite(context(), { ...SAVE, program: [{ ...line, time: '' }] }),
    ).rejects.toMatchObject({ code: 'validation', details: { 'program.0.time': 'heure requise' } });
    await expect(
      saveEventSite(context(), { ...SAVE, program: [{ ...line, title: ' ' }] }),
    ).rejects.toMatchObject({ code: 'validation' });
    await expect(
      saveEventSite(context(), { ...SAVE, program: [{ ...line, day: '2026-02-31' }] }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('refuse une 41e ligne, et un programme sans édition', async () => {
    await expect(
      saveEventSite(context(), { ...SAVE, program: Array.from({ length: 41 }, () => line) }),
    ).rejects.toMatchObject({ code: 'validation' });
    await expect(
      saveEventSite(context(), { ...SAVE, registration: null, program: [line] }),
    ).rejects.toMatchObject({ code: 'validation' });
  });
});

describe('enregistrer', () => {
  it('éditeur : enregistre l’identité, les blocs et l’inscription, nettoyés', async () => {
    await saveEventSite(context(), SAVE);

    expect(world.saved).toEqual([
      {
        eventId: EVENT,
        accentColor: '#b8322a',
        headingFont: 'oswald',
        contactEmail: 'courses@trail.test',
        sections: [
          { title: 'Hébergement', body: 'Gîte du col.', moment: 'before', topicKey: null },
        ],
        content: null,
        program: null,
        registration: {
          editionId: EDITION,
          editionUrl: 'https://inscriptions.example/2026',
          // Un champ vidé retire le lien propre de l'épreuve.
          races: [{ raceId: RACE, url: null, bibCount: null, priceLabel: null }],
          calendar: {
            registrationOpensAt: null,
            registrationClosesAt: null,
            bibPickupStartsAt: null,
          },
        },
      },
    ]);
  });

  it('lecteur : refusé, rien n’est écrit', async () => {
    world.role = 'viewer';
    await expect(saveEventSite(context(), SAVE)).rejects.toMatchObject({ code: 'forbidden' });
    expect(world.saved).toEqual([]);
  });

  it('autre organisation : l’événement n’existe pas pour elle', async () => {
    await expect(
      saveEventSite(context(), { ...SAVE, organizationId: OTHER_ORG }),
    ).rejects.toMatchObject({ code: 'not_found' });
  });

  it('refuse un accent qui ne se lit pas, en disant pourquoi', async () => {
    await expect(
      saveEventSite(context(), { ...SAVE, accentColor: '#f5e663' }),
    ).rejects.toMatchObject({
      code: 'validation',
      details: { accentColor: expect.stringContaining('ne se détache pas assez du fond') },
    });
  });

  it('refuse un lien d’inscription qui n’est pas https, et une épreuve d’ailleurs', async () => {
    await expect(
      saveEventSite(context(), {
        ...SAVE,
        registration: { ...SAVE.registration, editionUrl: 'http://inscriptions.example' },
      }),
    ).rejects.toMatchObject({ code: 'validation' });

    await expect(
      saveEventSite(context(), {
        ...SAVE,
        registration: { ...SAVE.registration, races: [{ raceId: FOREIGN_RACE, url: null }] },
      }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(world.saved).toEqual([]);
  });
});

describe('échéances, dossards, tarif et bénévoles', () => {
  const links = {
    results: '',
    live: '',
    volunteers: '',
    newsletter: '',
    facebook: '',
    instagram: '',
    strava: '',
  };

  it('lit les échéances à l’heure du lieu, et les garde en instants', async () => {
    await saveEventSite(context(), {
      ...SAVE,
      registration: {
        ...SAVE.registration,
        races: [{ raceId: RACE, url: '', bibCount: '600', priceLabel: ' 45 € ' }],
        // Europe/Paris : UTC+1 en hiver, UTC+2 en été.
        opensAt: '2026-01-10T09:00',
        closesAt: '2026-06-10T23:59',
        bibPickupAt: '',
      },
    });

    expect(world.saved[0]?.registration).toMatchObject({
      races: [{ raceId: RACE, url: null, bibCount: 600, priceLabel: '45 €' }],
      calendar: {
        registrationOpensAt: '2026-01-10T08:00:00.000Z',
        registrationClosesAt: '2026-06-10T21:59:00.000Z',
        bibPickupStartsAt: null,
      },
    });
  });

  it('refuse une clôture avant l’ouverture, et un nombre de dossards qui n’en est pas un', async () => {
    await expect(
      saveEventSite(context(), {
        ...SAVE,
        registration: {
          ...SAVE.registration,
          opensAt: '2026-06-10T09:00',
          closesAt: '2026-01-10T09:00',
        },
      }),
    ).rejects.toMatchObject({
      code: 'validation',
      details: { 'registration.closesAt': expect.any(String) },
    });
    await expect(
      saveEventSite(context(), {
        ...SAVE,
        registration: {
          ...SAVE.registration,
          races: [{ raceId: RACE, url: '', bibCount: '2,5' }],
        },
      }),
    ).rejects.toMatchObject({ code: 'validation' });
    expect(world.saved).toEqual([]);
  });

  it('un bloc bénévoles demande un texte ; ses coordonnées sont nettoyées', async () => {
    await expect(
      saveEventSite(context(), {
        ...SAVE,
        content: {
          presentation: '',
          venue: '',
          figures: [],
          links,
          volunteers: { text: '', email: 'b@trail.test' },
        },
      }),
    ).rejects.toMatchObject({
      code: 'validation',
      details: { 'content.volunteers.text': expect.any(String) },
    });

    await saveEventSite(context(), {
      ...SAVE,
      content: {
        presentation: '',
        venue: '',
        figures: [],
        links,
        volunteers: {
          text: ' Venez ! ',
          contactName: '',
          email: ' b@trail.test ',
          phone: '06 12 34 56 78',
        },
      },
    });
    expect(world.saved[0]?.content?.volunteers).toEqual({
      text: 'Venez !',
      contactName: null,
      email: 'b@trail.test',
      phone: '06 12 34 56 78',
    });
  });

  it('sans bloc transmis, aucun bénévole', async () => {
    await saveEventSite(context(), { ...SAVE, content: { presentation: '', venue: '', figures: [], links } });
    expect(world.saved[0]?.content?.volunteers).toEqual({
      text: null,
      contactName: null,
      email: null,
      phone: null,
    });
  });

  it('la photo des bénévoles se dépose comme une image du site', async () => {
    await uploadEventSiteImage(context(), { ...IMAGE, kind: 'volunteers' });
    expect(world.images).toEqual([
      { kind: 'volunteers', path: expect.stringMatching(new RegExp(`^${EVENT}/volunteers-`)) },
    ]);
  });
});

describe('mettre en ligne', () => {
  it('éditeur : refusé ; admin : met en ligne', async () => {
    world.site = site();
    await expect(
      setEventSiteStatus(context(), { organizationId: ORG, eventId: EVENT, status: 'published' }),
    ).rejects.toMatchObject({ code: 'forbidden' });

    world.role = 'admin';
    await setEventSiteStatus(context(), {
      organizationId: ORG,
      eventId: EVENT,
      status: 'published',
    });
    expect(world.statuses).toEqual(['published']);
  });

  it('demande un site enregistré, et ne lève pas une suspension', async () => {
    world.role = 'owner';
    await expect(
      setEventSiteStatus(context(), { organizationId: ORG, eventId: EVENT, status: 'published' }),
    ).rejects.toMatchObject({ code: 'invalid_state' });

    world.site = site({ status: 'suspended' });
    await expect(
      setEventSiteStatus(context(), { organizationId: ORG, eventId: EVENT, status: 'draft' }),
    ).rejects.toMatchObject({ code: 'invalid_state' });
  });

  it('refuse une adresse qui ne peut pas être un sous-domaine', async () => {
    world.role = 'owner';
    world.site = site();
    world.eventSlug = 'app';
    await expect(
      setEventSiteStatus(context(), { organizationId: ORG, eventId: EVENT, status: 'published' }),
    ).rejects.toMatchObject({ code: 'validation' });
  });
});

describe('les images', () => {
  it('lecteur : refusé avant tout traitement et tout dépôt', async () => {
    world.role = 'viewer';
    await expect(uploadEventSiteImage(context(), IMAGE)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(world.processed).toBe(0);
    expect(world.uploads).toEqual([]);
  });

  it('éditeur : réencodée, déposée sous le dossier de l’événement, l’ancienne retirée', async () => {
    world.site = site({ logoPath: `${EVENT}/logo-ancien.webp` });
    await uploadEventSiteImage(context(), IMAGE);

    expect(world.uploads).toHaveLength(1);
    expect(world.uploads[0]).toMatch(new RegExp(`^${EVENT}/logo-[0-9a-f-]+\\.webp$`, 'u'));
    expect(world.images).toEqual([{ kind: 'logo', path: world.uploads[0] }]);
    expect(world.removed).toEqual([`${EVENT}/logo-ancien.webp`]);
  });

  it('refusée par la base : le fichier déposé est retiré', async () => {
    world.failSetImage = true;
    await expect(uploadEventSiteImage(context(), IMAGE)).rejects.toMatchObject({
      code: 'forbidden',
    });
    expect(world.removed).toEqual(world.uploads);
  });

  it('un fichier qui n’est pas une image : refusé, rien n’est déposé', async () => {
    world.rejectImage = true;
    await expect(uploadEventSiteImage(context(), IMAGE)).rejects.toMatchObject({
      code: 'validation',
    });
    expect(world.uploads).toEqual([]);

    await expect(
      uploadEventSiteImage(context(), { ...IMAGE, contentType: 'image/svg+xml' }),
    ).rejects.toMatchObject({ code: 'validation' });
  });

  it('retirer : l’image disparaît du site, puis du stockage', async () => {
    world.site = site({ coverPath: `${EVENT}/cover-1.webp` });
    await removeEventSiteImage(context(), { organizationId: ORG, eventId: EVENT, kind: 'cover' });

    expect(world.images).toEqual([{ kind: 'cover', path: null }]);
    expect(world.removed).toEqual([`${EVENT}/cover-1.webp`]);
  });
});

describe('l’édition du site', () => {
  const at = (
    id: string,
    startDate: string,
    status: EventSiteEditionRecord['status'] = 'published',
  ) => ({
    ...edition,
    id,
    startDate,
    status,
  });

  it('prend la prochaine à venir, sinon la dernière ; jamais une annulée', () => {
    expect(
      currentSiteEdition([at('a', '2025-06-20'), at('b', '2026-06-20')], '2026-10-16')?.id,
    ).toBe('b');
    expect(
      currentSiteEdition([at('b', '2026-06-20'), at('c', '2027-06-19', 'draft')], '2026-10-16')?.id,
    ).toBe('c');
    expect(
      currentSiteEdition([at('b', '2026-06-20'), at('c', '2027-06-19', 'cancelled')], '2026-10-16')
        ?.id,
    ).toBe('b');
    expect(currentSiteEdition([], '2026-10-16')).toBeNull();
  });
});

describe('diffuser un document', () => {
  const TOGGLE = { organizationId: ORG, eventId: EVENT, sourceId: DOCUMENT, public: true };

  it('éditeur : refusé ; admin : diffuse', async () => {
    await expect(setEventSiteDocumentPublic(context(), TOGGLE)).rejects.toMatchObject({
      code: 'forbidden',
    });

    world.role = 'admin';
    await setEventSiteDocumentPublic(context(), TOGGLE);
    expect(world.documentToggles).toEqual([{ sourceId: DOCUMENT, isPublic: true }]);
  });

  it('un document d’un autre événement n’existe pas ici', async () => {
    world.role = 'owner';
    await expect(
      setEventSiteDocumentPublic(context(), { ...TOGGLE, sourceId: FOREIGN_DOCUMENT }),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect(world.documentToggles).toEqual([]);
  });

  it('l’éditeur liste les documents de l’édition', async () => {
    const editor = await getEventSiteEditor(context(), {
      organizationId: ORG,
      today: '2026-10-16',
    });
    expect(editor.documents.map((document) => document.title)).toEqual(['Règlement 2026']);
  });
});
