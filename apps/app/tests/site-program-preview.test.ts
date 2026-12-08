import { describe, expect, it } from 'vitest';

import { programDayLabel, programPreview } from '@/lib/site-program-preview';

/** Programme du site, aperçu de l'éditeur — EVENT_SITE §3.9 ; décision du 2026-12-08. */

const STARTS = [
  { key: 'r9', name: 'Les 9 clochers', day: '2027-10-10', time: '07:00', location: 'Place' },
  { key: 'r5', name: 'Les 5 clochers', day: '2027-10-10', time: '08:30', location: null },
];

describe('programPreview', () => {
  it('sans ligne écrite, il n’y a pas de programme, même avec des départs', () => {
    expect(programPreview([], STARTS)).toEqual([]);
  });

  it('mêle lignes et départs, jour par jour, à l’heure', () => {
    const days = programPreview(
      [
        { key: 1, day: '2027-10-10', time: '15:00', title: 'Remise des prix', location: '' },
        { key: 2, day: '2027-10-09', time: '18:30', title: 'Briefing', location: '' },
        {
          key: 3,
          day: '2027-10-09',
          time: '14:00',
          title: 'Retrait des dossards',
          location: 'Salle',
        },
      ],
      STARTS,
    );

    expect(days.map((day) => day.day)).toEqual(['2027-10-09', '2027-10-10']);
    expect(
      days.map((day) =>
        day.entries.map((entry) => (entry.kind === 'line' ? entry.line.title : entry.start.name)),
      ),
    ).toEqual([
      ['Retrait des dossards', 'Briefing'],
      ['Les 9 clochers', 'Les 5 clochers', 'Remise des prix'],
    ]);
  });

  it('range en fin de journée une ligne encore sans heure', () => {
    const [day] = programPreview(
      [{ key: 1, day: '2027-10-10', time: '', title: 'Pasta party', location: '' }],
      STARTS,
    );

    expect(day?.entries.at(-1)).toMatchObject({ kind: 'line', line: { title: 'Pasta party' } });
  });
});

describe('programDayLabel', () => {
  it('nomme le jour civil, sans décalage de fuseau', () => {
    expect(programDayLabel('2027-10-09')).toBe('samedi 9 octobre');
  });
});
