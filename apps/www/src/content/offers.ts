/**
 * Les offres coureur et organisateur — grille commerciale du 2026-12-16,
 * officialisée le 2026-12-22 (docs/GRILLE_COMMERCIALE_2026-12-16.md, 00 §6).
 *
 * Une seule source pour la homepage, les CGV et la future page `/tarifs`.
 * `apps/www` ne lit pas la base (01_ARCHITECTURE §4.1) : ces montants
 * recopient le catalogue (`race_pass`, `plus_annual`, `plus_monthly`). Ils
 * doivent changer avec lui, et seront lus depuis lui quand le site aura son
 * pont vers les données publiées. Aucune autre page n'écrit un prix.
 */

export const OFFERS = {
  free: { name: 'Gratuit', price: '0 €' },
  racePass: { name: 'Race Pass', price: '9,90 €', unit: 'par course' },
  season: {
    name: 'Pass Saison',
    annual: { price: '34,90 €', unit: 'par an' },
    monthly: { price: '6,90 €', unit: 'par mois, sans engagement' },
  },
  /** Grille non publique (grille §1) : seul le prix d'appel s'affiche. */
  edition: {
    name: 'Pass Édition',
    from: 'À partir de 290 € HT par édition, selon le nombre d’inscrits',
  },
} as const;
