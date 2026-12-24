/**
 * Informations légales de PLUKA — une seule source pour les pages légales.
 *
 * Décisions du 2026-11-09 : pendant la bêta, PLUKA est édité par une personne
 * physique, sans société ; une adresse dédiée reçoit les demandes sur les
 * données ; durées de conservation selon les usages de la CNIL ; service
 * réservé aux 15 ans et plus. Ces choix restent à faire valider
 * (docs/legal/RGPD_AUTO_EVALUATION.md).
 *
 * Tant qu'une valeur est nulle, la page affiche « à compléter » et n'est pas
 * indexée : une politique de confidentialité sans responsable identifiable ne
 * doit pas être présentée comme définitive.
 */
export const LEGAL = {
  /** Nom de l'éditeur, personne physique tant qu'aucune société n'existe. */
  editorName: 'Clément Lacour' as string | null,
  /** Adresse dédiée aux demandes sur les données personnelles. */
  privacyEmail: 'hello@pluka.run' as string | null,
  /** Date de la dernière mise à jour, affichée en tête de page. */
  updatedOn: '2026-12-22',
} as const;

/**
 * Le vendeur, pour les CGV (2026-12-22). Vendre à des particuliers demande un
 * vendeur identifié : statut et numéro d'immatriculation, adresse, régime de
 * TVA et médiateur de la consommation. Rien de cela n'existe encore pendant la
 * bêta, où aucune vente n'est ouverte : chaque valeur reste nulle, s'affiche
 * « à compléter », et les CGV ne sont pas indexées tant qu'il en manque une.
 */
export const SELLER = {
  /** Statut et immatriculation, par exemple « entrepreneur individuel, SIRET … ». */
  status: null as string | null,
  /** Adresse postale du vendeur. */
  address: null as string | null,
  /** Régime de TVA tel qu'il doit apparaître sur les prix. */
  vatNotice: null as string | null,
  /** Nom et site du médiateur de la consommation auquel PLUKA adhère. */
  mediator: null as string | null,
} as const;

export function legalComplete(): boolean {
  return LEGAL.editorName !== null && LEGAL.privacyEmail !== null;
}

export function sellerComplete(): boolean {
  return (
    legalComplete() &&
    SELLER.status !== null &&
    SELLER.address !== null &&
    SELLER.vatNotice !== null &&
    SELLER.mediator !== null
  );
}

/**
 * Les CGV sont masquées tant que le vendeur n'existe pas (décision du
 * 2026-12-24 : la société n'est pas encore créée). /cgv répond 404 et aucun
 * lien n'y mène ; elles réapparaissent dès que `SELLER` est complet.
 */
export const CGV_PUBLISHED = sellerComplete();

/** Le lien « CGV » des pieds de page, seulement quand elles sont publiées. */
export const CGV_FOOTER_LINKS: readonly { label: string; href: string }[] = CGV_PUBLISHED
  ? [{ label: 'CGV', href: '/cgv' }]
  : [];
