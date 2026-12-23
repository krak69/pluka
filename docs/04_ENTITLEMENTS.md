# PLUKA — Entitlements V1

**Fichier de référence :** `docs/04_ENTITLEMENTS.md`  
**Statut :** Référence fonctionnelle et technique — V1  
**Date de consolidation :** 2026-09-03  
**Mise à jour :** 2026-11-06 — Race Pass early bird et canaux de vente organisateur (§3, §67–73.2, §119.1)  
**Principe :** les droits sont calculés côté serveur, centralisés, explicables et indépendants de l’UI

---

# 0. Rôle de ce document

Ce document définit les **droits d’accès fonctionnels** de PLUKA V1.

Il répond à la question :

> **Pour ce user, sur ce scope, à cet instant, cette action est-elle autorisée ?**

Il formalise :

- les offres B2C ;
- l’accès inclus par une organisation ;
- l’accès bêta / testeur ;
- les droits par feature ;
- les quotas ;
- les scopes ;
- les règles de cumul ;
- les règles de priorité ;
- les règles de sécurité ;
- la persistance attendue ;
- les critères d’acceptation pour Claude Code.

Les entitlements ne sont pas des règles UI.

Ils constituent une **règle métier serveur**.

---

## 0.1 Documents de référence

Cette spec complète :

- `docs/00_PRODUCT_SPEC.md`
- `docs/01_ARCHITECTURE.md`
- `docs/02_DATA_MODEL.md`
- `docs/03_PRIVACY_RLS.md`
- `docs/05_ROUTES_FLOWS.md`
- `docs/engines/PLAN_ENGINE.md`
- `docs/engines/NUTRITION_ENGINE.md`
- `docs/engines/WEATHER_CONDITIONS.md`
- `docs/engines/RACE_INTELLIGENCE.md`
- `docs/ACCEPTANCE_CRITERIA.md`

Le prototype figé sert de référence UX/UI, jamais de source de vérité pour autoriser une feature.

### Ordre de priorité

En cas de contradiction :

1. `00_PRODUCT_SPEC.md` fait foi sur les offres et le produit ;
2. ce document fait foi sur les règles d’accès ;
3. `03_PRIVACY_RLS.md` fait foi sur les données accessibles ;
4. `01_ARCHITECTURE.md` fait foi sur l’implémentation technique ;
5. `02_DATA_MODEL.md` et les migrations font foi sur la structure persistée ;
6. le prototype fait foi uniquement sur l’intention d’interface.

---

# 1. Offres commerciales V1

> **Décision du 2026-12-22 : la grille commerciale du 2026-12-16 est officielle**
> (`GRILLE_COMMERCIALE_2026-12-16.md`, `00_PRODUCT_SPEC.md` §6). Elle fait foi partout où la
> suite de ce document cite encore l'ancienne grille — prix 14,90 € et 44,90 €, early bird,
> commission, canal B, prix de cession, absence d'abonnement mensuel — et sur sa matrice des
> droits (grille §2), jusqu'à la réécriture de ce document. Les noms PLUKA+ et Organizer
> Included y sont remplacés par Pass Saison et Pass Édition depuis le 2026-12-23. Les clés
> techniques ci-dessous ne changent pas.

PLUKA V1 possède quatre états commerciaux principaux côté participant :

```text
FREE                 affiché « Gratuit »
RACE_PASS            affiché « Race Pass »
PLUS                 affiché « Pass Saison » (annuel ou mensuel, mêmes droits)
ORGANIZER_INCLUDED   affiché « Pass Édition »
```

Un accès bêta / testeur peut venir s’y superposer temporairement.

---

# 2. Positionnement commercial

## Gratuit

> **Voir si ça passe et commencer à préparer.**

## Race Pass

> **Prépare cette course jusqu’au bout.**

## Pass Saison

> **Prépare toutes tes courses et tes sorties toute l’année.**

## Pass Édition

> **Préparation offerte par l’organisation, sur les formats couverts de son édition.**

---

# 3. Prix de référence

Ces prix sont ceux prévus après la phase de test (grille du 2026-12-16, §1) :

```text
Gratuit               0 €
Race Pass             9,90 € TTC / course, prix unique
Pass Saison annuel    34,90 € TTC / an, payé en une fois, renouvelé automatiquement
Pass Saison mensuel   6,90 € TTC / mois, sans engagement
Pass Édition          forfait HT par édition selon les inscrits, sur devis (grille non publique)
```

Catalogue :

| `product_key` | Montant | Droit créé | Source |
|---|---|---|---|
| `race_pass` | 990 centimes TTC | `race_pass` sur une participation | `purchase` |
| `plus_annual` | 3490 centimes TTC | `plus` global, 12 mois | `subscription` |
| `plus_monthly` | 690 centimes TTC | `plus` global, 1 mois | `subscription` |

Le Pass Édition n'est pas un produit du checkout : c'est une couverture activée dans
`apps/admin`, source `organization`. Aucun prix n'est codé en dur dans le domaine ou une page.

L'early bird est supprimé. Le crédit Race Pass → Pass Saison annuel est désormais une règle
(grille §3) : prix de l'annuel moins prix du Race Pass, calculé côté serveur, une seule fois,
jamais sur le mensuel ni sur un renouvellement.

---

# 4. Bêta

Pendant la phase de test, certaines fonctionnalités peuvent être ouvertes gratuitement.

Cet accès doit être modélisé explicitement.

Ne jamais modifier les règles de Free pour simuler la bêta.

Prévoir un entitlement séparé :

```text
BETA_FULL_ACCESS
```

ou un grant équivalent.

Ainsi :

```text
prix futur
≠
droit bêta temporaire
```

---

# 5. Principes non négociables

1. Les droits sont calculés côté serveur.
2. L’UI ne fait jamais autorité.
3. Le provider de paiement n’est pas la source directe de vérité applicative.
4. Les droits peuvent être limités à une Race.
5. Les droits peuvent être limités à une Outing liée.
6. Un entitlement peut expirer.
7. Un entitlement révoqué ne reste pas actif via cache UI.
8. Les accès inclus par l’organisation ne donnent pas automatiquement accès à toute la saison.
9. Les sorties Race Pass sont limitées.
10. Le Pass Saison autorise les sorties personnelles illimitées selon le scope produit.
11. Les alertes officielles restent accessibles même sans entitlement premium.
12. Les droits commerciaux ne doivent jamais modifier les règles de confidentialité.
13. Le serveur revérifie l’entitlement à chaque mutation premium.
14. Les règles de quota doivent être déterministes.
15. Les entitlements sont auditables.

---

# 6. Matrice fonctionnelle principale

| Fonction | Free | Race Pass | Pass Saison | Pass Édition |
|---|---:|---:|---:|---:|
| Informations de course | ✓ | ✓ | ✓ | ✓ |
| Sources / provenance | ✓ | ✓ | ✓ | ✓ |
| Alertes officielles | ✓ | ✓ | ✓ | ✓ |
| Matériel obligatoire | ✓ | ✓ | ✓ | ✓ |
| Plan initial consultable | ✓ | ✓ | ✓ | ✓ |
| Modifier objectif | — | ✓ | ✓ | ✓ |
| Modifier segments | — | ✓ | ✓ | ✓ |
| Modifier arrêts | — | ✓ | ✓ | ✓ |
| Locks / contraintes | — | ✓ | ✓ | ✓ |
| Recalcul avancé du Plan | — | ✓ | ✓ | ✓ |
| Nutrition complète | — | ✓ | ✓ | ✓ |
| Préparation / sacs / TODO avancés | — | ✓ | ✓ | ✓ |
| Assistance complète | — | ✓ | ✓ | ✓ |
| Conditions personnalisées J-14 | — | ✓ | ✓ | ✓ |
| Après-course complet | — | ✓ | ✓ | ✓ |
| Sorties liées à la course | — | 2 max | illimitées | 2 max |
| Conditions sur sorties liées | — | ✓ | ✓ | ✓ |
| Sorties personnelles libres | — | — | ✓ | — |
| Conditions sur sorties personnelles | — | — | ✓ | — |
| Stratégies réutilisables | — | — | ✓ | — |
| Bibliothèque personnelle complète | — | — | ✓ | — |
| Mémoire de saison / historique | limité | limité | ✓ | limité |
| Ma saison multi-course | consultation de base | consultation | ✓ | consultation |
| Demander à PLUKA — infos course | ✓ selon contenu public/autorisé | ✓ | ✓ | ✓ |
| Demander à PLUKA — contexte premium | limité | ✓ | ✓ | ✓ |

Cette matrice est la référence fonctionnelle V1.

La colonne Race Pass s’applique à l’identique quel que soit le tarif payé (standard ou early bird) et quel que soit le canal de vente.

---

# 7. Scope d’un entitlement

Un entitlement doit toujours indiquer son scope.

Scopes conceptuels :

```text
global
race
participant_race
outing
organization_event
```

Tous les entitlements ne sont pas globaux.

---

# 8. Free

Free est implicite.

Il ne nécessite pas une row d’entitlement active.

Tout user authentifié ou participant autorisé possède les capacités Free applicables à son scope.

Free ne doit jamais être représenté comme un achat.

---

# 9. Race Pass

Race Pass appartient à :

```text
user
+
participant_race
```

Il ne donne pas accès aux autres races.

Exemple :

```text
Race Pass Wild 70
```

autorise le premium pour :

```text
Wild 70
```

mais pas :

```text
Marathon du Mont-Blanc
```

---

# 10. Race Pass et éditions

Un Race Pass est lié à une participation / édition précise.

Il ne doit pas automatiquement s’appliquer :

- à l’édition suivante ;
- à une autre distance ;
- à une autre Race du même Event.

---

# 11. Pass Saison

Pass Saison est un entitlement global utilisateur.

Il donne accès aux fonctionnalités PLUS sur tous les scopes compatibles pendant sa période de validité.

Concept :

```text
user_id
scope = global
type = plus
```

---

# 12. Pass Édition

Pass Édition est accordé dans le cadre d’une Race ou d’une participation financée / couverte par une organisation.

Scope :

```text
participant_race
```

ou équivalent.

Il fournit une expérience fonctionnellement proche de Race Pass sur cette course.

Il ne donne pas :

- sorties personnelles illimitées ;
- premium sur les autres courses ;
- toute la mémoire Pass Saison.

---

# 13. Pass Édition et onboarding

Un participant invité sur une course incluse ne voit pas de pricing dans le tunnel.

Flow :

```text
invitation
→ informations préremplies
→ objectif
→ Plan
```

Le grant doit être créé / résolu avant les mutations premium.

---

# 14. Bêta Full Access

`BETA_FULL_ACCESS` est un override temporaire.

Il peut être :

```text
global
```

ou :

```text
race scoped
```

selon la politique de test.

Il doit avoir :

- `starts_at` ;
- `ends_at` ;
- provenance ;
- reason ;
- status.

À expiration, les droits reviennent au niveau commercial normal.

Implémentation (0073) : l'admin « Utilisateurs › Testeurs bêta » ouvre un accès global à une liste d'adresses, jusqu'à une date de fin, avec une raison ; une adresse sans compte est réservée et s'ouvre à l'inscription. Accorder de nouveau prolonge, retirer est possible à tout moment. La page Offre du coureur dit s'il a cet accès et jusqu'à quand. Le scope course reste possible dans le modèle, sans écran en V1.

---

# 15. Feature flags vs entitlements

Différence fondamentale :

## Feature flag

> Cette fonctionnalité existe-t-elle dans cette release ?

Exemple :

```text
race_intelligence = false
```

## Entitlement

> Cet utilisateur a-t-il le droit d’utiliser cette fonctionnalité ?

Exemple :

```text
nutrition = Race Pass
```

Une feature doit passer les deux contrôles :

```text
feature flag enabled
AND
entitlement allowed
```

---

# 16. EntitlementService

Créer un service central :

```ts
interface EntitlementService {
  resolveContext(input: EntitlementContextInput): Promise<EntitlementContext>

  can(
    context: EntitlementContext,
    capability: Capability
  ): EntitlementDecision
}
```

Il peut également proposer des helpers typés.

---

# 17. Capabilities

Définir une enum centrale.

Exemple :

```ts
type Capability =
  | 'course.read'
  | 'course.sources.read'
  | 'course.official_notices.read'
  | 'plan.read_initial'
  | 'plan.edit'
  | 'plan.recalculate'
  | 'nutrition.use'
  | 'preparation.advanced'
  | 'assistance.use'
  | 'conditions.race'
  | 'outing.create_linked'
  | 'outing.create_personal'
  | 'conditions.outing'
  | 'library.use'
  | 'strategy.reuse'
  | 'season.memory'
  | 'postrace.advanced'
```

Les noms finaux peuvent évoluer, mais doivent rester centralisés.

---

# 18. EntitlementDecision

```ts
type EntitlementDecision = {
  allowed: boolean

  reason:
    | 'free_included'
    | 'race_pass'
    | 'plus'
    | 'organizer_included'
    | 'beta_access'
    | 'quota_available'
    | 'quota_exceeded'
    | 'not_entitled'
    | 'expired'
    | 'revoked'
    | 'wrong_scope'
    | 'feature_disabled'

  sourceEntitlementId?: string | null

  limits?: {
    max?: number
    used?: number
    remaining?: number
  }
}
```

Le frontend peut utiliser `reason` pour le wording.

Le serveur l’utilise pour l’autorisation.

---

# 19. Priorité des droits

Pour une capability donnée :

```text
BETA_FULL_ACCESS
→ PLUS
→ ORGANIZER_INCLUDED
→ RACE_PASS
→ FREE
```

Cette priorité est utile pour choisir l’expérience / source du droit.

Elle ne signifie pas qu’un entitlement “écrase” les autres en base.

---

# 20. Union des droits

Si plusieurs entitlements sont actifs :

> le user reçoit l’union des droits autorisés.

Exemple :

```text
Pass Saison
+
Pass Édition
```

ne réduit jamais les droits Pass Saison.

---

# 21. Le droit le plus large gagne

Exemple :

User possède :

```text
Race Pass Wild 70
+
Pass Saison
```

Sur Wild 70 :

```text
PLUS
```

est le contexte effectif le plus large.

Le Race Pass reste dans l’historique.

---

# 22. Expiration

Un entitlement peut être :

```text
starts_at <= now
AND
(ends_at is null OR now < ends_at)
```

et :

```text
status = active
```

Le contrôle utilise l’heure serveur.

---

# 23. Status

Statuts recommandés :

```text
active
expired
revoked
pending
```

Éventuellement :

```text
cancelled
```

si le modèle billing le nécessite.

Un entitlement `pending` ne donne pas accès.

---

# 24. Révocation

Une révocation peut venir de :

- remboursement ;
- erreur d’attribution ;
- retrait organisation ;
- fraude ;
- correction support.

Elle doit être auditée.

Le client ne doit pas continuer à autoriser une action via un cache ancien.

---

# 25. Paiement

Pipeline :

```text
checkout
↓
provider payment
↓
webhook vérifié
↓
purchase / payment record
↓
entitlement PLUKA
```

Le provider ne doit pas être interrogé à chaque action.

PLUKA stocke le droit applicatif.

---

# 26. Webhook idempotent

Le même event provider reçu deux fois ne doit pas créer :

- deux Race Pass ;
- deux Pass Saison ;
- deux grants.

Utiliser :

```text
provider_event_id
```

ou une clé d’idempotence équivalente.

---

# 27. Race Pass — quota sorties

Race Pass autorise :

> **jusqu’à 2 sorties de préparation liées à la course.**

Le quota porte sur des `Outing` créées avec :

```text
linked_participant_race_id = participantRace
```

---

# 28. Pass Édition — quota sorties

Pass Édition suit la même logique :

```text
2 sorties liées maximum
```

sauf changement explicite futur de l’offre.

---

# 29. Pass Saison — sorties

Pass Saison autorise :

- sorties liées ;
- sorties personnelles non liées ;
- quantité illimitée fonctionnellement en V1.

“Illimité” signifie :

> pas de quota commercial V1.

Cela n’empêche pas des limites techniques raisonnables contre l’abus.

---

# 30. Free — sorties

Free ne permet pas de créer un usage illimité de Sorties comme substitut au Pass Saison.

Une éventuelle preview marketing ne doit pas devenir un droit fonctionnel implicite.

---

# 31. Calcul du quota de sorties liées

Le quota ne repose pas sur un compteur mutable de type :

```text
linked_outings_used = 1
```

sans source.

Il doit être calculable depuis les objets persistés :

```text
count(
  outings
  where owner_user_id = user
  and linked_participant_race_id = X
  and commercial_quota_consuming = true
  and deleted_at is null
)
```

Le champ exact dépend du Data Model.

---

# 32. Suppression d’une sortie et quota

Règle V1 :

si une sortie liée est supprimée avant ou après utilisation, elle ne doit pas être utilisée pour contourner indéfiniment le quota.

Le comportement doit être explicite.

Décision recommandée V1 :

> **le quota compte les créations confirmées de sorties liées, même si elles sont ensuite supprimées.**

Pourquoi :

- évite le cycle créer → utiliser météo → supprimer → recréer ;
- rend le quota commercial stable.

Cela nécessite un ledger ou usage record séparé.

Mis en œuvre le 2026-12-02 (migration 0120) : c'est la décision retenue. Le quota se compte dans `entitlement_usage` (clé `linked-outing:<outing_id>`), pas dans `outings` : la formule du §31 sur `deleted_at is null` ne s'applique donc pas. Voir 02_DATA_MODEL §14.5.

---

# 33. Usage ledger

Créer conceptuellement :

```text
entitlement_usage
```

ou table équivalente.

Exemple :

```ts
type EntitlementUsage = {
  id: string
  userId: string
  entitlementId: string | null
  capability: string
  scopeType: string
  scopeId: string
  usageKey: string
  occurredAt: string
}
```

Pour les quotas de création, l’usage est consommé à la première confirmation.

---

# 34. Usage idempotent

`usageKey` doit empêcher de consommer deux fois le quota pour la même Outing.

Exemple :

```text
linked-outing:{outingId}
```

---

# 35. Race Pass et Conditions

Race Pass autorise Conditions uniquement si :

1. la capability `conditions.race` est autorisée ;
2. la Race correspond au Race Pass ;
3. J-14 est atteint ;
4. les données météo sont disponibles.

Entitlement :

> droit d’accès

J-14 :

> règle produit

Provider :

> disponibilité technique

Ces trois notions restent séparées.

---

# 36. Conditions sur sorties liées

Race Pass autorise :

```text
conditions.outing
```

uniquement sur ses deux sorties liées.

Une sortie hors lien Race Pass n’est pas autorisée.

---

# 37. Pass Saison et Conditions sorties

Pass Saison autorise Conditions sur toutes les Outings éligibles du user.

Toujours avec :

- date ;
- heure ;
- trace / timeline ;
- J-14.

---

# 38. Pass Édition et Conditions sorties

Même règle que Race Pass pour les sorties liées incluses.

Ne pas donner accès aux sorties indépendantes.

> **Implémentation (2026-12-03)** : `conditions.outing.read` se décide sur la
> course liée quand la sortie en a une, et globalement sinon : Pass Saison l'ouvre
> sur toutes les sorties (`decideOutingConditions`). Il n'est donc pas une
> capacité jugée seulement sur une participation. Le worker refait la même
> décision avant d'appeler le fournisseur.
>
> **Décision du 2026-12-03 — « ses deux sorties liées »** : Race Pass et
> Pass Édition n'ouvrent les Conditions que des sorties liées dont la
> création a consommé leur quota, c'est-à-dire celles qui ont une ligne
> `entitlement_usage` (`linked-outing:<outing_id>`, §33, §34). Une sortie liée
> créée sous le Pass Saison ou pendant la bêta n'en a pas (§88) : quand ce droit
> s'achève, le Race Pass ne l'ouvre pas, même s'il lui reste du quota. Le refus
> porte la raison `quota_exceeded` ; l'écran dit que les Conditions sont
> incluses sur les deux sorties rattachées à la course, et que Pass Saison les ouvre
> sur toutes. Pass Saison et la bêta ne sont pas concernés. La même règle vaut pour
> `outing.edit` (décision suivante du même jour, voir « `outing.edit` suit
> `outing.create_linked` »).

---

# 39. Alertes officielles

Les alertes officielles sont accessibles indépendamment du premium.

Capability :

```text
course.official_notices.read
```

est Free.

Donc un Free peut voir :

- kit froid ;
- changement de parcours ;
- annulation ;
- consigne sécurité.

Même si Conditions personnalisées est paywalled.

---

# 40. Free et route Conditions

Un Free peut ouvrir un écran Conditions si l’UX le prévoit.

Le serveur peut retourner :

```text
officialNotices = [...]
personalForecastAccess = false
```

L’UI affiche :

1. notices officielles ;
2. paywall.

Ne pas bloquer toute la route par entitlement.

---

# 41. Plan initial consultable

Free possède :

```text
plan.read_initial
```

Il doit pouvoir lire le premier Plan généré.

Free ne possède pas :

```text
plan.edit
```

---

# 42. Plan éditable

Race Pass / Pass Saison / Pass Édition possèdent :

```text
plan.edit
plan.recalculate
```

Cela inclut selon la Product Spec :

- objectif ;
- durées ;
- stops ;
- locks ;
- recalcul ;
- dérive ;
- rebalance.

## 42.2 PaceNotes

Décision du 2026-12-03 (00_PRODUCT_SPEC §19.2). Les PaceNotes d'une course — l'allure kilomètre par kilomètre et son bracelet à imprimer — suivent `plan.edit` : Race Pass, Pass Édition et Pass Saison. Free voit le premier kilomètre en aperçu, avec ce que l'accès débloque. Les PaceNotes d'une sortie se lisent avec elle, comme son Plan (§57).

## 42.1 Exception : l'heure de départ déplacée par l'organisation

Décision du 2026-11-10. Quand l'heure de départ d'un coureur change sans qu'il l'ait voulu (changement de vague, heure d'une vague, heure de l'épreuve), décaler son Plan sur la nouvelle heure est ouvert à **tous les accès, Free compris** : remettre le Plan à l'heure officielle n'est pas une personnalisation (§22 d'AGENTS : l'information officielle n'est jamais payante).

Le décalage garde les durées, arrêts et verrous du coureur ; seuls les horaires suivent. Il n'est possible que si l'heure de départ du Plan diffère de l'heure de départ actuelle — le coureur ne fixant jamais la sienne, l'écart vient toujours de l'organisation. Sans écart, recalculer reste `plan.recalculate`. Commande : `shiftPlanToOfficialStart` (domaine).

---

# 43. Ne pas dupliquer le moteur

Le Plan Engine ne possède pas :

```text
if (tier === free)
```

Le domaine autorise ou refuse la commande.

Le moteur reçoit une commande déjà autorisée.

Même principe pour Nutrition et Conditions.

---

# 44. Nutrition

Capability :

```text
nutrition.use
```

autorisée pour :

- Race Pass sur sa Race ;
- Pass Saison ;
- Pass Édition sur sa Race ;
- Beta Full Access.

Free :

```text
false
```

pour la stratégie Nutrition complète.

---

# 45. Préparation avancée

Capability :

```text
preparation.advanced
```

comprend notamment :

- matériel personnel ;
- bags ;
- TODO avancés ;
- intégration Nutrition ;
- suggestions Conditions.

Le matériel obligatoire de la Race reste consultable en Free.

**Cocher le matériel de l'organisation est Free (décision produit du 2026-11-13).** La
checklist du matériel publié par l'organisation — obligatoire, conditionnel, recommandé — se
coche avec `course.mandatory_equipment.read` : c'est de la sécurité, et §14.1 de la spec
produit dit que le coureur peut le cocher. Seul le matériel personnel (ajouter, cocher,
retirer) demande `preparation.edit_advanced`. La jauge « prêts » ne compte que l'obligatoire.

**À faire : même partage (décision produit du 2026-11-17).** Voir, ajouter à ses tâches,
dater, cocher, retirer et écarter les suggestions PLUKA est Free (`preparation.read`) ; leur
titre ne se réécrit pas, sans quoi une suggestion deviendrait une tâche libre gratuite : ce sont des rappels sur ce que la course
demande. Créer, modifier, cocher et supprimer ses propres tâches demande
`preparation.edit_advanced`. Un Race Pass expiré garde la lecture de ses tâches (§57).

---

# 46. Assistance

Capability :

```text
assistance.use
```

autorisée premium sur le scope.

Free ne doit pas créer un lien privé Assistance complet.

**Mise en œuvre (décisions du 2026-11-17).** Le code découpe `assistance.use` en trois capabilities (§50) :

- `assistance.read` (Free) : lire son Assistance, et choisir « avec assistance / autonome / plus tard ». Ce choix est une question de préparation, et il sert aussi aux suggestions de sacs.
- `assistance.edit` (Race Pass) : ajouter, modifier ou retirer une personne, ses rendez-vous, ce qu'elle doit donner et les consignes.
- `assistance.share` (Race Pass) : le lien privé, dans une tranche à venir.

Un Race Pass expiré garde la lecture de ce que le coureur a écrit.

---

# 47. Après-course

L’accès de base à un statut de fin peut rester général selon la Product Spec.

Le module complet :

- comparaison Plan ;
- Nutrition ;
- Assistance ;
- matériel ;
- note privée ;

est premium.

Capability :

```text
postrace.advanced
```

**Décision du 2026-12-04.** Le statut de fin et le temps réel s'enregistrent pour tous, Free
compris. Le reste du bilan — ressenti, Plan, Nutrition, Assistance, matériel, à refaire, à
changer, note privée — demande `postrace.edit_advanced` (Race Pass de la course, Pass Édition,
Pass Saison). Sans ce droit, l'écran montre ce que le bilan complet contient, verrouillé ; un
enregistrement ne touche que le statut et le temps, et garde les réponses écrites pendant un
accès terminé (§54).

---

# 48. Bibliothèque

Pass Saison donne accès à la Bibliothèque personnelle complète :

- produits ;
- stratégies ;
- matériel réutilisable ;
- modèles.

Race Pass peut utiliser les produits nécessaires à la course courante sans nécessairement bénéficier de toute l’expérience Bibliothèque annuelle.

**« Mon matériel » (décisions produit du 2026-11-13).** L'inventaire de matériel se lit avec
`library.read` (Free : un Pass Saison expiré garde son matériel) et s'écrit avec `library.edit`
(Pass Saison). Ajouter à une course des pièces de son inventaire relève du matériel personnel
(`preparation.edit_advanced`, Race Pass). Une pièce saisie dans la Préparation rejoint
l'inventaire si le coureur a `library.edit` et laisse cochée « Garder dans mon matériel »
(cochée par défaut) ; sans ce droit, la case n'est pas proposée.

**« Mes produits nutrition » (décisions produit du 2026-12-03).** Même règle que « Mon
matériel ». La banque de produits se lit avec `library.read` (Free : un Pass Saison expiré garde ses
produits et les voit toujours) ; l'enrichir depuis la Bibliothèque (catalogue, produit
personnel, volume d'une boisson), mettre en favori et retirer un produit demandent
`library.edit` (Pass Saison). Ajouter un produit depuis la Nutrition d'une course reste
`nutrition.edit` (Race Pass), depuis celle d'une sortie le droit de la modifier
(00 §19.3) : le produit rejoint la même banque.

**« Mes sacs » (décisions produit du 2026-12-11, 0147).** Même règle que « Mon matériel ». Les
modèles de sacs se lisent avec `library.read` (Free : un Pass Saison expiré garde ses modèles) ; les
créer, les modifier, les retirer et « Garder comme modèle » un sac de course demandent
`library.edit` (Pass Saison). Remplir un sac de course depuis un modèle est un geste de la course
(`preparation.edit_advanced`, Race Pass).

Le détail UX est défini par Product Spec.

---

# 49. Stratégies réutilisables

Capability :

```text
strategy.reuse
```

réservée au Pass Saison en V1.

Une stratégie créée pendant un Race Pass peut être conservée historiquement, mais sa réutilisation sur d’autres scopes nécessite Pass Saison.

**Décision du 2026-12-04 (0128).** Garder la stratégie Nutrition d'une course dans « Mes
stratégies », la renommer et l'appliquer à une autre course demandent `strategy.reuse`. Sans ce
droit, une stratégie déjà gardée se lit et se retire : elle n'est pas prise en otage.
L'application passe ensuite par les mêmes contrôles que le réglage à la main (`nutrition.edit`
sur la course visée, Plan actif).
Appliquer une stratégie gardée à une sortie (« Tester sur une sortie ») demande aussi
`strategy.reuse`, puis le droit de modifier la sortie (`outing.edit`). Le Race Pass continue de
régler ses sorties liées à la main, la stratégie de sa course reprise au premier réglage (00 §19.3).
Créer une stratégie hors d'une course, la modifier ou la dupliquer (décisions du 2026-12-05)
demandent aussi `strategy.reuse`.

---

# 50. Mémoire de saison

Capability :

```text
season.memory
```

réservée principalement au Pass Saison.

Les autres tiers peuvent conserver les données nécessaires au fonctionnement / historique de la course sans bénéficier de toutes les vues multi-course et réutilisations.

**Décision du 2026-12-04.** Ma saison — la liste des courses par année, leur état, leur résultat
et les liens pour reprendre — est lue par tous (`season.read`). `season.memory` (Pass Saison) ouvre,
sous chaque course passée, ce que le coureur en a retenu : une phrase de son bilan et les cibles
de sa stratégie Nutrition. Sans ce droit, une ligne verrouillée la remplace là où un bilan existe.

---

# 51. Fin d’un Race Pass

Un Race Pass n’est pas nécessairement “expiré à l’arrivée” au niveau donnée.

Il doit permettre :

- après-course ;
- consultation historique de la course ;
- exports liés.

La période de validité commerciale exacte peut être ouverte autour de la course.

Décision V1 recommandée :

> Race Pass reste rattaché durablement à cette participation, même après la course.

Cela signifie :

- pas besoin de réacheter pour relire sa préparation ;
- pas d’accès aux autres races.

---

# 52. Fin d’un Pass Édition

Même principe recommandé :

l’accès premium de la course reste disponible pour l’historique de cette participation, sauf politique contractuelle différente explicite.

Ne pas révoquer automatiquement au moment du finish.

---

# 53. Expiration Pass Saison

Lorsque Pass Saison expire :

Le user :

- conserve ses données ;
- peut les consulter selon les droits historiques / Free applicables ;
- ne peut plus créer ou modifier les features PLUS non couvertes par un autre entitlement ;
- ne perd jamais silencieusement ses données.

---

# 54. Read-only après expiration

Principe recommandé :

> **expiration retire les nouvelles actions premium, pas la propriété des données déjà créées.**

Exemple :

une ancienne Outing Pass Saison peut rester consultable.

Mais :

- créer une nouvelle Outing ;
- recalculer Conditions premium ;
- réutiliser une stratégie ;

peut nécessiter un entitlement actif.

Les détails par capability doivent être explicites.

---

# 55. Read vs write capabilities

Lorsque nécessaire, séparer :

```text
nutrition.read
nutrition.edit
```

plutôt qu’un simple :

```text
nutrition.use
```

La matrice V1 peut commencer plus compacte, mais les opérations après expiration nécessiteront probablement cette distinction.

Recommandation pour le code :

définir les capabilities suffisamment fines dès le départ.

---

# 56. Capability set recommandé

```ts
type Capability =
  // Course
  | 'course.read'
  | 'course.sources.read'
  | 'course.official_notices.read'
  | 'course.mandatory_equipment.read'

  // Plan
  | 'plan.read'
  | 'plan.generate_initial'
  | 'plan.edit'
  | 'plan.recalculate'

  // Nutrition
  | 'nutrition.read'
  | 'nutrition.edit'

  // Preparation
  | 'preparation.read'
  | 'preparation.edit_advanced'

  // Assistance
  | 'assistance.read'
  | 'assistance.edit'
  | 'assistance.share'

  // Conditions
  | 'conditions.race.read'
  | 'conditions.outing.read'

  // Outings
  | 'outing.read'
  | 'outing.create_linked'
  | 'outing.create_personal'
  | 'outing.edit'

  // Season / library
  | 'season.read'
  | 'season.memory'
  | 'library.read'
  | 'library.edit'
  | 'strategy.reuse'

  // After race
  | 'postrace.read'
  | 'postrace.edit_advanced'

  // Race Pack (décision du 2026-12-07)
  | 'racepack.export'

  // Demander à PLUKA, contexte premium (décision du 2026-12-08)
  | 'ask.personal_context'
```

`racepack.export` (ajouté le 2026-12-07) : compiler le Race Pack imprimable d'une participation
(00 §6.2, §40 ; §51 « exports liés »). Race Pass, Pass Édition et Pass Saison sur la participation
couverte ; refusé au Free. Seule la compilation est premium : chacune des informations reprises
reste lisible dans l'app selon sa propre capability, et l'information officielle n'est jamais
derrière un paywall (§6).

`ask.personal_context` (ajouté le 2026-12-08, migration 0144) : Demander à PLUKA répond aussi à
partir des données du coureur sur la participation couverte — Plan actif, nutrition, sacs,
assistance sans identité, et Conditions quand `conditions.race.read` et la fenêtre J-14 les
ouvrent (§84 à §86). Race Pass, Pass Édition et Pass Saison ; refusé au Free, qui garde les
informations de la course (« limité » du tableau §7). Le worker la résout dans le domaine à chaque
réponse.

---

# 57. Capability matrix détaillée

## Free

```text
course.read                  ✓
course.sources.read          ✓
course.official_notices.read ✓
course.mandatory_equipment   ✓
plan.read                    ✓
plan.generate_initial        ✓

plan.edit                    ✗
plan.recalculate             ✗
nutrition.edit               ✗
preparation.edit_advanced    ✗
assistance.edit/share        ✗
conditions.*                 ✗
outing.create_*              ✗
library.edit                 ✗
strategy.reuse               ✗
season.memory                ✗
racepack.export              ✗
ask.personal_context         ✗
```

## Décisions de complétion

La matrice ci-dessus et celles de §58 à §61 laissent trois points ouverts. Ils sont tranchés
ici, et le resolver les applique.

### Les capabilities `.read` appartiennent au socle Free

`nutrition.read`, `preparation.read`, `assistance.read`, `outing.read`, `season.read`,
`library.read` et `postrace.read` sont Free, au même titre que `plan.read`.

Raison : §54 pose que « l'expiration retire les nouvelles actions premium, pas la propriété
des données déjà créées », et l'illustre par « une ancienne Outing Pass Saison peut rester
consultable ». §53 le dit dans l'autre sens — un Pass Saison expiré « conserve ses données, peut
les consulter, ne perd jamais silencieusement ses données ». Sans ces lectures au socle, une
expiration reprendrait la vue de ce que le coureur a lui-même écrit.

Ce qui reste premium est donc l'écriture et l'avancé : `*.edit`, `*.edit_advanced`,
`assistance.share`, `conditions.*`, `outing.create_*`, `strategy.reuse`, `season.memory`.

### `outing.edit` suit `outing.create_linked`

Race Pass et Pass Édition possèdent `outing.edit` sur la participation couverte, en
plus du Pass Saison (§59).

Raison : §58 et §60 accordent `outing.create_linked` sans se prononcer sur l'édition. Une
sortie qu'on peut créer mais pas modifier n'est pas une capacité cohérente. L'édition suit
donc la création, et reste bornée au même scope — elle ne donne aucun droit sur une sortie
personnelle, que §12 exclut explicitement.

Décisions du 2026-12-03 : ce que porte une sortie suit le même droit. Sa Nutrition (00 §19.3)
et son matériel (00 §19.3 bis) se lisent avec la sortie (`outing.read`) ; les régler ou les
modifier demande `outing.edit`. Un droit échu les laisse lisibles.

Décision du 2026-12-03 — les deux sorties incluses : comme pour les Conditions (§36, §38),
Race Pass et Pass Édition ne donnent `outing.edit` que sur les sorties liées dont la
création a consommé leur quota (ligne `entitlement_usage`, §33). Une sortie liée créée sous
Pass Saison ou pendant la bêta reste lisible quand ce droit s'achève, mais ne se modifie plus avec
le Race Pass, même s'il lui reste du quota : ses places servent à de nouvelles sorties. Refus
`quota_exceeded` ; l'écran dit que l'accès à la course couvre deux sorties rattachées et que
celle-ci n'en fait pas partie, puis propose le Pass Saison. Supprimer une sortie, ou désactiver sa
Nutrition, ne demande aucun droit. Code : `decideOutingEdit` et `decideOutingConditions`
partagent la même vérification.

### L'accès bêta n'a pas de quota de sorties liées

Un `BETA_FULL_ACCESS`, global ou limité à une course, crée des sorties liées sans limite
commerciale. Il ne consomme pas le ledger.

Raison : §29 pose le quota comme une règle **commerciale** — « illimité signifie : pas de
quota commercial V1 » — et §14 fait de la bêta « un override temporaire », délibérément séparé
des trois produits. Le modèle le confirme : `entitlement_usage.entitlement_id` est `not null`
et référence `entitlements`, table où un grant bêta n'a par construction aucune ligne
(`02_DATA_MODEL.md` §10.2). Compter un usage bêta supposerait de lui inventer un droit
commercial.

Cela ne dispense pas des limites techniques raisonnables contre l'abus, que §29 réserve déjà.

---

# 58. Race Pass

Sur la `participant_race` couverte :

```text
course.*                     ✓
plan.*                       ✓
nutrition.*                  ✓
preparation.*                ✓
assistance.*                 ✓
conditions.race.read         ✓
postrace.*                   ✓
racepack.export              ✓
ask.personal_context         ✓
outing.create_linked         ✓ quota 2
conditions.outing.read       ✓ uniquement sorties liées couvertes
```

Hors scope :

```text
outing.create_personal       ✗
library.edit annuel          ✗
strategy.reuse global        ✗
season.memory complet        ✗
```

---

# 59. Pass Saison

```text
course.*                     ✓
plan.*                       ✓
nutrition.*                  ✓
preparation.*                ✓
assistance.*                 ✓
conditions.race.read         ✓
conditions.outing.read       ✓
outing.create_linked         ✓
outing.create_personal       ✓
outing.edit                  ✓
library.*                    ✓
strategy.reuse               ✓
season.memory                ✓
postrace.*                   ✓
racepack.export              ✓
ask.personal_context         ✓
```

---

# 60. Pass Édition

Sur la participation couverte :

```text
course.*                     ✓
plan.*                       ✓
nutrition.*                  ✓
preparation.*                ✓
assistance.*                 ✓
conditions.race.read         ✓
postrace.*                   ✓
racepack.export              ✓
ask.personal_context         ✓
outing.create_linked         ✓ quota 2
conditions.outing.read       ✓ sorties liées couvertes
```

Hors scope :

```text
outing.create_personal       ✗
strategy.reuse global        ✗
season.memory complet        ✗
```

---

# 61. Beta Full Access

Si global :

équivalent fonctionnel temporaire au Pass Saison.

Si scoped à une Race :

équivalent temporaire à Race Pass / Pass Édition selon config.

La source doit rester :

```text
beta
```

pour pouvoir analyser les droits après la phase de test.

---

# 62. Organizer B2B entitlements

Les droits du BO organisateur ne doivent pas utiliser les tiers B2C.

Ils dépendent de :

```text
organization_members.role
+
contrat / feature flags organisation
```

Ne pas créer :

```text
Organizer Plus
```

à partir de la matrice B2C.

---

# 63. Roles organisation

Minimum :

```text
owner
admin
editor
viewer
```

Le rôle détermine les actions B2B.

Exemples :

### Viewer

- lire Brief ;
- lire Analyse ;
- lire Participants agrégés.

### Editor

- gérer certaines informations ;
- sources ;
- réponses officielles selon droits.

### Admin

- imports ;
- invitations ;
- publication ;
- membres selon politique.

### Owner

- droits les plus larges de l’organisation.

Les détails appartiennent à `03_PRIVACY_RLS.md`.

---

# 64. Pass Édition != organization role

Ne pas confondre :

```text
ORGANIZER_INCLUDED
```

= entitlement participant B2C financé par organisation

avec :

```text
organization member
```

= autorisation B2B.

Ce sont deux domaines distincts.

---

# 65. Acquisition Pass Édition

Flow possible :

```text
organization
→ participant import
→ sponsor access rule
→ participant invitation
→ entitlement grant
```

L’entitlement doit être lié à :

- organisation source ;
- Race ;
- participant ;
- date de création.

Implémentation (0069) : la « sponsor access rule » est `editions.participants_included`, posée par PLUKA selon le contrat, coupée par défaut. À l’activation d’une invitation sur une édition qui l’ouvre, un `organizer_included` est créé dans la même transaction, avant toute mutation premium (§13). L’ouvrir l’accorde aussi aux participants de la liste déjà sur PLUKA (0072), pas à un coureur inscrit seul hors de la liste. Fermer le réglage n’atteint que les activations suivantes : les accès déjà donnés restent (§66).

---

# 66. Révocation Pass Édition

Une organisation peut éventuellement retirer une invitation avant activation selon contrat.

Après activation / utilisation, le comportement contractuel doit être prudent.

Ne pas permettre à une organisation de supprimer les données personnelles du participant en révoquant un entitlement.

Révocation accès ≠ suppression donnée.

---

# 67. Source d’un entitlement

Enum recommandé :

```text
purchase
subscription
partner_sale
organization
beta
support
migration
promotion
```

Cela permet d’auditer l’origine.

`partner_sale` désigne un Race Pass **payé par le coureur** mais **encaissé par une organisation** (canal B, option dans le formulaire d’inscription — `00_PRODUCT_SPEC.md` §6.5.5).

Une vente via lien organisateur (canal A) reste une source `purchase` : l’attribution à l’organisation est portée par le purchase, pas par l’entitlement (§73.1).

`partner_sale` ne doit jamais être confondu avec `organization`, qui correspond au Pass Édition (financé par l’organisation).

---

# 68. Entitlement record

Contrat conceptuel :

```ts
type Entitlement = {
  id: string

  userId: string

  type:
    | 'race_pass'
    | 'plus'
    | 'organizer_included'
    | 'beta_full_access'

  source:
    | 'purchase'
    | 'subscription'
    | 'partner_sale'
    | 'organization'
    | 'beta'
    | 'support'
    | 'migration'
    | 'promotion'

  scopeType:
    | 'global'
    | 'participant_race'

  participantRaceId?: string | null
  organizationId?: string | null

  startsAt: string
  endsAt: string | null

  status:
    | 'pending'
    | 'active'
    | 'expired'
    | 'revoked'

  externalReference?: string | null

  createdAt: string
  updatedAt: string
}
```

---

# 69. Contraintes DB

Pour un entitlement :

```text
type = plus
→ scope = global
```

```text
type = race_pass
→ participant_race obligatoire
```

```text
type = race_pass AND source = partner_sale
→ organization_id obligatoire
→ external_reference obligatoire (référence de la ligne d’export)
```

```text
type = organizer_included
→ participant_race obligatoire
→ organization_id recommandé / obligatoire
```

```text
beta
→ scope explicite
```

Ces invariants doivent être dans le schéma ou vérifiés fortement côté domaine.

---

# 70. Duplicates

Éviter plusieurs entitlements actifs identiques créés accidentellement.

Exemples de contraintes logiques :

```text
1 Race Pass actif par user + participant_race, tous canaux et sources confondus
```

```text
1 Pass Édition actif par participant_race + organization
```

Pass Saison peut avoir plusieurs périodes historiques, mais pas deux périodes actives incohérentes issues du même abonnement.

Cas des canaux organisateur :

- un achat dans l’app sur une participation déjà couverte par un Race Pass `partner_sale` est refusé (`DUPLICATE_PURCHASE`) ;
- un import canal B sur une participation déjà couverte par un Race Pass `purchase` ne crée pas de second grant : la ligne est signalée comme conflit pour traitement (remboursement côté organisation) ;
- le rejeu d’une même ligne d’export (même `external_reference`) ne crée jamais de second grant.

---

# 71. Purchase record

Une transaction commerciale doit être conservée séparément du droit.

Exemple :

```text
purchase
→ entitlement
```

Un entitlement de support / beta n’a pas forcément de purchase.

Un Race Pass `partner_sale` n’a pas de purchase provider PLUKA : sa trace commerciale est la ligne d’import canal B, rattachée à la facturation de l’organisation au prix de cession.

---

# 72. Product catalog

Le code doit éviter :

```text
if price === 14.90
```

pour déterminer un produit.

Utiliser des IDs stables :

```text
race_pass
race_pass_early
plus_annual
```

`race_pass` et `race_pass_early` produisent le même entitlement final :

```text
type = race_pass
```

Les prix restent dans un catalogue / config commerciale, de même que :

- la commission organisation du canal A (référence 20 % du montant encaissé) ;
- le prix de cession du canal B (référence 7,50 € HT).

Ces montants sont paramétrables par contrat organisation et ne sont jamais codés en dur dans le domaine.

---

# 72.1 Éligibilité early bird

L’éligibilité est une **fonction pure côté serveur** :

```ts
isEarlyBirdEligible(
  registration: {
    day: string          // jour civil AAAA-MM-JJ, dans le fuseau de la course
    origin: 'verified' | 'declared'
  },
  raceStartsAt: Instant | null,
  timeZone: IanaTimeZone,
  now: Instant
): boolean
```

Règle :

```text
now < minuit (fuseau de la course) qui suit le jour (registration.day + 15 jours)
AND
raceStartsAt - now >= 60 jours
```

Les jours se comptent en jours civils et le dernier compte en entier : inscrit le 1er mars,
le tarif tient jusqu'au 16 mars 23:59, heure de la course (décision du 2026-11-12). Les
exports d'inscription donnent un jour, pas un instant. Sans heure de départ connue, la
seconde condition ne peut pas se vérifier : pas d'éligibilité.

Implémentation : `packages/domain/src/billing/early-bird.ts`.

Date d’inscription de référence :

- `verified` : issue d’un import organisateur ou d’un export de plateforme d’inscription ;
- `declared` : à défaut, date de création de la participation dans PLUKA.

Une date `verified` prévaut toujours sur une date `declared`, même si elle rend l’achat non éligible.

Le client ne transmet jamais :

- la date d’inscription ;
- le prix ;
- l’éligibilité.

L’UI peut recevoir la date de fin d’éligibilité calculée par le serveur pour l’afficher.

L’horloge est injectée (§122).

---

# 73. Checkout

Implémenté pour le Race Pass (0088, 0089), derrière `BillingProvider`, sans prestataire réel
choisi : la base décide du produit à son heure (`start_race_pass_purchase`), le webhook est
déposé par l'application et appliqué par le worker après vérification de la signature. Le
client n'envoie que la participation. Pass Saison n'est pas encore en vente.

Le checkout reçoit :

```text
productKey
participantRaceId si Race Pass
referralCode facultatif (canal A)
```

Le serveur vérifie :

- ownership ;
- produit valide ;
- scope ;
- absence de droit plus large déjà actif ;
- absence de Race Pass déjà actif sur la participation, quelle que soit sa source ;
- éligibilité early bird si `productKey = race_pass_early` (sinon `EARLY_BIRD_NOT_ELIGIBLE`) ;
- idempotence.

Le prix est toujours lu dans le catalogue côté serveur.

Recommandation UX : le serveur indique au client le produit applicable (`race_pass` ou `race_pass_early`) plutôt que de laisser le client choisir.

---

# 73.1 Attribution organisateur — canal A (lien + code)

Implémenté (0087, décisions du 2026-11-12) : un code par édition, créé automatiquement ; il
suit le coureur dans l'adresse, sans cookie, et se pose sur la participation à la validation
de la course (`participant_races.referral_code_id`). Le report sur le purchase attend le
checkout.

Un code organisateur est rattaché à :

- une organisation ;
- une Race (ou une Edition couvrant plusieurs Races).

À l’achat :

- un code valide pour la Race achetée est enregistré sur le purchase (`organization_id`, `channel = organizer_link`) ;
- un code invalide, expiré ou rattaché à une autre Race est ignoré : l’achat se poursuit sans attribution et l’anomalie est journalisée ;
- l’entitlement créé est un Race Pass standard (`source = purchase`), sans référence à l’organisation.

La commission organisation est calculée à partir des purchases attribués, dans le domaine Billing.

Le moteur d’entitlements ignore totalement le canal de vente.

---

# 73.2 Import des ventes — canal B (option d’inscription)

> **Retiré par la grille du 2026-12-16, en base par 0176.** Le canal ne s’ouvre plus ; ce qui suit décrit 0086, gardé pour l’historique des droits déjà accordés.

Use case :

```text
importPartnerSales
```

Exécutable par un membre `admin` / `owner` de l’organisation ou par un admin PLUKA.

Flow :

```text
export de la plateforme d’inscription
→ mapping / validation (réutilise l’import participants)
→ matching ou création de la participation
→ date d’inscription enregistrée comme verified
→ invitation du coureur
→ grant race_pass (source = partner_sale) à l’activation
```

Règles :

- idempotence par `external_reference` (référence de la ligne d’export) ;
- le grant est créé / résolu à l’activation de l’invitation, comme Pass Édition (§13, §65) ;
- l’onboarding n’affiche aucun pricing ;
- une ligne en conflit (Race Pass déjà actif) ne produit pas de grant et est signalée (§70) ;
- chaque Race Pass `partner_sale` accordé alimente la facturation de l’organisation au prix de cession.

Un Race Pass `partner_sale` ouvre exactement les mêmes capabilities qu’un Race Pass `purchase`. Il ne devient jamais un Pass Édition.

---

# 74. User déjà Pass Saison

Si un user Pass Saison tente d’acheter Race Pass :

l’UI doit expliquer que la course est déjà incluse.

Le serveur peut refuser un achat inutile.

Ne pas créer un entitlement redondant sans raison.

---

# 75. User déjà Pass Édition

Si la Race est incluse par l’organisation :

l’UI ne doit pas pousser Race Pass sur cette même Race.

Le contexte affiche :

> **Pass Édition**

---

# 76. Upgrade Race Pass → Pass Saison

Le concept commercial est possible mais non figé.

Ne pas coder :

```text
credit = 14.90 €
```

dans le domaine tant qu’aucune règle officielle n’est validée.

Le système doit toutefois permettre plus tard :

- coupon ;
- credit ;
- promotion ;
- upgrade.

---

# 77. Erreurs métier

Codes principaux :

```text
ENTITLEMENT_REQUIRED
ENTITLEMENT_EXPIRED
ENTITLEMENT_REVOKED
ENTITLEMENT_WRONG_SCOPE
FEATURE_DISABLED
QUOTA_EXCEEDED
OUTING_NOT_LINKED
ORGANIZER_INCLUDED_SCOPE_MISMATCH
PURCHASE_NOT_CONFIRMED
DUPLICATE_PURCHASE
EARLY_BIRD_NOT_ELIGIBLE
```

---

# 78. Paywall

Le paywall est une conséquence UI d’un :

```text
EntitlementDecision.allowed = false
```

Le paywall ne calcule pas les droits.

Il reçoit :

- reason ;
- upgrade target ;
- contexte.

---

# 79. Paywalls contextuels

Préférer :

```text
Modifier mon Plan
→ Race Pass
```

```text
Activer Nutrition
→ Race Pass
```

```text
Créer une sortie libre
→ Pass Saison
```

plutôt qu’un énorme mur premium générique.

---

# 80. Pas de blur trompeur

Free doit rester réellement utile.

Le paywall ne doit pas cacher volontairement :

- informations officielles ;
- sources ;
- matériel obligatoire ;
- Plan initial.

Le premium porte sur la transformation avancée en préparation personnelle.

---

# 81. Texte commercial canonique

Principe :

> **PLUKA ne fait pas payer l’accès à l’information de course. PLUKA fait payer sa transformation en préparation personnelle avancée.**

Cette phrase guide les décisions de paywall.

---

# 82. Sources toujours accessibles

Une source liée à une information Free doit rester accessible au Free.

Un Race Pass ne doit jamais être requis uniquement pour :

> voir d’où vient une information de course.

---

# 83. Alertes officielles toujours accessibles

Même règle pour :

- kit froid ;
- modification parcours ;
- safety notice.

Un paywall ne peut pas empêcher une information de sécurité officielle.

---

# 84. Demander à PLUKA

Le droit doit être contextuel.

### Free

Peut poser des questions sur les informations de course accessibles.

### Premium

Peut exploiter les données personnelles premium autorisées :

- Plan détaillé ;
- Conditions ;
- Assistance propre ;
- etc.

Le moteur Q&A applique lui aussi les droits du scope.

**Mise en œuvre (0144, décisions du 2026-12-08).** Capability `ask.personal_context`,
résolue par le worker dans le domaine à chaque réponse. Free : les informations de la course
seules, et une ligne discrète sous la saisie renvoie vers le Race Pass. Premium : le Plan actif
point par point (heure, temps écoulé, arrêt, barrière et marge), ce qui est prévu à chaque point
(nutrition, sacs) et les points d'assistance avec leur heure — jamais le nom, le téléphone ni le
courriel de l'assistant ou du contact d'urgence, ni les consignes libres d'assistance. Le modèle
redit ces données, il ne recalcule rien. Une réponse qui ne cite que des données du coureur n'a
pas de thème : elle ne nourrit pas les questions agrégées.

**Météo (§86, AC-ASK-04).** Règle J-14 stricte : avec `conditions.race.read` et le flag
`weather_conditions`, entre J-14 et le départ PLUKA répond depuis les Conditions personnelles en
datant la prévision ; avant J-14, il dit seulement quand elles ouvrent, sans prévision ni tendance,
même si une prévision existe en base. Sans ce droit, seules les notices officielles peuvent être
citées.

---

# 85. Exemple Q&A Free

Question :

> Les bâtons sont-ils autorisés ?

Si le RaceFact est accessible :

réponse autorisée.

---

# 86. Exemple Q&A Conditions

Question :

> Quel temps aurai-je au Rawil ?

Free :

- peut voir une notice officielle ;
- pas de forecast personnel.

Race Pass / Pass Saison / Pass Édition :

- forecast personnel J-14 si disponible.

---

# 87. Race Pass et 2 sorties liées

Création :

```text
canCreateLinkedOuting(participantRace)
```

Decision :

```text
Race Pass actif
AND
usageCount < 2
```

Après consommation :

```text
usageCount = 2
→ QUOTA_EXCEEDED
```

---

# 88. Pass Saison et linked outings

Pass Saison ne consomme pas le quota Race Pass pour limiter ses propres sorties.

Si un Race Pass historique existe également :

le contexte PLUS gagne.

---

# 89. Pass Édition et Pass Saison

Même règle.

Si le user relève du Pass Saison :

- droits PLUS ;
- pas de quota 2 sur ses sorties.

Le grant Pass Édition reste enregistré.

---

# 90. Concurrence de grants

Le resolver doit produire une vue effective.

Exemple :

```ts
type EntitlementContext = {
  userId: string

  globalAccess: {
    plus: boolean
    betaFull: boolean
  }

  participantRaceAccess: {
    racePass: boolean
    organizerIncluded: boolean
    betaFull: boolean
  }

  effectiveTier:
    | 'free'
    | 'race_pass'
    | 'plus'
    | 'organizer_included'
    | 'beta'

  sourceEntitlements: string[]
}
```

Le type exact peut évoluer.

---

# 91. Cache

Les entitlement reads peuvent être cachés brièvement.

Mais :

- révocation ;
- webhook achat ;
- activation PLUS ;

doivent invalider le cache.

Une mutation sensible doit revérifier les droits depuis une source suffisamment fraîche.

---

# 92. Client cache

Le client peut garder un contexte pour afficher les CTA.

Il ne peut jamais considérer ce cache comme autorisation serveur.

---

# 93. RLS

Les entitlements ne doivent pas nécessairement être directement modifiables par l’utilisateur.

Écriture :

- service serveur ;
- webhook ;
- admin ;
- organisation pour grants autorisés via use case contrôlé.

Lecture :

- le user peut éventuellement lire ses propres entitlements ;
- jamais ceux des autres.

Les détails appartiennent à `03_PRIVACY_RLS.md`.

---

# 94. service_role

Le `service_role` peut écrire les grants via backend.

Il ne doit pas être exposé au navigateur.

Le fait d’utiliser `service_role` ne dispense pas des règles métier.

---

# 95. Admin PLUKA

Un admin peut :

- créer un entitlement support ;
- révoquer ;
- corriger un scope ;
- prolonger.

Chaque action doit être auditée.

---

# 96. Support entitlement

Pour corriger un problème client :

source :

```text
support
```

et `reason` interne obligatoire.

Éviter les modifications manuelles directes SQL sans audit.

Décision du 2026-12-16 (migration 0161) :

- deux natures seulement : un Race Pass sur une course où le coureur est inscrit, ou le Pass Saison global temporaire ;
- toujours une date de fin et une raison interne ;
- admin PLUKA uniquement, Support exclu (comme l'accès bêta) ;
- changer la date de fin et révoquer (avec une raison) ne visent que les droits `support` ; un achat se traite par remboursement (§105) ;
- « corriger un scope » se fait en révoquant puis en accordant sur la bonne course.

---

# 97. Promotions

Une promotion commerciale peut :

- réduire le prix ;
- offrir un Race Pass ;
- offrir Pass Saison temporairement.

Elle crée toujours le même type d’entitlement final.

Le moteur de droits ne dépend pas du prix payé.

Le tarif early bird suit la même règle : il change le prix, jamais l’entitlement.

---

# 98. Code promotionnel

Si ajouté :

```text
promo
→ checkout / grant
→ entitlement
```

Pas :

```text
promoCode checked in every feature
```

Même principe pour le code organisateur du canal A : il n’est lu qu’au checkout, jamais par une feature.

---

# 99. Data Model — concepts attendus

Le schéma doit permettre au minimum :

```text
entitlements
purchases / billing references
entitlement_usage
organization participant grants
```

Ainsi que, pour l’early bird et les canaux organisateur :

```text
purchases.product_key
purchases.channel            (app | organizer_link)
purchases.organization_id    (attribution canal A)
organization_referral_codes  (organisation + race / edition, statut)
participant_races.registered_on        (date vérifiée ; nulle = déclarative, created_at)
partner_sale_lines           (canal B, external_reference unique par organisation)
editions.partner_sales_enabled
```

Les noms exacts doivent rester alignés avec `02_DATA_MODEL.md`. Implémentés : date
d'inscription (0083, 0084) et canal B (0085, 0086).

---

# 100. Écarts Data Model à vérifier

Avant implémentation commerciale, vérifier que le schéma actuel couvre explicitement :

- `source` de l’entitlement, valeur `partner_sale` incluse ;
- scope global / participant_race ;
- organization source ;
- starts_at / ends_at ;
- revoked_at / reason ;
- external reference ;
- usage ledger idempotent ;
- quota lié aux sorties ;
- historique d’achat ;
- beta access ;
- date d’inscription et son origine sur la participation ;
- produit, canal et attribution sur le purchase ;
- codes organisateur ;
- lignes d’import canal B.

Si certains éléments manquent :

mettre à jour `02_DATA_MODEL.md` et créer une migration.

Ne pas gérer ces règles dans un JSON de session.

---

# 101. Recommandation `entitlement_usage`

Si absent du SQL actuel, ajouter :

```sql
create table public.entitlement_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  entitlement_id uuid references public.entitlements(id),
  capability text not null,
  scope_type text not null,
  scope_id uuid,
  usage_key text not null,
  occurred_at timestamptz not null default now(),
  unique (user_id, capability, usage_key)
);
```

Le SQL réel devra :

- utiliser les enums / conventions du projet ;
- ajouter RLS ;
- indexer correctement ;
- respecter les FK de scope.

---

# 102. Événements métier

Événements utiles :

```text
entitlement.granted
entitlement.activated
entitlement.expired
entitlement.revoked
entitlement.usage_consumed
purchase.completed
purchase.refunded
partner_sale.imported
partner_sale.conflict
```

---

# 103. Downstream après grant

Après :

```text
Race Pass activé
```

pas besoin de modifier des données personnelles existantes.

Les features deviennent autorisées.

---

# 104. Downstream après expiration

Après expiration PLUS :

- invalider cache ;
- mettre à jour UI ;
- ne pas supprimer les données ;
- préserver les grants scoped existants.

---

# 105. Refund

Le remboursement ne signifie pas toujours suppression immédiate de tout droit sans politique commerciale.

V1 doit avoir une règle explicite dans le use case Billing.

Recommandation simple :

```text
refund confirmé
→ entitlement concerné revoked
```

sauf override support.

L’historique reste conservé.

Pour un Race Pass `partner_sale`, le remboursement du coureur relève de l’organisation qui a encaissé ; PLUKA révoque le droit uniquement sur notification de l’organisation ou action support.

---

# 106. Chargeback

Même principe, avec statut / audit.

Ne pas laisser le client décider.

---

# 107. Tests fondamentaux

## E01 — Free

User sans entitlement.

Attendu :

```text
course.read = true
plan.read = true
plan.edit = false
nutrition.edit = false
```

---

## E02 — Race Pass bonne Race

Attendu :

premium course = true.

---

## E03 — Race Pass autre Race

Attendu :

```text
ENTITLEMENT_WRONG_SCOPE
```

---

## E04 — PLUS

Attendu :

premium toutes races / sorties personnelles.

---

## E05 — Pass Édition

Attendu :

premium uniquement course couverte.

---

# 108. Tests cumul

## E06 — Race Pass + PLUS

Attendu :

effective PLUS.

---

## E07 — Pass Édition + PLUS

Attendu :

effective PLUS.

---

## E08 — Beta + Free

Attendu :

droits beta selon scope.

Vérifié par pgTAP 50 : seul un `pluka_admin` accorde ; la date de fin est future ; accorder de nouveau prolonge sans doubler ; une adresse réservée s'ouvre à la création du compte ; un autre compte ne lit pas l'accès ; le retrait se lit dans la liste.

---

# 109. Tests expiration

## E09 — PLUS expiré

Attendu :

nouvelles actions PLUS refusées.

Données existantes non supprimées.

---

## E10 — Race Pass historique

Après course.

Attendu :

consultation historique toujours autorisée selon règle V1.

---

# 110. Tests quotas sorties

## E11 — Race Pass, 0 sortie

Attendu :

remaining = 2.

---

## E12 — Race Pass, 1 sortie consommée

Attendu :

remaining = 1.

---

## E13 — Race Pass, 2 sorties

Attendu :

```text
QUOTA_EXCEEDED
```

---

## E14 — Sortie supprimée

Usage ledger conserve la consommation.

Attendu :

quota non rendu automatiquement.

---

## E15 — Pass Saison

Attendu :

aucun quota commercial 2.

---

# 111. Tests Conditions

## E16 — Race Pass J-15

Entitlement valide mais J-14 non atteint.

Attendu :

entitlement oui, feature fonctionnelle non disponible.

Le code doit distinguer les deux raisons.

---

## E17 — Race Pass J-7

Attendu :

Conditions autorisées si données disponibles.

---

## E18 — Free avec official notice

Attendu :

notice visible.

Forecast personnalisé refusé.

---

# 112. Tests Pass Édition

## E19 — Invitation Orga

Attendu :

aucun pricing onboarding.

---

## E20 — autre Race

Attendu :

Pass Édition non applicable.

---

## E21 — linked outings

2 max sans PLUS.

---

# 113. Tests billing

## E22 — webhook dupliqué

Attendu :

un seul entitlement.

---

## E23 — paiement pending

Attendu :

aucun accès premium définitif.

---

## E24 — webhook confirmé

Attendu :

entitlement actif.

---

## E25 — refund

Attendu :

révocation selon politique.

---

# 114. Tests feature flags

## E26 — entitlement valide mais feature disabled

Attendu :

```text
FEATURE_DISABLED
```

---

## E27 — Race Intelligence

Un entitlement B2C n’active pas Race Intelligence B2B.

---

# 115. Tests sécurité

## E28 — modifier payload client

Le client envoie :

```text
tier = plus
```

Attendu :

ignoré.

Le serveur résout les droits réels.

---

## E29 — autre user

Impossible d’utiliser l’entitlement d’un autre user.

---

## E30 — service_role non client

Aucun secret accessible navigateur.

---

# 116. Tests read-only post-expiration

## E31 — ancienne Nutrition

PLUS expiré.

Attendu :

lecture historique selon politique, édition refusée si aucun autre entitlement.

---

## E32 — ancienne Outing

Attendu :

lecture conservée, nouvelle création refusée.

---

# 117. Tests Q&A

## E33 — Free question Course

Attendu :

facts Free utilisables.

---

## E34 — Free question Weather personnalisée

Attendu :

pas de forecast personnel.

---

## E35 — Race Pass question Weather de sa Race

Attendu :

autorisé J-14.

---

# 118. Tests déterminisme

## E36 — même user / même scope / même instant logique

Attendu :

même décision.

---

## E37 — entitlement expiré à la frontière

Tester précisément :

```text
now == ends_at
```

Recommandation :

```text
ends_at exclusive
```

donc entitlement inactif.

---

# 119. Tests audit

## E38 — support grant

Attendu :

source / reason conservés.

---

## E39 — revoke

Attendu :

revoked_at / audit.

---

# 119.1 Tests early bird et canaux organisateur

## E40 — early bird éligible

Inscription vérifiée il y a 3 jours, course dans 120 jours.

Attendu :

`race_pass_early` applicable.

---

## E41 — fenêtre de 15 jours dépassée

Inscription vérifiée il y a 16 jours, course dans 120 jours.

Attendu :

```text
EARLY_BIRD_NOT_ELIGIBLE
```

Tarif standard applicable.

---

## E42 — course trop proche

Participation déclarée aujourd’hui, course dans 30 jours.

Attendu :

non éligible (condition des 60 jours).

---

## E43 — date vérifiée prioritaire

Date vérifiée il y a 40 jours, participation déclarée aujourd’hui dans PLUKA.

Attendu :

la date vérifiée s’applique, non éligible.

---

## E44 — payload client

Le client envoie un prix, une date d’inscription ou `eligible = true`.

Attendu :

ignorés ; le serveur recalcule.

---

## E45 — achat via code organisateur

Attendu :

entitlement `race_pass` avec `source = purchase`, identique à un achat direct ; le purchase porte l’attribution organisation.

Code d’une autre Race : achat sans attribution, anomalie journalisée.

---

## E46 — import canal B rejoué

Même ligne d’export importée deux fois.

Attendu :

un seul grant `partner_sale`.

---

## E47 — conflit canal B

Import canal B sur une participation déjà couverte par un Race Pass `purchase`.

Attendu :

aucun second grant ; ligne signalée en conflit.

Inversement, achat dans l’app sur une participation couverte par un `partner_sale` :

```text
DUPLICATE_PURCHASE
```

---

## E48 — droits partner_sale

Attendu :

mêmes capabilities qu’un Race Pass `purchase` ; jamais Pass Édition ; aucun pricing à l’onboarding.

---

# 120. Performance

Le resolver est appelé fréquemment.

Il doit être :

- simple ;
- indexé ;
- cachable ;
- sans dépendance réseau externe.

Il ne doit pas appeler le provider paiement à chaque requête.

---

# 121. Indexes recommandés

Sur entitlements :

```text
(user_id, status)
(user_id, participant_race_id, status)
(type, status)
(ends_at)
```

Sur usage :

```text
(user_id, capability, usage_key)
(entitlement_id, capability)
```

---

# 122. Clock

Le serveur utilise une horloge injectée / abstraction testable.

Éviter de disperser :

```text
new Date()
```

dans toute la logique.

Le resolver peut recevoir :

```text
now
```

dans ses fonctions pures pour le déterminisme des tests.

---

# 123. Package recommandé

```text
packages/domain/src/entitlements/
├── capabilities.ts
├── types.ts
├── resolver.ts
├── policy.ts
├── quotas.ts
├── usage.ts
├── errors.ts
└── tests/
```

Un package séparé est possible, mais pas nécessaire V1.

L’éligibilité early bird et l’attribution organisateur relèvent du domaine Billing / catalogue, pas du resolver d’entitlements.

---

# 124. API pure de policy

```ts
evaluateCapability(
  context: EntitlementContext,
  capability: Capability,
  scope: CapabilityScope,
  now: Date
): EntitlementDecision
```

Cette partie doit être pure.

Les repositories assemblent le contexte.

---

# 125. Use cases

Use cases typiques :

```text
grantRacePass
grantPlus
grantOrganizerIncluded
grantBetaAccess
revokeEntitlement
consumeEntitlementUsage
resolveEntitlements
importPartnerSales
```

---

# 126. UI

L’UI doit pouvoir connaître :

- effectiveTier ;
- capabilities ;
- quota remaining ;
- reason.

Elle ne doit pas recevoir plus de détails billing que nécessaire.

---

# 127. Wording UI

Utiliser :

```text
Inclus dans Race Pass
Inclus avec le Pass Saison
Pass Édition
Disponible avec le Pass Saison
Race Pass acheté à l’inscription
Tarif inscrit jusqu’au [date]
```

Éviter :

```text
permission denied
```

dans l’expérience utilisateur.

Pas de compte à rebours ni de fausse urgence sur le tarif early bird.

---

# 128. Paywall Race Pass

Message :

> **Prépare cette course jusqu’au bout.**

Pas :

> débloque des features premium.

---

# 129. Paywall Pass Saison

Message :

> **Prépare toutes tes courses et tes sorties toute l’année.**

---

# 130. Pass Édition

Afficher discrètement :

> **Pass Édition**

Pas de prix.

---

# 131. Bêta

Afficher si nécessaire :

> **Accès testeur — fonctionnalités ouvertes pendant la bêta**

Ne pas laisser croire que le pricing commercial est annulé.

---

# 132. Analytics commerciales

Mesures possibles :

- Race Pass achetés ;
- part des Race Pass au tarif early bird ;
- ventes par canal (app, lien organisateur, option d’inscription) ;
- commissions et cessions dues par organisation ;
- PLUS actifs ;
- Pass Édition activés ;
- usage linked outings ;
- conversion contextual paywall.

Ne pas envoyer de détails sensibles de préparation.

---

# 133. Non-régression obligatoire

Une évolution ne peut pas être mergée si elle :

- autorise une feature premium uniquement parce que le bouton est visible ;
- donne un Race Pass à une autre Race ;
- transforme Pass Édition en PLUS ;
- masque une alerte officielle derrière un paywall ;
- autorise Conditions avant J-14 via entitlement seul ;
- laisse le client définir son tier ;
- appelle le provider de paiement comme authorization engine ;
- perd l’historique d’un entitlement ;
- rend le quota Race Pass contournable par suppression d’Outing ;
- supprime les données lors d’une expiration ;
- mélange role organisation et entitlement participant ;
- utilise un prix comme identifiant produit ;
- implémente un crédit Race Pass→PLUS non validé ;
- calcule l’éligibilité early bird à partir d’une date ou d’un prix fournis par le client ;
- applique un prix différent selon le canal pour un même moment d’achat ;
- crée deux Race Pass actifs pour une même participation via deux canaux ;
- transforme un Race Pass `partner_sale` en Pass Édition.

---

# 134. Critères d’acceptation pour Claude Code

L’implémentation Entitlements V1 est considérée correcte lorsque :

1. Free est implicite ;
2. Race Pass est scoped à une participation ;
3. PLUS est global ;
4. Pass Édition est scoped à une participation ;
5. Beta est explicitement modélisé ;
6. la matrice fonctionnelle est centralisée ;
7. les capabilities sont centralisées ;
8. chaque mutation premium revérifie le serveur ;
9. le client ne peut pas déclarer son tier ;
10. le provider paiement n’est pas interrogé à chaque action ;
11. les webhooks sont idempotents ;
12. les grants sont auditables ;
13. les entitlements expirés sont refusés ;
14. `ends_at` est traité de manière déterministe ;
15. plusieurs grants produisent l’union des droits ;
16. PLUS prend fonctionnellement le dessus sur Race Pass ;
17. Pass Édition ne donne pas accès aux autres courses ;
18. les alertes officielles restent Free ;
19. le Plan initial reste Free ;
20. l’édition du Plan est premium ;
21. Nutrition complète est premium ;
22. Assistance complète est premium ;
23. Conditions personnelles sont premium et toujours soumises à J-14 ;
24. Race Pass autorise 2 sorties liées ;
25. Pass Édition autorise 2 sorties liées ;
26. Le Pass Saison autorise les sorties personnelles ;
27. le quota Race Pass est traçable via un usage ledger ;
28. supprimer une Outing ne restitue pas automatiquement le quota ;
29. les données existantes ne sont pas supprimées à expiration ;
30. les accès historiques peuvent être lus selon les policies prévues ;
31. Race Pass / Pass Édition ne sont pas confondus avec les rôles B2B ;
32. les features flags sont distincts des entitlements ;
33. un user PLUS ne peut pas acheter inutilement un Race Pass sans traitement explicite ;
34. les prix ne pilotent pas la logique métier ;
35. les promotions produisent des entitlements normaux ;
36. l’éligibilité early bird est calculée côté serveur, par une fonction pure à horloge injectée ;
37. un Race Pass early bird ou vendu via un canal organisateur produit un entitlement `race_pass` standard ;
38. une participation ne peut avoir qu’un seul Race Pass actif, tous canaux confondus ;
39. les tests E01–E48 passent.

---

# 135. Mise à jour du Data Model à prévoir

Après validation de cette spec, vérifier et compléter `02_DATA_MODEL.md` + SQL avec :

```text
entitlements.source (dont partner_sale)
entitlements.scope_type
entitlements.organization_id
entitlements.starts_at
entitlements.ends_at
entitlements.revoked_at / revoke_reason
entitlements.external_reference
purchases.product_key / channel / organization_id
participant_races.registered_at / registered_at_origin
```

ainsi que les tables / structures :

```text
entitlement_usage
organization_referral_codes
partner_sale_import_lines
```

si elles n’existent pas déjà.

La migration doit également formaliser les contraintes de scope.

Ne pas modifier une migration déjà appliquée ; créer une nouvelle migration.

---

# 136. Consigne finale

Le moteur d’entitlements doit rester extrêmement simple dans son principe :

> **Le produit décide ce qui est inclus. Le serveur calcule le droit. L’interface ne fait qu’expliquer le résultat.**

Les règles absolues sont :

> **Free conserve l’information de course essentielle.**

> **Race Pass s’applique à une seule course.**

> **Pass Saison s’applique à toute la saison.**

> **Pass Édition n’est jamais un Pass Saison caché.**

> **Une alerte officielle n’est jamais paywallée.**

> **Un entitlement n’autorise jamais l’accès à une donnée que la Privacy/RLS interdit.**

> **Le canal de vente et le prix payé ne changent jamais le droit accordé.**

---

**Fin — PLUKA Entitlements V1**
