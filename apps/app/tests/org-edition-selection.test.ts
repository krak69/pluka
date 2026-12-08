import { describe, expect, it } from 'vitest';

import { withSelection } from '@/components/org-side-nav';
import { briefPath } from '@/lib/organizer-brief';

/** Le choix de l'édition suit l'organisateur d'un écran à l'autre — 05_ROUTES_FLOWS §12.1. */

const ORG = '/org/aaaaaaaa-0000-4000-8000-000000000001';

describe('withSelection', () => {
  it('garde l’événement et l’édition vers un écran d’édition', () => {
    expect(
      withSelection(
        {
          href: `${ORG}/participants`,
          label: 'Participants',
          icon: 'UsersThree',
          carry: 'edition',
        },
        'les-9-clochers',
        '2026',
      ),
    ).toBe(`${ORG}/participants?evenement=les-9-clochers&edition=2026`);
  });

  it('ne garde que l’événement vers l’Accueil et le Site, toujours sur l’édition courante', () => {
    expect(
      withSelection(
        { href: ORG, label: 'Accueil', icon: 'House', carry: 'event' },
        'les-9-clochers',
        '2026',
      ),
    ).toBe(`${ORG}?evenement=les-9-clochers`);
  });

  it('ne touche ni à l’Équipe, ni à une adresse sans choix', () => {
    expect(
      withSelection(
        { href: `${ORG}/parametres/equipe`, label: 'Équipe', icon: 'UserList' },
        'les-9-clochers',
        '2026',
      ),
    ).toBe(`${ORG}/parametres/equipe`);
    expect(
      withSelection(
        { href: `${ORG}/analyse`, label: 'Analyse', icon: 'ChartLineUp', carry: 'edition' },
        null,
        null,
      ),
    ).toBe(`${ORG}/analyse`);
  });
});

describe('briefPath', () => {
  it('porte l’année choisie', () => {
    expect(briefPath('o1', 'les-9-clochers', 2026)).toBe(
      '/org/o1/brief?evenement=les-9-clochers&edition=2026',
    );
    expect(briefPath('o1')).toBe('/org/o1/brief');
  });
});
