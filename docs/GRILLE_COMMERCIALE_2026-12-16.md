# PLUKA — Grille commerciale complète

**Grille validée par Clément le :** 2026-12-16 — document rassemblé le 2026-12-22
**Statut :** officialisée le 2026-12-22. Elle remplace l'ancienne grille de `00_PRODUCT_SPEC.md` §6 et de `04_ENTITLEMENTS.md`.
**Ordre des travaux :** `BRIEF_CLAUDE_CODE_GRILLE_2026-12-16.md` (lots 0 à 10)

Ce document rassemble toute la grille à un seul endroit. Tant que `04_ENTITLEMENTS.md` et les autres documents n'ont pas été réécrits, **cette grille fait foi** partout où ils citent encore l'ancienne (PLUKA+, Organizer Included, 14,90 €, 44,90 €, early bird, commission, canal B, prix de cession).

---

## 1. Les offres et les prix

| Nom affiché | Prix | Payé par | S'applique à | Clé technique |
|---|---|---|---|---|
| **Gratuit** | 0 € | — | tous les coureurs | implicite (`FREE`) |
| **Race Pass** | 9,90 € TTC par course, prix unique | coureur | une seule participation | `race_pass` |
| **Pass Saison annuel** | 34,90 € TTC par an, payé en une fois | coureur | toutes ses courses et sorties | `plus` |
| **Pass Saison mensuel** | 6,90 € TTC par mois, sans engagement | coureur | toutes ses courses et sorties | `plus` |
| **Pass Édition** | forfait HT par édition, selon les inscrits | organisation | les formats couverts d'une édition | `organizer_included` |

L'annuel et le mensuel donnent **exactement les mêmes droits**. Seule la période de validité change.

### Pass Édition : paliers

| Inscrits sur les formats couverts | Prix HT par édition | Tarif pilote 2027 HT |
|---|---|---|
| Jusqu'à 500 | 290 € | 190 € |
| 501 à 1 500 | 490 € | 290 € |
| 1 501 à 4 000 | 890 € | 490 € |
| Plus de 4 000 | sur devis, à partir de 1 490 € | sur devis |

- Palier fixé à la signature, d'après les inscrits de l'édition précédente ou la jauge annoncée. Pas de régularisation après la course.
- Une seule facture par édition, sur devis. Pas de paiement en ligne.
- Tarif pilote limité à six courses.
- Prix à tester, à confirmer après les premiers devis signés. Ils doivent donc rester modifiables sans toucher au code.
- **Cette grille n'est pas publique.** Le site affiche seulement : « À partir de 290 € HT par édition, selon le nombre d'inscrits ».

### Catalogue

| `product_key` | Montant | Devise, taxe | Droit créé | Source du droit |
|---|---|---|---|---|
| `race_pass` | 990 centimes | EUR, TTC | `race_pass` sur une participation | `purchase` |
| `plus_annual` | 3490 centimes | EUR, TTC | `plus` global, 12 mois | `subscription` |
| `plus_monthly` | 690 centimes | EUR, TTC | `plus` global, 1 mois | `subscription` |

Le Pass Édition n'est pas un produit du checkout : c'est une couverture activée dans `apps/admin`, source `organization`.

Aucun prix, crédit ou palier n'est codé en dur dans le domaine ou dans une page. Le client n'envoie jamais un prix, un crédit ou une éligibilité.

### Ce qui remplace quoi

| Ancien | Nouveau |
|---|---|
| PLUKA Free | Gratuit |
| Race Pass à 14,90 € | Race Pass à 9,90 € |
| PLUKA+ à 44,90 € par an | Pass Saison à 34,90 € par an ou 6,90 € par mois |
| Organizer Included | Pass Édition |
| Early bird, commission de 20 %, option dans le formulaire d'inscription, prix de cession | **supprimés** |

Les noms changent **uniquement à l'affichage**. Aucune clé, table, colonne ou enum n'est renommée. Aucune migration destructive.

---

## 2. Qui a droit à quoi

| Fonction | Gratuit | Race Pass | Pass Saison | Pass Édition |
|---|:---:|:---:|:---:|:---:|
| Informations de course | ✓ | ✓ | ✓ | ✓ |
| Sources et provenance | ✓ | ✓ | ✓ | ✓ |
| Alertes officielles | ✓ | ✓ | ✓ | ✓ |
| Matériel obligatoire (lecture) | ✓ | ✓ | ✓ | ✓ |
| Plan, temps de passage, barrières et marges | ✓ | ✓ | ✓ | ✓ |
| Modifier l'objectif | ✓ | ✓ | ✓ | ✓ |
| Modifier la durée des arrêts | ✓ | ✓ | ✓ | ✓ |
| Partage simple des temps de passage | ✓ | ✓ | ✓ | ✓ |
| Modifier une section | — | ✓ | ✓ | ✓ |
| Verrouiller une heure de passage | — | ✓ | ✓ | ✓ |
| Choisir : rééquilibrer ou conserver | — | ✓ | ✓ | ✓ |
| Nutrition complète | — | ✓ | ✓ | ✓ |
| Préparation : matériel personnel, sacs, tâches | — | ✓ | ✓ | ✓ |
| Assistance et lien accompagnant | — | ✓ | ✓ | ✓ |
| Conditions personnalisées, dès J-14 | — | ✓ | ✓ | ✓ |
| Exports et Race Pack | — | ✓ | ✓ | ✓ |
| Après-course complet | — | ✓ | ✓ | ✓ |
| Sorties liées à la course | — | 2 max | illimitées | 2 max |
| Conditions sur les sorties liées | — | ✓ | ✓ | ✓ |
| Sorties personnelles libres | — | — | ✓ | — |
| Conditions sur les sorties personnelles | — | — | ✓ | — |
| Stratégies réutilisables | — | — | ✓ | — |
| Bibliothèque personnelle complète | — | — | ✓ | — |
| Mémoire de saison et historique | limité | limité | ✓ | limité |
| Ma saison, plusieurs courses | consultation de base | consultation | ✓ | consultation |
| Demander à PLUKA : infos de course | ✓ selon contenu autorisé | ✓ | ✓ | ✓ |
| Demander à PLUKA : contexte personnel premium | limité | ✓ | ✓ | ✓ |

Race Pass et Pass Édition ne valent que pour la course concernée.

### Capabilities

| Capability | Gratuit | Race Pass | Pass Saison | Pass Édition |
|---|:---:|:---:|:---:|:---:|
| `course.read`, `course.sources.read`, `course.official_notices.read`, `course.mandatory_equipment.read` | ✓ | ✓ | ✓ | ✓ |
| `plan.read`, `plan.generate_initial`, `plan.edit_basic`, `plan.share_basic` | ✓ | ✓ | ✓ | ✓ |
| `plan.edit_advanced` | — | ✓ | ✓ | ✓ |
| `nutrition.edit` | — | ✓ | ✓ | ✓ |
| `preparation.edit_advanced` | — | ✓ | ✓ | ✓ |
| `assistance.edit`, `assistance.share` | — | ✓ | ✓ | ✓ |
| `conditions.race.read` | — | ✓ | ✓ | ✓ |
| `conditions.outing.read` | — | sorties liées | ✓ | sorties liées |
| `racepack.export` | — | ✓ | ✓ | ✓ |
| `postrace.edit_advanced` | — | ✓ | ✓ | ✓ |
| `outing.create_linked` | — | 2 max | ✓ | 2 max |
| `outing.create_personal` | — | — | ✓ | — |
| `library.edit`, `strategy.reuse`, `season.memory` | — | — | ✓ | — |

Les capabilities de lecture (`nutrition.read`, `preparation.read`, `assistance.read`, `outing.read`, `postrace.read`) restent ouvertes sur les données déjà créées après la fin d'un Pass Saison (§5).

### Commandes du Plan

| Commande | Capability |
|---|---|
| `generateRacePlan` | `plan.generate_initial` |
| `changePlanTarget`, `updatePlanStop` | `plan.edit_basic` |
| `updatePlanSegmentDuration`, `removePlanSegmentOverride`, `lockPlanWaypoint`, `unlockPlanWaypoint`, `rebalancePlanToTarget`, `preserveCurrentPlan`, `resetPlanScope` | `plan.edit_advanced` |

`plan.edit` et `plan.recalculate` sont remplacées. L'édition de base recalcule toujours en `rebalance_to_target`. Le Plan Engine ne connaît aucune offre.

---

## 3. Règles d'achat

**Cumul.** Le coureur reçoit l'union de ses droits. Ordre de priorité : bêta, Pass Saison, Pass Édition, Race Pass, Gratuit. Aucun droit n'en efface un autre en base.

**Achats refusés** avec `DUPLICATE_PURCHASE` :

- un Race Pass sur une course couverte par un Pass Édition ;
- un Race Pass quand un Pass Saison est actif ;
- un second Race Pass sur la même participation ;
- un second Pass Saison quand un Pass Saison est actif, quel que soit le rythme.

**Race Pass déduit du Pass Saison annuel :**

- prix payé = prix catalogue de l'annuel − prix catalogue du Race Pass, soit 25,00 € aux prix actuels ;
- un seul Race Pass déduit par achat, et un même Race Pass une seule fois ;
- jamais sur le mensuel, jamais sur un renouvellement ;
- un Race Pass remboursé ou révoqué n'est pas éligible ;
- calcul côté serveur ; le Race Pass reste dans l'historique.

**Sorties liées.** Le quota de 2 compte les créations confirmées. Supprimer une sortie ne le rend pas. Il s'appuie sur `entitlement_usage`, pas sur un compteur.

**Lien organisateur.** Il ouvre la bonne course et mesure le canal. Aucun effet sur le prix ou les droits, aucune commission, aucun reversement. Il fonctionne avec ou sans Pass Édition.

---

## 4. Pass Édition : attribution du droit

- L'organisation choisit les formats couverts d'une édition.
- **Toute** participation créée sur un format couvert reçoit le droit : invitation, lien organisateur ou recherche. PLUKA ne vérifie pas l'inscription.
- Un format non couvert de la même édition ne donne aucun droit.
- Le coureur ne voit **aucun prix** pour cette course. Il voit « Préparation offerte par [nom de la course] ». Le Pass Saison peut lui être proposé pour ses autres courses.
- L'organisation obtient l'accès complet de ses coureurs sur ces formats, son espace organisateur et les invitations à ses couleurs.
- Le Pass Édition n'élargit **jamais** ce que l'organisation peut lire : aucun plan, objectif, horaire, nutrition, sac ou assistance individuels.
- Le droit reste attaché à la participation après la course.

---

## 5. Durée, renouvellement et fin

| Offre | Fin |
|---|---|
| Race Pass | reste attaché à la participation, même après la course ; ne vaut pas pour l'édition suivante |
| Pass Saison annuel | renouvelé automatiquement tous les 12 mois au prix en vigueur, résiliable à tout moment |
| Pass Saison mensuel | prolongé d'un mois à chaque prélèvement confirmé, résiliable à tout moment |
| Pass Édition | reste attaché à la participation, même après la course |

- Le renouvellement automatique est annoncé avant le paiement, avec son montant et sa date. Le coureur accepte que sa carte serve aux échéances suivantes.
- Un e-mail dédié part avant chaque renouvellement annuel, entre trois mois et un mois avant l'échéance : date, montant, possibilité de ne pas renouveler. La date d'envoi est conservée.
- Résiliation en ligne, gratuite et directe. Les droits restent actifs jusqu'à la fin de la période payée.
- `ends_at` est exclusif. Un prélèvement reçu deux fois ne prolonge qu'une fois.

**Après la fin d'un Pass Saison**, sur une course sans autre droit :

| Action | Statut |
|---|---|
| Relire toutes ses données | autorisé |
| Modifier l'objectif et les arrêts, partager ses temps de passage | autorisé |
| Édition avancée du Plan | refusé |
| Modifier Nutrition, Préparation, Assistance | refusé |
| Lien accompagnant | désactivé, réactivé si un droit revient |
| Conditions : nouvelle prévision ou recalage | refusé |
| Exports, Race Pack, nouvelle sortie | refusé |
| Réutiliser une stratégie, éditer la Bibliothèque | refusé |

Aucune donnée n'est supprimée.

---

## 6. Textes affichés

### Cartes d'offres (homepage, `/tarifs`, onboarding)

Accroches issues des specs. Lignes de détail **proposées** : à faire valider par Clément avant intégration.

| | Gratuit | Race Pass | Pass Saison |
|---|---|---|---|
| Prix | 0 € | 9,90 € par course | 34,90 € par an ou 6,90 € par mois sans engagement |
| Accroche | Voir si ça passe et commencer à préparer | Prépare cette course jusqu'au bout | Prépare toutes tes courses et tes sorties toute l'année |
| 1 | Informations officielles et sources | Édition avancée du Plan : sections, heures verrouillées | Toutes tes courses |
| 2 | Alertes officielles de l'organisation | Nutrition | Tout le Race Pass inclus |
| 3 | Matériel obligatoire | Préparation, matériel et sacs | Sorties personnelles illimitées |
| 4 | Plan, temps de passage et marges | Assistance et lien accompagnant | Conditions sur tes courses et tes sorties |
| 5 | Objectif et arrêts modifiables | Conditions point par point dès J-14 | Stratégies et modèles réutilisables |
| 6 | Partage de tes temps de passage | Après-course, 2 sorties de préparation liées | Bibliothèque et mémoire de saison |

Sous le Pass Saison : « L'année pour le prix de 5 mois ».

Sous les cartes, pendant la bêta : « La bêta ouvre en janvier 2027 : toutes les fonctionnalités y sont gratuites pour les testeurs. Les prix ci-dessus s'appliqueront après cette période. »

### Landing organisateurs

« À partir de 290 € HT par édition, selon le nombre d'inscrits », avec le bouton « Parler de mon événement ».

### Où proposer une offre dans l'app

| Moment | Offre |
|---|---|
| Modifier une section ou verrouiller une heure | Race Pass |
| Ouvrir la Nutrition ou créer le lien accompagnant | Race Pass |
| J-14 : « Tes conditions sont prêtes » | Race Pass |
| Créer une sortie libre | Pass Saison |
| Ajouter une deuxième course | Pass Saison, comparaison affichée telle quelle |
| Course couverte par un Pass Édition | Pass Saison, pour les autres courses seulement |

Formules : « Inclus dans Race Pass », « Inclus avec le Pass Saison », « Disponible avec le Pass Saison ».

### Interdits

- Faire payer ou masquer une alerte officielle, une source, le matériel obligatoire ou l'édition de base du Plan.
- Flouter une zone, afficher un compte à rebours ou une fausse urgence.
- Dire que le Pass Saison est « plus avantageux » dès la deuxième course : deux Race Pass coûtent 19,80 €. L'annuel ne devient moins cher qu'à partir de **quatre** courses (39,60 € contre 34,90 €).
- Afficher un prix sur une course couverte par un Pass Édition.

---

## 7. Bêta

- Accès testeur modélisé par un droit séparé et daté (`BETA_FULL_ACCESS` ou équivalent). Ne jamais changer les règles du Gratuit pour simuler la bêta.
- Affichage : « Accès testeur — fonctionnalités ouvertes pendant la bêta ».
- À l'expiration, le coureur revient à son niveau normal, sans perte de données.

---

## 8. Points non tranchés

Ne décide rien dans le code. Fais ce qui n'en dépend pas, puis remonte un `BLOCKER`.

| # | Question | En attendant |
|---|---|---|
| D1 | Jusqu'à quand un Race Pass est-il déductible (proposition : 12 mois) | paramètre du catalogue, non activé |
| D2 | Race Pass payé, puis course couverte par un Pass Édition : remboursement ? | aucun remboursement automatique |
| D3 | Passage du mensuel à l'annuel en cours d'abonnement | non proposé |
| D4 | Délai après un prélèvement échoué | droits arrêtés à `ends_at` |
| D6 | Ce qu'une organisation peut faire sans Pass Édition | accès actuel inchangé |
| D8 | Participations créées avant l'achat du Pass Édition | seules les nouvelles sont couvertes |
| D9 | L'organisation voit-elle le nom d'un coureur qu'elle n'a pas importé | non |
| D12 | Marquage du lien « Préparé avec Pluka » | lien simple, sans paramètre |
| D13 | Le site d'événement, annoncé sur la landing, est-il inclus dans le Pass Édition ? Les specs n'en parlent pas | ne pas l'écrire dans l'offre |

---

## 9. Intégration : terminé quand

- [ ] Le catalogue contient les trois produits du §1, et les paliers du Pass Édition sont des paramètres commerciaux.
- [ ] `14,90`, `44,90`, `PLUKA+`, `PLUKA Free`, `Organizer Included`, `early bird` et `commission` n'apparaissent plus dans un écran, un e-mail ou une page publique.
- [ ] La matrice du §2 est appliquée côté serveur, et chaque commande avancée appelée sans droit renvoie `ENTITLEMENT_REQUIRED`.
- [ ] Annuel et mensuel donnent les mêmes capabilities.
- [ ] Une course couverte n'affiche aucun prix, quel que soit le chemin d'arrivée.
- [ ] Le crédit de 25,00 € est calculé, jamais écrit en dur.
- [ ] Les alertes officielles sont lisibles sans aucun droit payant.
- [ ] Les tests `ENTITLEMENTS-E01` à `E48` passent.
- [ ] `docs/` ne contredit plus cette grille (00 §6 réécrit le 2026-12-22 ; 04 et 02 restent à réécrire).

Travaille lot par lot selon le brief du 2026-12-16 : ni commit ni push, rapport à la fin de chaque lot, puis arrêt.
