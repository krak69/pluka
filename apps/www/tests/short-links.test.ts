import { describe, expect, it } from 'vitest';

import { SHORT_LINKS } from '@/lib/short-links';
import { umamiEvent } from '@/lib/umami';

/**
 * Lot 1 bis du brief SEO du 2026-12-22 : les liens courts de la page
 * d'attente mènent au même endroit avec les mêmes UTM, et les événements
 * Umami ne portent que la position et la course.
 */

function utm(destination: string): Record<string, string> {
  return Object.fromEntries(new URL(destination, 'https://pluka.run').searchParams);
}

describe('liens courts de la page d’attente', () => {
  it('reprend les cinq liens, tous temporaires, vers la page coureur', () => {
    expect(SHORT_LINKS.map((link) => link.source)).toEqual([
      '/ig',
      '/strava',
      '/in',
      '/news',
      '/o/:code([a-z0-9-]{2,40})',
    ]);
    for (const link of SHORT_LINKS) {
      expect(link.permanent).toBe(false);
      expect(new URL(link.destination, 'https://pluka.run').pathname).toBe('/');
    }
  });

  it('garde les UTM de la page d’attente', () => {
    const bySource = Object.fromEntries(
      SHORT_LINKS.map((link) => [link.source, utm(link.destination)]),
    );
    expect(bySource['/ig']).toEqual({
      utm_source: 'instagram',
      utm_medium: 'social',
      utm_campaign: 'prelancement',
      utm_content: 'bio',
    });
    expect(bySource['/strava']).toMatchObject({ utm_source: 'strava', utm_content: 'club' });
    expect(bySource['/in']).toMatchObject({ utm_source: 'linkedin', utm_content: 'profil' });
    expect(bySource['/news']).toEqual({
      utm_source: 'newsletter',
      utm_medium: 'email',
      utm_campaign: 'prelancement',
    });
    expect(bySource['/o/:code([a-z0-9-]{2,40})']).toEqual({
      utm_source: 'orga-:code',
      utm_medium: 'partenaire',
      utm_campaign: 'organisateurs',
    });
  });
});

describe('événements Umami', () => {
  it('ne portent que l’événement, la position et, si elle est connue, la course', () => {
    expect(umamiEvent('contact-organisateur', { position: 'hero' })).toEqual({
      'data-umami-event': 'contact-organisateur',
      'data-umami-event-position': 'hero',
    });
    expect(
      umamiEvent('cta-course', { position: 'bande', course: 'cimes-fictives/grand-tour-46k' }),
    ).toEqual({
      'data-umami-event': 'cta-course',
      'data-umami-event-position': 'bande',
      'data-umami-event-course': 'cimes-fictives/grand-tour-46k',
    });
  });
});
