/**
 * La fiche d'une course demandée est publiée — migration 0167,
 * 00_PRODUCT_SPEC §4.2.
 *
 * Le coureur avait demandé une course que PLUKA n'avait pas encore préparée.
 * L'avis dit seulement que la fiche est là et où la trouver : rien sur la
 * course elle-même, qui se lit dans l'application, rien qui ressemble à une
 * promesse de date ou de Plan déjà prêt.
 */

export interface RaceRequestReadyNotice {
  readonly recipientEmail: string;
  readonly recipientFirstName: string | null;
  /** Le nom sous lequel le coureur a demandé la course. */
  readonly requestedName: string;
  /** Le nom de la fiche PLUKA, qui peut différer du nom demandé. */
  readonly eventName: string;
  /** La recherche de l'application, préremplie sur la fiche. */
  readonly searchUrl: string;
}

export interface RenderedRaceRequestReadyNotice {
  readonly subject: string;
  readonly textBody: string;
}

function sameName(a: string, b: string): boolean {
  const fold = (value: string) =>
    value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  return fold(a) === fold(b);
}

export function renderRaceRequestReadyNotice(
  notice: RaceRequestReadyNotice,
): RenderedRaceRequestReadyNotice {
  const greeting =
    notice.recipientFirstName === null ? 'Bonjour,' : `Bonjour ${notice.recipientFirstName},`;
  const course = sameName(notice.requestedName, notice.eventName)
    ? notice.eventName
    : `${notice.requestedName} (sur PLUKA : ${notice.eventName})`;

  return {
    subject: `Ta course est sur PLUKA — ${notice.eventName}`,
    textBody: [
      greeting,
      '',
      `Tu avais demandé ${course}. Sa fiche est publiée : les informations officielles ont été rassemblées puis vérifiées par l'équipe PLUKA.`,
      '',
      'Choisis ton épreuve et ajoute-la à ta saison pour démarrer ton Plan :',
      notice.searchUrl,
      '',
      '— PLUKA',
    ].join('\n'),
  };
}
