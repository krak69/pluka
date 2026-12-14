import type { ParticipantExportRow, ParticipantExportStatus } from '@pluka/db';

/**
 * L'export CSV des participants d'une édition (0157) : ce que l'organisation a
 * transmis, et où en est chaque participant avec PLUKA. Rien de la préparation.
 *
 * Écrit pour un tableur français : point-virgule, BOM UTF-8 pour les accents,
 * fins de ligne CRLF. Une cellule qui commence par = + - @ est neutralisée :
 * un nom piégé ne devient jamais une formule à l'ouverture du fichier.
 */

export const PARTICIPANT_EXPORT_STATUS_LABELS: Readonly<Record<ParticipantExportStatus, string>> = {
  sur_pluka: 'Sur PLUKA',
  invite: 'Invité',
  envoi_en_echec: 'Envoi en échec',
  invitation_expiree: 'Invitation expirée',
  a_inviter: 'À inviter',
  refus_contact: 'A refusé d’être contacté',
  sans_adresse: 'Sans adresse e-mail',
};

const HEADER = [
  'Nom',
  'Prénom',
  'E-mail',
  'Épreuve',
  'Dossard',
  'Vague',
  'Inscrit le',
  'Date d’inscription',
  'Statut PLUKA',
];

const FORMULA_START = /^[=+\-@\t\r]/u;

export function csvCell(value: string | null): string {
  if (value === null || value === '') return '';
  const safe = FORMULA_START.test(value) ? `'${value}` : value;
  return /[";\r\n]/u.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

/** « 2026-11-09 » → « 09/11/2026 ». */
function civilDay(day: string | null): string | null {
  if (day === null) return null;
  const [year, month, date] = day.split('-');
  return year === undefined || month === undefined || date === undefined
    ? day
    : `${date}/${month}/${year}`;
}

export function participantsCsv(rows: readonly ParticipantExportRow[]): string {
  const lines = [
    HEADER.map(csvCell).join(';'),
    ...rows.map((row) =>
      [
        row.lastName,
        row.firstName,
        row.email,
        row.raceName,
        row.bib,
        row.wave,
        civilDay(row.registeredOn),
        row.registrationOrigin === 'verified'
          ? 'Transmise'
          : row.registrationOrigin === 'declared'
            ? 'Arrivée PLUKA'
            : null,
        PARTICIPANT_EXPORT_STATUS_LABELS[row.status],
      ]
        .map(csvCell)
        .join(';'),
    ),
  ];
  return `﻿${lines.join('\r\n')}\r\n`;
}

/** « participants-les-9-clochers-2027.csv » : sans accent ni espace. */
export function participantsCsvFileName(eventSlug: string, year: number): string {
  const slug = eventSlug.replace(/[^a-z0-9-]/giu, '-').toLowerCase();
  return `participants-${slug}-${String(year)}.csv`;
}
