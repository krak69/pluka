import { describe, expect, it } from 'vitest';

import { csvCell, participantsCsv, participantsCsvFileName } from '@/lib/participant-export';

/** L'export CSV des participants (0157) : lisible par un tableur, jamais une formule. */

const ROW = {
  lastName: 'Renard',
  firstName: 'Loïc',
  email: 'loic@example.com',
  raceName: 'Les 2 clochers',
  bib: '1001',
  wave: 'Sas 1',
  registeredOn: '2026-11-09',
  registrationOrigin: 'verified' as const,
  status: 'invite' as const,
};

describe('csvCell', () => {
  it('neutralise une formule, et protège point-virgule, guillemet et retour à la ligne', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+33 6')).toBe("'+33 6");
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell('@cmd')).toBe("'@cmd");
    expect(csvCell('Dupont; Jean')).toBe('"Dupont; Jean"');
    expect(csvCell('a\nb')).toBe('"a\nb"');
    expect(csvCell(null)).toBe('');
    expect(csvCell('Loïc')).toBe('Loïc');
  });
});

describe('participantsCsv', () => {
  it('BOM, en-tête français, point-virgule, CRLF, date civile et statut lisible', () => {
    const csv = participantsCsv([
      ROW,
      { ...ROW, bib: null, wave: null, registrationOrigin: 'declared', status: 'sur_pluka' },
    ]);
    expect(csv.startsWith('\uFEFFNom;Prénom;E-mail;Épreuve;Dossard;Vague;Inscrit le;')).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[1]).toBe(
      'Renard;Loïc;loic@example.com;Les 2 clochers;1001;Sas 1;09/11/2026;Transmise;Invité',
    );
    expect(lines[2]).toBe(
      'Renard;Loïc;loic@example.com;Les 2 clochers;;;09/11/2026;Arrivée PLUKA;Sur PLUKA',
    );
    expect(lines[3]).toBe('');
  });

  it('une liste vide garde son en-tête', () => {
    expect(participantsCsv([]).slice(1).split('\r\n')).toHaveLength(2);
  });
});

describe('participantsCsvFileName', () => {
  it('sans espace ni caractère risqué', () => {
    expect(participantsCsvFileName('les-9-clochers', 2027)).toBe(
      'participants-les-9-clochers-2027.csv',
    );
    expect(participantsCsvFileName('a"b c', 2027)).toBe('participants-a-b-c-2027.csv');
  });
});
