# PLUKA — Product Specification V1

**Fichier de référence :** `docs/00_PRODUCT_SPEC.md`  
**Statut :** Référence fonctionnelle — Product Design Freeze V1  
**Date :** 2026-09-03  
**Mise à jour :** 2026-11-06 — tarif early bird du Race Pass et vente via l’organisateur (§6.5)  
**Langue de référence :** français

---

## 0. Rôle de ce document

Ce document est la **référence fonctionnelle principale de PLUKA V1**. Il décrit ce que le produit doit faire, pour qui, avec quelles règles métier et quelles limites.

Il ne décrit pas en détail :

- l’architecture technique ;
- le schéma de base de données ;
- les politiques RLS ;
- les algorithmes détaillés des moteurs Plan, Nutrition, Sources, Conditions ou Race Intelligence ;
- l’implémentation UI composant par composant.

Ces sujets sont décrits dans les documents spécialisés du dossier `/docs`.

### 0.1 Sources de vérité

En cas d’ambiguïté :

1. **`00_PRODUCT_SPEC.md`** fait foi pour le périmètre fonctionnel, les droits, les rôles et les comportements produit.
2. Les specs spécialisées dans `/docs/engines/` font foi pour le comportement détaillé de leurs moteurs.
3. **Le prototype figé** dans `/reference/prototype/` fait foi pour l’expérience, la hiérarchie visuelle, les parcours et l’intention UI.
4. `02_DATA_MODEL.md`, `03_PRIVACY_RLS.md` et les migrations SQL font foi pour l’implémentation des données et des droits techniques.
5. Si deux références se contredisent, **ne pas arbitrer silencieusement dans le code**. Signaler la contradiction et la résoudre dans la documentation avant implémentation.

### 0.2 Prototype de référence

Le prototype canonique est :

- `reference/prototype/PLUKA.dc.html`
- `reference/prototype/PLUKA Homepage.dc.html`
- `reference/prototype/PLUKA Organisateurs.dc.html`
- `reference/prototype/PLUKA Charte Graphique v2.dc.html`

Les données de démonstration associées à des courses ou organisations réelles sont **simulées** et ne prouvent aucune affiliation ni utilisation réelle de PLUKA par ces organisations.

---

# 1. Vision produit

PLUKA est le **cockpit personnel de préparation avant-course du trailer**.

Le produit intervient principalement **après l’inscription à une course** : lorsque le coureur connaît l’épreuve qu’il va courir mais doit encore transformer les informations dispersées de l’organisation en un plan concret et personnel.

La promesse centrale côté coureur est :

> **Ta course. Ton plan. Tout au même endroit.**

La formulation marketing principale peut être :

> **Prépare ta course. PLUKA organise le reste.**

PLUKA transforme :

- les informations officielles de course ;
- le parcours et son profil ;
- l’objectif du coureur ;
- ses préférences de préparation ;

…en :

- Plan de course ;
- temps de passage ;
- Nutrition ;
- Préparation / matériel / sacs ;
- Assistance ;
- Conditions de course ;
- informations fiables et sourcées.

PLUKA doit répondre à la question :

> **« Je suis inscrit. Comment vais-je concrètement gérer cette course ? »**

---

# 2. Ce que PLUKA n’est pas

PLUKA V1 n’est pas :

- une application d’entraînement ;
- un coach sportif ;
- un plan d’entraînement adaptatif ;
- un substitut à Nolio, Runna, Garmin ou Strava ;
- un outil d’analyse de VO2max, charge d’entraînement ou fréquence cardiaque ;
- un réseau social sportif ;
- un service de live tracking ;
- un outil de chronométrage ;
- un PC course ;
- une plateforme d’inscription ;
- un outil médical ;
- un outil de prescription nutritionnelle ou médicale.

PLUKA ne doit pas modifier automatiquement l’objectif ou le pacing d’un coureur en fonction d’une IA, de la météo ou d’un score opaque.

---

# 3. Utilisateurs et rôles

## 3.1 Coureur

Utilisateur principal B2C. Il prépare :

- une course officielle ;
- une sortie personnelle / sortie longue ;
- sa saison de courses.

Il reste propriétaire de ses données personnelles de préparation.

## 3.2 Participant invité par une organisation

Coureur ayant reçu une invitation PLUKA liée à une course financée ou activée par l’organisation.

Il bénéficie des droits prévus par l’offre **Organizer Included** sur la course concernée.

Son onboarding doit être plus court, car les informations de course sont déjà connues.

## 3.3 Assistant / accompagnant

Personne invitée par le coureur à consulter une page privée liée à son assistance.

L’assistant n’a pas besoin de créer un compte dans le MVP.

Il accède uniquement aux informations explicitement partagées avec lui.

## 3.4 Organisation

Entité organisatrice d’un événement ou d’une course.

Ses utilisateurs peuvent avoir plusieurs rôles, à préciser dans `03_PRIVACY_RLS.md`, avec au minimum :

- Owner ;
- Admin ;
- Editor ;
- Viewer.

L’organisation gère ses informations de course et accède uniquement à des analyses participants agrégées autorisées.

## 3.5 Administrateur PLUKA

Rôle interne PLUKA permettant notamment :

- validation de données ;
- administration de la base courses ;
- gestion des sources ;
- gestion d’organisations ;
- actions de support nécessaires.

Les pouvoirs exacts sont décrits dans les règles de sécurité et d’administration.

---

# 4. Modèle conceptuel de course

La hiérarchie fonctionnelle de référence est :

**Event → Edition → Race**

Exemple conceptuel :

- Event : Wildstrubel by UTMB
- Edition : 2026
- Race : Wild 70

Une **Race** représente une épreuve précise d’une édition.

Une course possède notamment :

- nom ;
- date ;
- heure(s) de départ ;
- distance ;
- D+ / D- ;
- GPX ;
- points du parcours ;
- ravitaillements ;
- barrières horaires ;
- règles d’assistance ;
- matériel obligatoire ;
- informations de retrait dossard ;
- transports ;
- sécurité ;
- règlement ;
- sources associées.

Les données générales de course sont partagées entre les participants.

Les données personnelles suivantes appartiennent au participant :

- objectif ;
- Plan ;
- Nutrition ;
- matériel personnel ;
- sacs ;
- Assistance ;
- notes ;
- sorties ;
- retours après-course.

## 4.1 Cycle de vie d'une Race

Une Race possède un statut explicite. Les transitions ci-dessous sont les seules autorisées ;
toute autre est refusée avec `invalid_state`.

```text
draft ──► published ──► completed ──► archived
             ▲ │                          ▲
             │ ▼                          │
             cancelled ───────────────────┘
```

| Statut | Sens |
| --- | --- |
| `draft` | En préparation. Non visible publiquement. |
| `published` | Diffusée. Visible et préparable. |
| `cancelled` | Annulée par l'organisation ou par PLUKA. Reste visible. |
| `completed` | Course courue. Déclarée, jamais automatique. |
| `archived` | Sortie de la circulation courante. Réversible. |

### Qui peut faire quoi

| Transition | Autorisé |
| --- | --- |
| `draft → published` | `editor` de l'organisation gestionnaire, ou `pluka_admin` |
| `published → cancelled` | `admin` de l'organisation gestionnaire, ou `pluka_admin` |
| `cancelled → published` | `admin` de l'organisation gestionnaire, ou `pluka_admin` |
| `published → completed` | `pluka_admin` uniquement |
| `completed → archived` | `pluka_admin` uniquement |
| `cancelled → archived` | `pluka_admin` uniquement |
| `archived → completed` / `archived → cancelled` | `pluka_admin` uniquement — retour au statut antérieur à l'archivage |

Un événement sans organisation gestionnaire n'est administrable que par `pluka_admin`.

L'annulation reste possible tant que la course n'est ni `completed` ni `archived`, y compris
après la date de départ : une course peut être annulée sur place le jour J.

`completed` n'est jamais déclenché par le passage de la date. Une course non déclarée reste
`published` — l'échéance seule ne dit pas qu'elle a eu lieu.

### Effets d'une annulation

Une course annulée **reste visible** pour tous les coureurs concernés, avec une mention
« Annulée » explicite partout où elle apparaît : Ma saison, page de course, Race Pack.

Les participants sont **avertis par email** dans la transaction de l'annulation : compte
activé et participation active. Savoir si sa course a lieu relève de la sécurité : ce message
part même si le coureur a coupé ses notifications de changement officiel.

Elle n'est jamais masquée ni retirée de l'espace du coureur. Le travail de préparation
appartient au coureur, pas à l'organisation.

Les données personnelles rattachées — Plan, Nutrition, Préparation, Assistance, sacs, notes,
sorties — **restent accessibles et modifiables**. Le coureur peut continuer à les consulter,
à les exporter et à les réutiliser pour une autre course.

Aucune donnée personnelle n'est supprimée, dégradée ni verrouillée par une annulation.

Les moteurs restent utilisables sur une course annulée. PLUKA ne recalcule ni ne réinitialise
quoi que ce soit lors de la transition.

### Rétablir une course annulée

Une annulation se lève : une erreur ou une décision revue ne doit pas laisser la course
perdue. La course redevient `published`, sous les mêmes conditions qu'une publication : son
Edition et son Event sont diffusés.

Les participants sont avertis par email dans les mêmes conditions que pour l'annulation, y
compris s'ils ont coupé leurs notifications : qui a appris l'annulation doit apprendre qu'elle
est levée. Une préparation n'étant jamais touchée par l'annulation, rien n'est à recalculer et
le message le dit.

Chaque rétablissement est un fait distinct : annuler puis rétablir une seconde fois envoie un
second message. Un rejeu de l'envoi n'en produit aucun.

### Effets d'un archivage

Une course archivée sort des listes courantes et de la recherche publique. Elle reste
accessible par lien direct et dans l'espace des coureurs concernés.

L'archivage est réversible par `pluka_admin`, qui la ramène à son statut antérieur.

### Invariants

- Une Race n'est publiquement lisible que si elle est `published`, `cancelled`, `completed`
  ou `archived`, **et** que son Edition est diffusée, **et** que son Event l'est aussi.
- Une Race `draft` n'est jamais lisible publiquement, quelle que soit la chaîne au-dessus.
- Une transition non listée ci-dessus est refusée avec `invalid_state`.
- Un changement de statut est journalisé : qui, quand, depuis quel statut.

### Inscription sur une course annulée

Une course `cancelled` n'accepte aucune nouvelle participation.

Une participation existante reste pleinement fonctionnelle, y compris la réclamation d'une
invitation envoyée avant l'annulation : la participation existe déjà, et la bloquer priverait
le coureur de l'accès à sa propre préparation.

Voir `02_DATA_MODEL.md` §9.4.

---

## 4.2 Catalogue des courses (décisions du 2026-12-16)

PLUKA connaît d'avance les principales courses, avec le minimum : nom, ville, pays, mois
habituel, site officiel. Une course du catalogue n'est **pas** une fiche : elle n'a ni
édition, ni épreuve, ni information officielle, et rien ne s'y prépare.

- **Origine.** Une liste choisie à la main par l'équipe PLUKA à partir des sites officiels,
  importée depuis l'administration. Un import ajoute et ne remplace jamais une course déjà
  connue (même nom sans accents ni ponctuation, même pays).
- **Recherche.** `/recherche` ignore casse, accents, espaces et ponctuation. Elle montre
  d'abord les fiches publiées, puis les courses du catalogue qui n'ont pas encore de fiche.
- **Demande.** Le coureur qui choisit une course du catalogue la demande (« Je cours cette
  course ») ; il peut aussi signaler une course absente (« Ma course n'est pas sur PLUKA » :
  nom, site et mois facultatifs). La demande lui appartient : lui seul la voit.
- **Attente.** La course apparaît dans Ma saison, section « En préparation » : « PLUKA prépare
  la fiche ». Le profil trailer reste disponible ; le Plan s'ouvre quand la fiche est publiée,
  après la chaîne de validation humaine habituelle (`engines/SOURCES_EXTRACTION.md`). Aucun
  délai n'est promis pendant la bêta.
- **Plafond.** Dix demandes nouvelles par compte et par 24 heures (confirmé le 2026-12-16).
  Redemander une course déjà demandée ne compte pas.
- **File de l'administration (0167).** Événements › « Courses demandées » regroupe les demandes
  par course (même entrée du catalogue, ou même nom saisi sans accents ni ponctuation) et
  n'affiche qu'un nombre de demandes, jamais un coureur. L'équipe prépare la fiche par la
  chaîne habituelle, la publie, puis rattache la course à cette fiche publiée : les demandes
  passent « Fiche publiée » et chaque coureur reçoit un e-mail « Ta course est sur PLUKA »,
  avec un lien vers la recherche. Un refus ne déclenche aucun e-mail ; Ma saison l'affiche (confirmé le 2026-12-16).
- **Découverte assistée.** Pour une course demandée qui a un site officiel, l'IA propose
  l'édition à venir et ses épreuves, chaque valeur avec sa phrase source ; l'équipe relit,
  corrige, puis crée la fiche en brouillon. Rien n'est créé ni publié par l'IA.
- **Fiche à valider (2026-12-16).** Chaque course demandée a dans la file une fiche à
  valider, préremplie sans IA (nom, lieu, pays, mois, site) et enrichie par la proposition
  quand elle existe ; l'équipe complète l'édition et les épreuves sur cette fiche, et un seul
  geste crée l'événement en brouillon, sans rien ressaisir.
  Règles : `engines/SOURCES_EXTRACTION.md` §11.2.

Voir `02_DATA_MODEL.md` §6.10 et `03_PRIVACY_RLS.md` §18.

---

# 5. Navigation B2C

## 5.1 Navigation globale

L’espace personnel annuel contient :

- **Accueil**
- **Ma saison**
- **Sorties**
- **Bibliothèque**
- **Communauté**
- **Demander à PLUKA** comme action transversale, et non comme simple chatbot isolé.

## 5.2 Navigation dans une course

Le contexte d’une course contient quatre espaces principaux :

- **Plan**
- **Préparation**
- **Assistance**
- **Course**

### Nutrition

La Nutrition est une **couche du Plan** avec un flow dédié. Elle ne doit pas devenir un onglet principal concurrent du Plan.

### Conditions

Les Conditions de course sont une **sous-vue du Plan**, accessibles à partir de J-14 lorsque les droits le permettent.

Il ne doit pas exister un cinquième onglet principal « Météo ».

---

# 6. Modèle commercial et entitlements

Les détails exhaustifs sont maintenus dans `04_ENTITLEMENTS.md`.

## 6.1 PLUKA Free — 0 €

Objectif : **comprendre et commencer à préparer**.

Le Free doit être réellement utile, pas un aperçu artificiellement flouté.

Il comprend au minimum :

- informations de course ;
- sources consultables ;
- alertes officielles de l’organisation ;
- matériel obligatoire ;
- profil altimétrique ;
- **Plan initial consultable** ;
- temps de passage initiaux ;
- barrières et marges correspondantes lorsque disponibles.

Le Free ne donne pas accès à l’exécution avancée complète : édition avancée du Plan, Nutrition complète, sacs, Assistance complète, Conditions personnalisées, sorties premium, etc.

## 6.2 Race Pass — 14,90 € / course

Objectif : **préparer cette course jusqu’au bout**.

Le Race Pass débloque sur une course :

- Plan complet et éditable ;
- recalculs ;
- Nutrition ;
- Préparation ;
- matériel personnel ;
- sacs ;
- TODO ;
- Assistance ;
- Conditions point par point à partir de J-14 ;
- après-course ;
- exports / Race Pack lorsque disponibles dans le MVP technique ;
- jusqu’à **2 sorties de préparation liées à cette course**.

Les deux sorties liées peuvent utiliser le moteur Nutrition et les Conditions lorsque leur date est à J-14 ou moins et que les prérequis sont renseignés.

Un tarif early bird existe pour un achat proche de l’inscription (§6.5).

## 6.3 PLUKA+ — 44,90 € / an

Facturation annuelle, pas d’abonnement mensuel dans la V1.

Objectif : **préparer toute sa saison**.

PLUKA+ comprend :

- toutes les courses ;
- toutes les fonctions Race Pass ;
- sorties personnelles illimitées ;
- Conditions sur les courses et sorties éligibles ;
- stratégies réutilisables ;
- bibliothèque de produits / matériel / modèles ;
- historique et mémoire de saison.

## 6.4 Organizer Included

Une organisation peut financer ou inclure PLUKA pour une course.

Sur cette course, le participant bénéficie d’un niveau fonctionnel équivalent au Race Pass, incluant :

- préparation complète ;
- Conditions à partir de J-14 ;
- jusqu’à 2 sorties liées.

Ce droit ne donne pas accès aux sorties personnelles illimitées non liées. Celles-ci restent un avantage PLUKA+.

Le participant invité ne doit pas voir de pricing dans son onboarding pour les fonctionnalités financées par l’organisation.

## 6.5 Race Pass early bird et vente via l’organisateur

### 6.5.1 Un seul produit

Le Race Pass early bird n’est pas une offre distincte. Il donne exactement les mêmes droits que le Race Pass ; seul le prix change selon le moment de l’achat.

Règle de cohérence :

> **Un même moment d’achat donne le même prix, quel que soit le canal.**

Le canal (app, lien organisateur, option dans le formulaire d’inscription) change uniquement l’attribution de la vente et la rémunération éventuelle de l’organisation, jamais le prix payé par le coureur.

### 6.5.2 Tarif early bird — 9,90 € / course

Prix de référence après la phase de test.

Le Race Pass est vendu au tarif early bird si les deux conditions sont réunies :

1. l’achat a lieu **dans les 15 jours suivant la date d’inscription** à la course ;
2. l’achat a lieu **au moins 60 jours avant la date de la course**.

Sinon, le Race Pass est vendu au tarif standard de 14,90 €.

Les 15 jours se comptent en jours civils, dans le fuseau de la course, et le dernier compte en entier : inscrit le 1er mars, le tarif tient jusqu’au 16 mars inclus.

La seconde condition limite l’effet d’aubaine lorsque la date d’inscription est seulement déclarée par le coureur : l’early bird récompense un engagement précoce, pas un achat de dernière minute.

L’UI affiche la date de fin du tarif early bird de façon factuelle, par exemple :

> Tarif inscrit jusqu’au 14 mars

Pas de compte à rebours ni de fausse urgence.

### 6.5.3 Date d’inscription de référence

Deux origines possibles :

- **vérifiée** : date issue d’un import organisateur (liste participants) ou d’un export de plateforme d’inscription transmis par l’organisation ;
- **déclarative** : à défaut, date de création de la participation dans PLUKA.

Une date vérifiée prévaut toujours sur une date déclarative.

L’éligibilité est calculée côté serveur. Le client ne fournit jamais la date utilisée pour le calcul.

### 6.5.4 Canal A — Lien organisateur (canal par défaut)

Flow :

**Inscription sur la plateforme de l’organisation → email / page de confirmation contenant un lien PLUKA avec le code de l’organisation → achat du Race Pass dans PLUKA**

- l’organisation n’a rien à intégrer techniquement : elle ajoute un texte et un lien à sa confirmation d’inscription ;
- le paiement est encaissé par PLUKA ;
- la vente est attribuée à l’organisation via son code ;
- l’organisation perçoit une commission sur les ventes attribuées (référence : **20 % du montant encaissé**, paramétrable par contrat), reversée périodiquement.

C’est le canal proposé par défaut à toutes les organisations.

### 6.5.5 Canal B — Option dans le formulaire d’inscription (sur demande de l’organisation)

Flow :

**Option « Prépa PLUKA » cochée à l’inscription → encaissement par l’organisation → export des acheteurs → import dans PLUKA → Race Pass accordé → invitation du coureur**

- l’option est proposée au tarif early bird (9,90 €), puisque l’achat a lieu au moment de l’inscription ;
- l’organisation encaisse et transmet l’export des acheteurs ;
- PLUKA facture l’organisation au **prix de cession** par Race Pass (référence : **7,50 € HT**, paramétrable par contrat) ; la différence constitue la rémunération de l’organisation ;
- le coureur reçoit une invitation ; son onboarding suit le flow invitation (§7.3) sans pricing, puisque le Race Pass est déjà payé ;
- le délai d’activation dépend de la fréquence des exports ; l’organisation en informe le coureur.

Un Race Pass vendu par ce canal reste un **Race Pass payé par le coureur**. Il ne doit pas être confondu avec **Organizer Included**, qui est financé par l’organisation pour ses participants.

### 6.5.6 Prix et TVA

Les prix B2C sont exprimés TTC.

Les montants facturés aux organisations (prix de cession, commissions) sont exprimés HT.

### 6.5.7 Hors périmètre V1

- intégration API ou webhook avec une plateforme d’inscription (envisagée plus tard, avec une seule plateforme) ;
- PLUKA ne devient pas une plateforme d’inscription (§2).

### 6.5.8 Points ouverts

- commission du canal A sur les ventes attribuées au tarif standard (après la fenêtre early bird) : à décider ;
- fréquence et seuil de reversement des commissions, modalités de facturation : contrat organisateur.

## 6.6 Philosophie du paywall

Règle de référence :

> **PLUKA ne fait pas payer l’accès à l’information de course. PLUKA fait payer sa transformation en préparation personnelle avancée.**

Conséquences :

- pas de grandes zones volontairement floutées ;
- paywalls contextuels au moment d’une action premium ;
- les alertes officielles de sécurité restent accessibles au Free ;
- l’information officielle ne doit jamais être retenue derrière un paywall.

---

# 7. Onboarding coureur

## 7.1 Nouveau coureur

Flow cible :

**Recherche / sélection course → fiche course → Profil trailer → Objectif → cadrage / aperçu → création compte / offre → Plan**

Le produit doit montrer de la valeur avant de demander une configuration lourde.

## 7.2 Profil trailer existant

Si le profil existe déjà :

**Course → confirmer / ajuster profil → Objectif → Plan**

Éviter de reposer systématiquement toutes les questions.

## 7.3 Invitation organisateur

Flow cible :

**Invitation → vérifier les informations préremplies → choisir l’objectif → générer le Plan**

Ne pas demander l’Assistance dans cet onboarding.

L’Assistance sera configurée plus tard depuis son module.

Ce flow s’applique aussi au coureur ayant acheté le Race Pass via l’option d’inscription de l’organisation (§6.5.5).

---

# 8. Profil trailer

Le Profil trailer sert à comprendre suffisamment le niveau et l’expérience du coureur pour contextualiser sa préparation, sans devenir un diagnostic physiologique.

Il est **persistant entre les courses**.

## 8.1 Informations principales

Le profil peut demander :

- effort récent représentatif : course ou sortie longue ;
- distance ;
- D+ ;
- durée ;
- date facultative ;
- à défaut, repère d’allure trail ;
- volume moyen km / semaine ;
- D+ moyen / semaine ;
- appréciation compacte de l’aisance en montée / descente ;
- expérience longue distance via quelques choix simples.

L’ensemble doit pouvoir être rempli rapidement, idéalement en moins de 45 secondes à 2 écrans environ dans le flow principal.

## 8.2 Informations exclues du cœur V1

Ne pas demander par défaut :

- VO2max ;
- VMA ;
- zones cardiaques ;
- historique détaillé d’entraînement ;
- puissance ;
- charge d’entraînement.

## 8.3 ITRA / UTMB

Un enrichissement ITRA ou UTMB peut être utilisé plus tard comme signal complémentaire lorsqu’il existe une méthode contractuellement et techniquement fiable.

Il ne doit pas être nécessaire pour utiliser PLUKA.

---

# 9. Objectif et Repère PLUKA

## 9.1 Objectif utilisateur

Le coureur choisit l’objectif qu’il veut préparer, en HH:MM.

Le produit peut proposer des raccourcis de saisie, mais ne doit pas faire croire qu’un chrono précis est automatiquement recommandé sans données suffisantes.

L’objectif reste **la décision du coureur**.

Décision du 2026-12-03 : sous le champ objectif — écran Objectif, création du Plan, réglages du Plan —, PLUKA relit l'objectif saisi sur la distance et le D+ officiels de l'épreuve, comme la durée visée d'une sortie (§19.1) : allure moyenne (min/km), vitesse moyenne (km/h) et, avec le D+, distance et allure à l'effort (km-effort = km + D+ / 100, `engines/REPERE_PLUKA.md` §3.1). Moyennes sur l'objectif, arrêts compris ; une lecture de ce que le coureur tape, ni une recommandation ni une valeur stockée. Tant que la saisie n'est pas un objectif HH:MM, rien n'est affiché ; sans D+ officiel, pas d'allure à l'effort.

## 9.2 Repère PLUKA

Le Repère PLUKA est une information secondaire et indicative.

Il peut apparaître sur l’écran Objectif sous forme de plage, par exemple :

> Repère PLUKA : 12h45–14h15

Il ne doit jamais être présenté comme :

- une prédiction exacte ;
- une garantie de performance ;
- un objectif imposé.

Le flow ne doit pas contenir un écran autonome obligatoire « Repère PLUKA ».

### Statut du moteur

Le moteur de Repère n’est **pas considéré comme spécifié / calibré par le prototype**.

Tant qu’une spec séparée et une validation appropriée n’existent pas, la production doit :

- soit le placer derrière un feature flag ;
- soit le masquer ;
- soit utiliser uniquement une implémentation explicitement approuvée.

Ne pas transcrire en production une formule de démonstration présente dans le prototype.

**Spécification V0 (2026-11-09) :** `engines/REPERE_PLUKA.md`. Le coureur ouvre « Estime-le pour moi » sous le champ objectif et donne une sortie récente (distance, D+, temps), ou à défaut son allure trail habituelle. PLUKA affiche une plage, et « Partir de ce repère » remplit le champ avec son milieu, à ajuster ; rien n'est appliqué sans le coureur. Ni chrono route, ni indice ITRA/UTMB. Bêta non calibrée, derrière le flag `repere_pluka` : allumé pour les testeurs, coupé en production.

---

# 10. Accueil coureur

L’Accueil est un **dashboard d’action**, pas un tableau de statistiques sportives.

Il doit prioriser :

- prochaine course ;
- objectif actuel ;
- arrivée estimée selon le Plan ;
- marge de barrière la plus serrée ;
- état de préparation ;
- tâches urgentes ;
- prochaine sortie liée ;
- changements officiels récents ;
- Conditions uniquement à partir de J-14.

Le coureur doit comprendre rapidement :

> « Qu’est-ce qui mérite mon attention maintenant ? »

Les actions doivent être contextualisées, par exemple :

- compléter matériel obligatoire ;
- vérifier une information officielle ;
- finaliser Nutrition ;
- préparer un sac ;
- consulter une modification ;
- vérifier les Conditions lorsque la fenêtre J-14 est ouverte.

**Préparation sur l'Accueil (décisions du 2026-11-17).** La bannière porte trois jauges : le matériel obligatoire prêt, les sacs prêts, « Mes tâches » terminées. Une barre fine et un chiffre, sans donut. « À faire maintenant » en est la liste d'action. Elle suit un ordre fixe, sans étiquette de priorité, et chaque ligne dit sa raison : d'abord les tâches en retard ou du jour, puis le matériel obligatoire manquant (une seule ligne), les sacs qui ne sont pas prêts, les tâches datées à venir, et enfin les tâches sans date. Elle ne reprend que « Mes tâches », jamais une suggestion que le coureur n'a pas ajoutée. L'Accueil en montre cinq au plus (« 5 sur N ») ; le reste est dans Préparation. Tout s'y lit sans Race Pass. Les autres actions de la liste ci-dessus (Nutrition, Conditions) y entreront avec leurs fonctionnalités.

**Changements officiels sur l'Accueil (décision du 2026-12-12, migration 0149).** Tant qu'un changement officiel qui concerne la course n'a pas été consulté, « À faire maintenant » ouvre sur une ligne unique, « Consulter une modification officielle », avant les tâches en retard : une information de l'organisation passe avant une tâche personnelle. Elle mène à la section « Changements officiels » de La course, qui montre pour chaque changement la catégorie, la valeur d'avant, celle d'après et le jour de publication. Le coureur la referme par « J'ai pris connaissance » ; c'est ce geste, jamais un simple affichage, qui compte comme consultation (§35). Rien n'est modifié à sa place (§17.4), et tout se lit sans Race Pass.

---

# 11. Ma saison

Ma saison fournit une vue annuelle des courses du coureur.

États possibles :

- À préparer
- En préparation
- Prête
- Terminée
- DNS
- DNF

L’objectif n’est pas de créer un calendrier d’entraînement.

Ma saison sert à :

- visualiser les courses passées et futures ;
- reprendre une préparation ;
- accéder à l’historique ;
- capitaliser sur les stratégies et retours antérieurs.

**Décisions du 2026-12-04 (0127).**

- *Saisons* : une section par année civile de départ, la plus récente en haut, avec ses chiffres (courses, terminées, en préparation, à préparer) ; dans une année, les courses par date.
- *État* : une course close affiche Terminée, DNF ou DNS (statut du bilan, §23). Une course active affiche « Prête » si le coureur l'a déclaré (« Ma préparation est prête » / « Pas encore prête », proposé avec un Plan, avant le jour du départ), sinon « En préparation » avec un Plan, sinon « À préparer ». PLUKA ne décide pas qu'un coureur est prêt.
- *Reprendre* : Démarrer la préparation (sans Plan), Continuer ma préparation, Faire mon bilan (le jour venu), Voir mon bilan (course close).
- *Accès* : la liste, l'état et le résultat sont pour tous (`season.read`). La mémoire — sous une course passée, ce que le coureur changerait (à défaut, ce qu'il referait) et les cibles de sa stratégie Nutrition — est PLUKA+ (`season.memory`) ; sans PLUKA+, une ligne verrouillée là où un bilan existe. La note privée n'y apparaît jamais.
- *Réutiliser cette stratégie* : sous une course passée dont la mémoire montre une stratégie Nutrition, ce bouton la garde dans « Mes stratégies » puis ouvre le choix de la course où l'appliquer (§20).

---

# 12. Plan de course

Le Plan est la **feature signature** de PLUKA.

La spec détaillée du moteur est dans `engines/PLAN_ENGINE.md`.

## 12.1 Principe

Le coureur donne un objectif de durée.

PLUKA construit une répartition cohérente sur le parcours à partir notamment de :

- GPX ;
- distance ;
- D+ / D- ;
- pentes ;
- caractéristiques de sections ;
- ravitaillements ;
- barrières ;
- arrêts ;
- paramètres utilisateurs disponibles.

Le moteur Plan doit être **déterministe et testable**. Aucun LLM ne doit calculer le pacing.

## 12.2 Informations affichées

Le Plan affiche notamment :

- profil altimétrique ;
- segments ;
- waypoints ;
- distance ;
- altitude ;
- durées de section ;
- ETA ;
- arrêts ;
- barrières ;
- marges ;
- arrivée estimée ;
- points Assistance lorsqu’ils existent.

## 12.3 Édition premium

Un utilisateur éligible peut notamment :

- modifier l’objectif ;
- modifier une durée de section ;
- modifier un arrêt ;
- fixer une heure de passage ;
- verrouiller des contraintes ;
- demander un recalcul ;
- choisir de rééquilibrer le Plan ou conserver une nouvelle arrivée selon le cas défini par le moteur.

Les contraintes explicites doivent être respectées.

## 12.4 Comportement

Une modification doit recalculer les éléments dépendants de façon cohérente.

Les ETA doivent rester temporellement cohérentes.

Les marges barrières sont recalculées.

Les autres modules dépendants du Plan, notamment Conditions, Nutrition et Assistance, doivent utiliser les nouvelles ETA lorsque nécessaire.

## 12.5 Interdits

PLUKA ne doit pas :

- prétendre que le Plan est une prédiction physiologique parfaite ;
- changer automatiquement l’objectif à cause de la météo ;
- utiliser un LLM pour calculer les horaires ;
- masquer les hypothèses nécessaires à l’utilisateur.

---

# 13. Nutrition

La Nutrition est une couche du Plan.

La spec détaillée est dans `engines/NUTRITION_ENGINE.md`.

## 13.1 Principe

PLUKA aide le coureur à transformer des objectifs de consommation en stratégie concrète sur le parcours.

Dimensions principales :

- glucides (g/h) ;
- hydratation (ml/h) ;
- sodium (mg/h) ;
- caféine totale et répartition temporelle.

Le produit doit parler de **base appropriée à ajuster**, pas d’« optimum » médical ou nutritionnel.

## 13.2 Produits

Le coureur choisit les produits qu’il souhaite utiliser avant génération avancée de la stratégie.

Un produit peut contribuer à plusieurs dimensions :

- glucides ;
- eau / liquide ;
- sodium ;
- caféine.

La boisson énergétique doit notamment être comptabilisée correctement sans double comptage entre hydratation et apports nutritionnels.

## 13.3 Placement

PLUKA peut proposer un placement intelligent des prises.

Le coureur peut ajuster chaque prise.

Une vue avancée par intervalle peut exister sans être nécessaire dans le flow simple.

## 13.4 Ravitaillements

Les ravitaillements officiels peuvent préremplir les possibilités disponibles lorsqu’une information fiable existe.

Sinon l’utilisateur peut ajouter manuellement des éléments.

Le produit doit distinguer :

- À consommer ici
- À remplir
- À emporter

Les aliments génériques de ravitaillement peuvent être représentés avec portions estimées si cette estimation est clairement indiquée.

**Contenu des ravitos (décision produit du 2026-11-19).** L'organisation (dans /org) et l'équipe PLUKA (dans l'admin) disent ce que propose chaque point. Le coureur le voit dans la Course et dans sa Nutrition ; sans contenu annoncé, il peut noter ce qu'il y trouvera, sous son nom, jamais comme officiel. Une boisson d'effort annoncée peut remplacer la sienne à ce point, sans dose à préparer ni à emporter. Les aliments sont affichés, pas comptés (NUTRITION_ENGINE §32).

## 13.5 Préparation de course

La Nutrition doit produire une vue « À préparer pour cette course » comprenant des quantités utiles.

Une marge de réserve peut être définie :

- aucune ;
- +10 % ;
- personnalisée.

La réserve ne doit pas être comptée comme consommée automatiquement.

**Réserve et répartition (décision produit du 2026-11-19).** La vue est le 4e onglet de la Nutrition. La réserve se choisit parmi aucune, +10 %, +20 % ou un pourcentage libre, et part avec le coureur. Ce qui sert après un ravitaillement vient de ce point : l'Assistance s'il y a un rendez-vous, le drop bag s'il existe, sinon c'est porté depuis le départ. Le coureur peut choisir point par point. Les sacs et « À me donner » affichent ces produits, calculés depuis la stratégie (NUTRITION_ENGINE §52).

## 13.6 Sous-couverture

Si la stratégie ne couvre pas les objectifs déclarés :

- afficher un avertissement ;
- proposer une correction ;
- ne jamais modifier silencieusement la stratégie.

## 13.7 Conditions

Les périodes Chaud / Froid / Nuit peuvent influencer la stratégie selon les règles du moteur.

Les conditions météo détectées à partir de J-14 ne peuvent produire qu’une **proposition explicite**, avec :

- période concernée ;
- avant ;
- proposition ;
- impact total ;
- choix Appliquer / Conserver.

Une période météo doit avoir une vraie fin : elle ne doit pas s’étendre jusqu’à l’arrivée si la condition n’y existe plus.

La nuit peut notamment servir à la répartition temporelle de la caféine sans imposer automatiquement un changement de g/h.

**Temps chaud, froid, nuit (décisions produit du 2026-11-24).** Dans « Conditions particulières » de ses objectifs, le coureur active Temps chaud, Temps froid ou Nuit, et pose ses plages en temps écoulé depuis le départ ; l'heure à l'horloge s'affiche une fois la plage enregistrée. Chaud et Froid ont leurs cibles : PLUKA les propose à partir des objectifs du coureur (plus d'eau et de sodium au chaud, un peu moins d'eau et un peu plus de glucides au froid, NUTRITION_ENGINE §14 bis), et le coureur les modifie comme il veut. Chaud et froid ne peuvent pas se chevaucher. La Nuit ne change aucune cible. La caféine se répartit au choix : automatique, deuxième partie, période nocturne ou manuel ; le total ne change jamais. Les prises qui tombent dans une plage le disent dans « Ma stratégie ».

## 13.8 Quand le Plan change

**Décisions produit du 2026-11-23.** Chaque confirmation du Plan en crée une nouvelle version. La stratégie Nutrition se montre aussitôt recalculée sur le nouveau Plan, avec les mêmes objectifs, mais elle ne se modifie plus tant que le coureur ne l'a pas validée :

- un récapitulatif dit ce qui change pour les prises qu'il a modifiées : celles qui gardent leur place, avec leur heure avant et après quand elle bouge, et celles qui n'ont plus de place, avec leurs produits ;
- « Appliquer au nouveau Plan » reporte tout : objectifs, produits, flasques, réserve, sources, boisson du ravito et prises modifiées ;
- une prise qui n'a plus de place garde ses produits, signalée « À replacer » jusqu'à ce que le coureur la place sur une prise du nouveau Plan, ou la rende à PLUKA. Rien ne disparaît sans lui (NUTRITION_ENGINE §61 à §66, N27).

Une Nutrition désactivée sur une version antérieure garde ses réglages : la réactiver les reporte d'abord.

---

# 14. Préparation

L’espace Préparation centralise ce qu’il faut avoir, préparer et répartir avant la course.

## 14.1 Matériel officiel

Le matériel obligatoire provient d’une information de course sourcée.

Il doit être distingué visuellement de toute suggestion PLUKA.

Le coureur peut le cocher dans sa checklist.

## 14.2 Matériel personnel

Le coureur peut ajouter :

- matériel choisi ;
- accessoires ;
- éléments complémentaires.

## 14.3 Suggestions PLUKA

PLUKA peut suggérer des éléments selon :

- nuit ;
- froid ;
- chaleur ;
- conditions prévues ;
- contexte de course.

Une suggestion ne devient jamais matériel obligatoire.

Le produit doit éviter les doublons : ne pas suggérer une frontale supplémentaire si la configuration déjà présente couvre le besoin.

## 14.4 Sacs

La Préparation gère au minimum :

- départ ;
- sacs / drop bags autorisés ;
- sacs Assistance ;
- arrivée.

La Nutrition et l’Assistance peuvent alimenter les besoins de ces sacs.

**Drop bags autorisés (décision produit du 2026-11-16).** L’organisation indique, point par
point, où elle accepte un drop bag : n’importe quel point intermédiaire, jamais le départ ni
l’arrivée. Le coureur le voit dans la Course, sur la liste des points de passage, et ne peut
rattacher un drop bag qu’à l’un de ces points.

## 14.5 TODO

PLUKA peut générer des tâches de préparation et le coureur peut ajouter ses propres tâches.

**Suggestions et tâches (décision produit du 2026-11-17).** Les suggestions PLUKA se
déduisent des données de la course, jamais d’une IA, et seulement quand la donnée existe :

- « Construire ton Plan », tant qu’aucun Plan n’existe ;
- « Charger la trace sur ta montre », quand la course a une trace ;
- « Rassembler le matériel obligatoire », quand l’organisation en a publié ;
- un rappel par sac créé dans Sacs (« Préparer : … », « Préparer et déposer : … » pour un drop bag).

Comme dans le prototype, le coureur ajoute une suggestion à « Mes tâches », où elle se coche à
la main et peut être retirée (elle redevient une suggestion), ou l’écarte pour cette course
(« Réafficher » la ramène). Les suggestions n’ont pas d’échéance par défaut : aucun délai
n’est spécifié. Une fois ajoutée, le coureur peut lui donner une date ; son titre reste celui
de PLUKA.
Ses propres tâches portent un titre et une échéance facultative. L’échéance s’affiche par sa
date et son délai compté depuis aujourd’hui (« jeu. 19 nov. · dans 2 jours », « aujourd’hui »,
« en retard de 3 jours ») ; jamais en « J-x », qui dans PLUKA désigne le jour de la course. Le compte « X / Y terminées » porte sur « Mes tâches ».

---

# 15. Assistance

L’Assistance est une fonctionnalité de préparation des rendez-vous avec un accompagnant.

PLUKA ne propose pas de mise en relation communautaire avec des assistants dans la V1.

## 15.1 Activation progressive

L’Assistance n’est pas demandée dans le cœur de l’onboarding.

Lorsque l’utilisateur ouvre le module, il peut choisir :

- ajouter un assistant ;
- indiquer qu’il sera autonome ;
- décider plus tard.

## 15.2 Assistant

Informations possibles :

- prénom ;
- nom ;
- téléphone ;
- informations nécessaires au partage.

L’architecture doit pouvoir supporter plusieurs assistants même si le MVP UX commence simplement.

## 15.3 Points d’assistance

Seuls les points où l’assistance est autorisée doivent pouvoir être utilisés comme rendez-vous officiels.

**Points autorisés (décision produit du 2026-11-17).** Comme pour le drop bag, l'organisation coche « Assistance » sur les points intermédiaires où elle l'autorise, ravitaillements compris ; jamais le départ ni l'arrivée. Le coureur le voit dans la Course, et ne peut poser un rendez-vous ou un sac d'assistance qu'à l'un de ces points.

Chaque rendez-vous peut contenir :

- lieu ;
- ETA / fenêtre ;
- accès ;
- parking si connu ;
- instructions ;
- sacs ;
- besoins Nutrition ;
- prochain rendez-vous.

**Écran coureur (décisions du 2026-11-17).** L'écran commence par le choix « Avec assistance / Autonome / Je verrai plus tard », gratuit. Ajouter une personne vaut « avec assistance ». Chaque personne a :

- un prénom, et facultativement un nom et un téléphone ;
- ses rendez-vous, aux points où l'assistance est autorisée ;
- pour chaque rendez-vous, le passage estimé et sa fenêtre de planification, lus dans le Plan ;
- « À me donner » et des consignes libres.

Repasser en « Autonome » ne supprime personne. Personnes et rendez-vous demandent le Race Pass. Les besoins Nutrition et le contenu du sac d'assistance n'y sont pas encore repris ; le lien privé et le contact d'urgence font l'objet de tranches suivantes.

## 15.4 Lien privé

Le coureur peut partager une page privée sans compte avec son assistant.

La page doit être mobile-first et centrée sur :

- prochain rendez-vous ;
- heure / fenêtre ;
- accès ;
- ce qu’il faut apporter ;
- Conditions compactes si disponibles.

Pas de live tracking dans le MVP.

**Mise en œuvre (migration 0100, décisions du 2026-11-17).**
- **Un lien par personne.** Il s'affiche en clair une seule fois, au moment de sa création, puisque PLUKA n'en garde que l'empreinte. S'il est perdu, « Nouveau lien » en crée un autre et éteint l'ancien.
- **Droits.** Créer un lien demande le Race Pass. Le révoquer reste toujours possible.
- **Durée.** Le lien est valable jusqu'à 3 jours après la course : le plus tard du départ, de l'arrivée prévue au Plan et de la dernière barrière. Cette fin est recalculée à chaque ouverture, donc elle suit la course si elle bouge.
- **Contenu de la page.** Le prochain rendez-vous (le premier dont la fenêtre n'est pas passée), son passage estimé et sa fenêtre, le lieu, ce qu'il faut apporter, les consignes, puis les rendez-vous suivants, et la date de mise à jour du Plan. Elle n'affiche ni l'objectif, ni le Plan complet, ni la Nutrition, ni le téléphone de quiconque.
- **Pas encore repris.** Les Conditions compactes et l'accès / parking côté organisation.

## 15.5 Contact d’urgence

Un contact d’urgence éventuel est distinct du rôle d’assistant et nécessite un consentement explicite.

**Mise en œuvre (migration 0101, décisions du 2026-11-17).** Le contact d'urgence est gratuit, avec un seul contact par course. Il se renseigne en bas de l'écran Assistance, même en autonomie : prénom, nom facultatif, téléphone, lien avec le coureur.

- **Accord de la personne** : une case obligatoire, « Cette personne est d'accord pour être mon contact d'urgence ».
- **Partage avec l'organisation** : une seconde case, facultative, autorise l'organisation de la course à le consulter en cas d'urgence liée à la course. Seuls le propriétaire et les admins peuvent le consulter, sur un clic depuis la liste des participants, et chaque consultation est journalisée. Le cadre complet est décrit dans 03_PRIVACY_RLS §48.

---

# 16. Course — informations de référence

L’espace Course contient la connaissance structurée de l’épreuve.

Il peut couvrir notamment :

- général ;
- départ ;
- retrait dossard ;
- parcours ;
- GPX ;
- ravitaillements ;
- barrières ;
- matériel ;
- assistance ;
- sacs ;
- transports ;
- sécurité ;
- abandon ;
- règlement ;
- contacts.

Chaque information importante doit pouvoir exposer sa provenance.

---

# 17. Sources, confiance et publication

La spec détaillée est dans `engines/SOURCES_EXTRACTION.md`.

## 17.1 Niveaux de confiance

Trois niveaux fonctionnels principaux :

### Officielle

Information publiée ou explicitement validée par une organisation autorisée dans PLUKA.

### Validée PLUKA

Information vérifiée par PLUKA à partir d’une ou plusieurs sources identifiées.

### Communautaire

Information, conseil ou expérience fournie par un participant / membre de la communauté.

Le produit doit éviter de donner à une donnée communautaire le même poids qu’à une décision officielle.

## 17.2 Sources

Une source peut être notamment :

- URL ;
- PDF ;
- GPX ;
- page ;
- extrait ;
- snapshot ;
- article.

La provenance exacte doit être conservée.

## 17.3 Versioning

Une information publiée ne doit pas être silencieusement remplacée par une extraction plus récente.

Le système doit supporter :

- information stable ;
- versions immuables ;
- sources associées ;
- version courante ;
- dépendances des Plans lorsque nécessaire.

## 17.4 Changements critiques

Lorsqu’une information importante change :

- identifier ce qui peut être affecté ;
- signaler les Plans / préparations potentiellement concernés ;
- ne pas muter silencieusement les données personnelles ;
- afficher l’information officielle aux personnes concernées.

---

# 18. Conditions de course

La spec détaillée est dans `engines/WEATHER_CONDITIONS.md`.

## 18.1 Positionnement

PLUKA ne montre pas simplement la météo d’une ville.

PLUKA montre :

> **les conditions que le coureur devrait rencontrer là où il devrait être, au moment où il devrait y être selon son Plan.**

## 18.2 Fenêtre temporelle

Règle absolue :

- avant J-14 : aucune prévision PLUKA ;
- J-14 à J-8 : prévision lointaine · à confirmer ;
- J-7 à J-4 : prévision intermédiaire ;
- J-3 à J-1 : prévision rapprochée ;
- jour J : dernière actualisation / information la plus récente disponible.

Aucun faux pourcentage de confiance.

Une décision officielle de l’organisation reste accessible même avant J-14 si elle existe, car elle n’est pas une prévision PLUKA.

## 18.3 Données par point

Pour chaque point météo pertinent :

- position ;
- latitude / longitude ;
- altitude du parcours ;
- date/heure locale prévue de passage ;
- température ;
- température ressentie ;
- précipitations pertinentes ;
- vent ;
- rafales ;
- direction si utile ;
- date de mise à jour.

Le `plannedDatetime` doit être une vraie date/heure localisée et supporter les courses dépassant minuit.

## 18.4 Granularité

« Point par point » signifie :

- points significatifs du Plan ;
- ravitos ;
- cols / sommets ;
- Assistance ;
- points ajoutés ;
- points météo virtuels lorsque la distance entre deux repères est trop importante.

Ne pas afficher une météo pour chaque point GPS du GPX.

Les points virtuels doivent avoir des identifiants uniques et être situés sur le parcours.

## 18.5 Recalage

Si le Plan change :

- les ETA changent ;
- les Conditions sont recalées sur les nouvelles heures ;
- les impacts dépendants sont recalculés.

Le fournisseur météo n’est pas « recalculé » ; PLUKA remappe les prévisions disponibles à la nouvelle temporalité.

## 18.6 Impacts

Les Conditions peuvent produire des propositions dans :

- Nutrition ;
- Préparation / matériel ;
- Assistance ;
- Accueil ;
- mode Jour J ;
- Demander à PLUKA.

Aucune proposition ne doit modifier silencieusement le pacing ou la stratégie.

## 18.7 Décision officielle

Une décision organisation du type :

- kit froid ;
- kit chaud ;
- modification parcours ;
- alerte sécurité ;

est toujours hiérarchiquement supérieure à la prévision PLUKA.

Elle est accessible aux utilisateurs Free.

---

# 19. Sorties personnelles

Une sortie personnelle est un objet distinct d’une course officielle.

Elle représente une sortie longue, reconnaissance ou test de stratégie.

## 19.1 Création

Flow simple :

- nom ;
- GPX ;
- distance / D+ / D- extraits ;
- durée prévue ;
- date facultative ;
- heure de départ facultative ;
- conditions manuelles chaud / froid / nuit si besoin.

Le produit peut analyser le profil de la trace.

Décision du 2026-12-03 : dès que la trace et la durée prévue sont connues, PLUKA les relit en allure moyenne (min/km) et vitesse moyenne (km/h), et, avec le D+, en distance et allure à l'effort (km-effort = km + D+ / 100, la convention de `engines/REPERE_PLUKA.md` §3.1). À la création, à la modification et dans la vue d'ensemble. Moyennes sur la durée prévue, arrêts compris ; une lecture, ni saisie ni stockée. Sans trace ou sans durée, rien n'est affiché ; sans D+, pas d'allure à l'effort.

## 19.2 Points

L’utilisateur peut ajouter des points simples :

- eau ;
- ravito ;
- autre.

**PaceNotes (décision produit du 2026-12-03).** L'allure kilomètre par kilomètre, l'équivalent du PacePro de Garmin ou de la Pace Strategy de COROS. Pour chaque kilomètre : le relief, l'allure en mouvement, le temps écoulé à sa fin, l'heure quand le départ est fixé, et les points du coureur qui y tombent. Ce n'est pas un nouveau calcul : le Plan, déjà réparti sur le relief, est relu par tranche d'un kilomètre (`engines/PLAN_ENGINE.md` §64.1), et la fin d'un kilomètre qui tombe sur un point en a l'heure, à la seconde. Calculées à la lecture, jamais stockées.

- Où : dans le Plan, sans nouvel onglet. Celui de la sortie, sous les heures de passage ; celui de la course, sous la frise des passages et la Nutrition. Sur une course, les points nommés sont ceux du parcours ; un arrêt prévu compte dans le kilomètre où le coureur repart, dans le temps écoulé, jamais dans l'allure. Quand le parcours a changé depuis le calcul du Plan, les PaceNotes attendent sa mise à jour.
- Vers la montre, première version : un tableau, et un bracelet à imprimer, en bandes à découper, que le coureur garde sur lui ou recopie dans sa montre. Aucun fichier pour la montre : ni Garmin, ni COROS, ni Suunto ne documentent l'import d'un plan d'allure fait ailleurs.
- Droits : ceux du Plan qui les porte. Sur une sortie, lisibles avec elle. Sur une course, ceux de `plan.edit` (Race Pass, accès offert par l'organisation, PLUKA+) ; Free voit le premier kilomètre en aperçu (04_ENTITLEMENTS §42.2).

## 19.3 Nutrition

Les sorties éligibles utilisent le même moteur Nutrition dans une interface plus légère.

Décision du 2026-12-03 (migration 0121) :

- **Contenu**, comme le prototype : les cibles du coureur, les « Moments nutrition » le long de la sortie (heure ou temps écoulé, km, produits, et ce qu'il faut faire de chaque flasque au départ et aux points d'eau ou ravitos de la sortie), et « À emporter » (produits, doses de boisson, flasques et poche). Sous les moments, « Ce que prévoit ta stratégie » donne, comme pour une course, ce que les produits placés font réellement consommer, en moyenne par heure et au total, à comparer aux cibles. Réglages : glucides, hydratation, sodium, caféine, produits de « Mes produits nutrition », flasques et poche. Placement intelligent, sans choix de densité ni d'intervalle ; pas de prise modifiable à la main, pas de réserve, pas de sacs.
- **Point de départ** : une sortie liée à une course qui a une stratégie en reprend les cibles, les produits et les contenants au premier réglage, pour être ajustés. La course n'est jamais modifiée (NUTRITION_ENGINE §70). Sinon, les mêmes valeurs par défaut qu'une course.
- **Droits** : la Nutrition se lit avec la sortie ; la régler demande le droit de modifier la sortie (`outing.edit` : Race Pass ou accès offert sur les deux sorties liées incluses avec la course, PLUKA+ sur toutes ; 04_ENTITLEMENTS, « `outing.edit` suit `outing.create_linked` »). Un droit échu laisse la stratégie lisible, sans réglage ; la désactiver reste toujours possible.
- **Conditions** : pas dans cette version. Les cibles s'appliquent sur toute la sortie ; les cases chaud, froid et nuit de la sortie restent indicatives.

## 19.3 bis Matériel

Décision du 2026-12-03 (migration 0123) :

- **Contenu**, comme le matériel personnel d'une course (§14) : une checklist de pièces à cocher « prêtes », avec le nombre de pièces prêtes ; ajouter une pièce par son nom (avec PLUKA+, elle rejoint aussi « Mon matériel » si le coureur laisse cochée « Garder dans mon matériel », cochée par défaut) ; « Depuis mon matériel » ajoute une pièce, ou toutes, d'un clic ; retirer une pièce. Une sortie ne porte pas deux fois la même pièce. Pas de modèles de matériel dans cette version : le prototype en montre, la Bibliothèque ne les a pas encore.
- **Sortie liée** : un bouton « Reprendre le matériel de ma course » copie, d'un geste, le matériel de la course — celui de l'organisation et celui du coureur — dans la sortie, décoché, sans les pièces déjà présentes. La course n'est jamais modifiée (§19.5). Rien n'est copié sans ce geste.
- **Droits** : ceux de la Nutrition de la sortie. Le matériel se lit avec la sortie ; ajouter, cocher et retirer demandent le droit de modifier la sortie (`outing.edit` : Race Pass ou accès offert sur les deux sorties liées incluses avec la course, PLUKA+ sur toutes). Un droit échu laisse la liste lisible, et l'écran dit ce qui l'ouvre.

## 19.4 Conditions

Les Conditions sont disponibles uniquement si :

- l’utilisateur y a droit ;
- une date est définie ;
- la sortie est à J-14 ou moins ;
- une heure de départ est définie ;
- la trace et une durée permettent de calculer les heures de passage.

Sinon PLUKA demande l’information manquante ou indique la date d’ouverture de la fenêtre.

Décision du 2026-12-03 (migration 0124) :

- **Emplacement**, comme le prototype : un bloc « Conditions » dans la Vue d'ensemble de la sortie, sans onglet. En tête, les horaires de la sortie, la température mini → maxi, la pluie (la probabilité la plus haute, sans seuil) et les rafales les plus fortes ; « Voir sur le parcours » déplie chaque point : heure de passage, ciel, température, ressenti, pluie, vent. La source et l'heure de la prévision sont citées sous le bloc.
- **Points** : tous les points géolocalisés de la sortie (départ, eau, ravito, sommet, col, autre, arrivée), et un point posé sur la vraie trace environ toutes les heures entre deux points (`outing-route-points-1.0.0`, WEATHER_CONDITIONS §20). Un point que la trace ne permet pas de placer est écarté, jamais inventé.
- **Ordre des messages** : sans le droit, le bloc le dit d'abord (Race Pass ou accès offert de la course liée sur ses deux sorties incluses, PLUKA+ sur toutes les sorties ; 04_ENTITLEMENTS §36 à §38). Une sortie liée hors des deux incluses — créée sous PLUKA+ ou la bêta — renvoie vers PLUKA+. Comme la sortie ne se modifie pas non plus sans ce droit, la Vue d'ensemble ne le dit qu'une fois : un seul message, à la place du bloc, nomme la modification et les Conditions et propose l'offre qui les ouvre. Puis la date, l'heure de départ et la durée visée manquantes, chacune avec un lien vers « Modifier la sortie » ; la fenêtre J-14, avec son jour d'ouverture ; la sortie passée, sans prévision rétroactive.
- **Sortie modifiée** : une prévision calculée pour un autre départ, une autre durée ou d'autres points n'est plus montrée ; une nouvelle est demandée (WEATHER_CONDITIONS §103).
- **Sans effet ailleurs** : les Conditions ne changent ni le Plan ni la Nutrition de la sortie ; les cases chaud, froid et nuit restent celles du coureur.

## 19.5 Tester ma stratégie

Pour une course, un utilisateur éligible peut créer une sortie de test liée.

Le but est de :

- reprendre une stratégie ;
- l’adapter à la sortie ;
- tester Nutrition / matériel ;
- recueillir un retour ;
- proposer ensuite éventuellement des changements sur la course.

Aucun changement ne doit être réappliqué automatiquement à la course sans confirmation.

**Décisions du 2026-12-03.**

- *Entrées.* La Préparation de la course porte, au-dessus de ses onglets, une bande « Sorties de préparation » : les sorties incluses utilisées (« 1 / 2 », absentes avec PLUKA+), « Mes sorties » et « Préparer une sortie test ». Quota épuisé, elle renvoie vers PLUKA+ ; sans droit, vers Race Pass. La Nutrition de la course (« Tester cette stratégie sur une sortie », sous la frise) et l'Accueil (« Tester ma stratégie {course} sur une sortie ») ne montrent leur bouton que lorsqu'une sortie test peut se préparer. Rien de tout cela une fois la course partie.
- *La sortie test.* Les trois mènent au formulaire de sortie (`/sorties?nouvelle&course={participantRaceId}`), la course déjà choisie et le nom proposé « Test stratégie {course} ». Un encart rappelle les cibles de la stratégie Nutrition active de la course, reprises par la sortie à sa propre durée ; la course n'est pas modifiée. C'est une sortie liée ordinaire : même quota, mêmes droits (§19.3).
- *Le retour* (0125) : sur une sortie liée, à partir de son jour — le soir même de la sortie — (sans jour, à tout moment), avec le droit de modifier la sortie ; les questions du prototype (stratégie facile à suivre, assez mangé, assez bu, digestion, « Que changerais-tu ? ») ; les ajustements proposés sont les écarts entre la sortie et la course (glucides, hydratation, sodium par heure, produits) et, pour un « Pas assez » ou un « Trop », la cible actuelle à modifier par le coureur lui-même — PLUKA n'invente aucun chiffre. Rien n'est appliqué sans « Appliquer à {course} », qui règle la Nutrition de la course comme un réglage à la main (Race Pass, `nutrition.edit`) sans toucher au reste de sa stratégie ; « Garder ma stratégie telle quelle » ne change rien. Sans stratégie Nutrition active sur la course, le retour est seulement enregistré.

---

# 20. Bibliothèque

La Bibliothèque sert principalement à PLUKA+ pour capitaliser sur les éléments réutilisables.

Elle peut contenir notamment :

- produits Nutrition ;
- matériel ;
- stratégies ;
- modèles de sacs / préparation ;
- éléments réutilisables entre courses et sorties.

L’objectif est de réduire la re-saisie d’une préparation à l’autre.

**« Mes stratégies » (décisions produit du 2026-12-04, 0128).**

- *Ce qu'une stratégie garde* : les réglages portables de la Nutrition d'une course — cibles (glucides, eau, sodium, caféine totale), part d'eau, densité, marge aux ravitaillements, placement, réserve, produits choisis, contenants, conditions chaud / froid / nuit avec leurs cibles. Rien de ce qui dépend des ravitaillements ou de la timeline d'une course : points de remplissage, sources des produits, boisson fournie, prises modifiées, ni les plages des conditions (des temps écoulés propres à une course).
- *Garder* : « Garder dans ma bibliothèque » sous la stratégie Nutrition d'une course, ou « Réutiliser cette stratégie » dans Ma saison (§11). Le coureur la nomme ; sans nom, elle prend celui de la course. C'est une copie : une stratégie gardée ne suit pas la course, et l'inverse.
- *Appliquer* : choisir une course active, avec un Plan, dont le départ n'est pas passé ; voir l'avant / après ; confirmer. Les réglages portables remplacent ceux de la course ; ses choix aux ravitaillements et les plages de ses conditions restent. Un produit retiré depuis de « Mes produits nutrition » n'est pas appliqué, et l'écran le dit. Jamais d'application sans confirmation. Décidé le 2026-12-05 : les plages ne sont jamais copiées. Une condition que la stratégie active et qui n'a aucune plage sur la course est signalée dans l'avant / après ; après application, la bande Nutrition du Plan dit qu'elle ne s'applique nulle part, et « Conditions particulières » s'ouvre dessus, avec une plage à remplir.
- *Renommer, retirer* : retirer une stratégie ne change aucune course.
- *Tester sur une sortie* (décisions du 2026-12-04) : depuis une stratégie de « Mes stratégies », ou « Partir d'une de mes stratégies » dans la Nutrition d'une sortie. Les sorties proposées sont celles à venir ou sans date, ni terminées, ni annulées ; une sortie dont les heures de passage ne se calculent pas se lit sans se choisir, avec ce qui manque. Même avant / après, même confirmation que pour une course. Une sortie prend de la stratégie ses cibles, sa caféine, sa part d'eau, ses produits encore présents et ses contenants ; réserve, placement et conditions n'existent pas sur une sortie (§19.3). La course liée n'est pas modifiée : le retour de sortie test la compare toujours à la sortie (§19.5). PLUKA+ (`strategy.reuse`), plus le droit de modifier la sortie.
- *Créer, modifier, dupliquer* (décisions du 2026-12-05) : « Créer une stratégie » ouvre la modale des objectifs Nutrition, sans course : nom, cibles, eau et boisson, contenants, placement, réserve, conditions chaud / froid / nuit avec leurs cibles — sans plages —, puis les produits de « Mes produits nutrition ». Elle part des réglages de la dernière course qui a une Nutrition activée ; sans elle, les cibles sont vides, à remplir (aucune valeur proposée, NUTRITION_ENGINE §1). « Modifier » ouvre la même modale sur une stratégie gardée ; la course d'où elle vient reste dite, et aucune course déjà réglée ne change. « Dupliquer » crée aussitôt « <nom> (copie) » et l'ouvre, pour la renommer ou la modifier. PLUKA+ (`strategy.reuse`) ; sans PLUKA+, les stratégies se lisent et se retirent, et l'écran propose PLUKA+.

**« Mes sacs » (décisions produit du 2026-12-11, 0147).**

- *Ce qu'un modèle garde* : un nom et ce que le sac contient — chaque pièce avec sa quantité. Ni point de course (il appartient à une course), ni produits Nutrition (ils suivent la stratégie, NUTRITION_ENGINE §54), ni coches.
- *Créer* : « Créer un modèle » dans Ma bibliothèque › Sacs (un nom, une pièce par ligne), ou « Garder comme modèle » sous un sac de course qui contient quelque chose, nommé comme le sac par défaut. C'est une copie : le modèle ne suit pas le sac, et l'inverse.
- *Utiliser* : sous chaque sac d'une course, « Depuis mes modèles » propose les modèles qui apportent encore quelque chose, avec le nombre de pièces manquantes ; un clic y met les pièces absentes (à la casse près) avec leurs quantités. Aucun nouveau sac n'est créé : le rôle et le point restent ceux du sac de la course.
- *Modifier, retirer* : renommer, ajouter ou retirer une pièce, supprimer le modèle ; aucun sac de course ne change.

**« Mes produits nutrition » (décisions produit du 2026-12-03).** Les produits que le coureur
choisit en réglant la Nutrition d'une course ou d'une sortie et ceux de l'onglet « Produits
nutrition » de la Bibliothèque sont une seule banque, nommée partout « Mes produits nutrition »
(`user_nutrition_products`, 0104, 0122). Un produit ajouté depuis la Nutrition arrive dans la
Bibliothèque ; un produit ajouté dans la Bibliothèque se choisit dans la Nutrition.

- **Contenu**, comme le prototype : le nombre de produits ; les filtres Tous, Solides, Boissons,
  Caféinés ; une fiche par produit avec son type, ses glucides, son sodium, sa caféine et le
  volume d'une boisson, et son origine (« Mon produit » ou « Catalogue PLUKA ») ; les favoris
  (étoile) en premier, puis par nom. On ajoute un produit du catalogue ou on crée un produit
  personnel avec les mêmes panneaux que dans la Nutrition, on met en favori, on retire.
- **Ajouter et créer** (décisions du 2026-12-12) : « Ajouter un produit » et « Créer un produit
  personnel » sont en haut de la page, chacun dans une modale (plein écran sur mobile). La
  recherche part au fil de la frappe, sans bouton ; sans texte, elle montre un aperçu du
  catalogue. Chaque mot tapé doit se retrouver dans la marque, le nom ou la saveur, sans accents
  ni casse ; les fiches dont la marque commence par le mot passent devant, puis les mots qui
  commencent par lui, puis le reste (« na » : Näak d'abord, « Banane » ensuite). Le passage qui
  correspond est surligné. Des familles filtrent la recherche : gels et purées, boissons, barres
  et solides, gommes, sodium, caféinés. Chaque fiche montre photo, marque, nom, saveur, type,
  glucides, sodium et caféine, et dit « Dans tes produits » quand elle y est déjà ; la modale
  reste ouverte pour en ajouter plusieurs. La création montre la fiche pendant la saisie et
  renvoie d'abord vers le catalogue. Dans la Nutrition d'une course ou d'une sortie, la même
  recherche et la même création s'ouvrent sous les produits de la modale, sans seconde modale.
- **Photo** (demande du 2026-12-03) : pour reconnaître ses produits au moment de les choisir,
  chaque produit du catalogue montre la photo de sa fiche dans la liste où l'on choisit ses
  produits (Nutrition d'une course ou d'une sortie), dans la recherche du catalogue et sur les
  fiches de la Bibliothèque. Un produit personnel, ou une photo qui ne charge pas, garde une
  case neutre. « Ma stratégie » reste sans photo.
- **Où sert chaque produit.** Chaque fiche dit « Utilisé dans » et nomme, avec un lien, les
  stratégies activées qui le retiennent : la plus récente de chaque course et celle de chaque
  sortie. Retirer un produit utilisé demande une confirmation qui nomme ces stratégies ; elles
  le perdent et se recalculent sans lui. Une pièce de sac qui le citait garde son nom en texte
  libre ; une prise modifiée garde son libellé et ne peut plus que revenir à PLUKA
  (NUTRITION_ENGINE §58).
- **Droits**, comme « Mon matériel » (04 §48) : la lire est gratuit ; l'enrichir, mettre en
  favori et retirer depuis la Bibliothèque est PLUKA+. Le Race Pass ajoute toujours ses produits
  depuis la Nutrition de sa course.
- La fenêtre Nutrition renvoie à « Mes produits nutrition » ; l'ancienne adresse `/produits`
  mène à l'onglet de la Bibliothèque (05 §5.1).

---

# 21. Communauté

La communauté V1 doit rester légère et centrée sur une édition / course.

Décision du 2026-11-27 : une communauté par **édition**, toutes courses confondues ; chaque
sujet peut être rattaché à une course et à un point du parcours. Lisible par les participants
de l'édition ; modérée par PLUKA et par l'owner / admin de l'organisation (03 §53, §55).

Décision du 2026-11-27, mise en forme : le détail d'un sujet et les réponses s'écrivent dans un
éditeur visuel limité à gras, italique, listes à puces et numérotées, citation et lien. Un lien
n'est accepté qu'en https ; il s'ouvre dans un nouvel onglet, sans référent, marqué contenu
d'utilisateur, et son domaine est affiché. Le message reste du texte en base (Markdown restreint),
jamais du HTML.

Décision du 2026-11-27, avatar : chaque auteur est représenté par sa photo de profil, déposée
dans Mon profil, ou à défaut par une illustration (Homme, Femme, Neutre) qu'il choisit ; sans
choix, celle de son sexe s'il l'a renseigné, sinon Neutre. La photo ne se voit que là où il a
écrit (03_PRIVACY_RLS §54.1). Décision du 2026-12-02 : avant l'envoi, le coureur cadre sa photo
en posant un point focal sur l'image (comme le point focal de Drupal) et en réglant le zoom ;
l'aperçu montre l'avatar tel qu'il sortira.

Décision du 2026-11-27, modération : l'owner et l'admin de l'organisation modèrent depuis un
onglet « Communauté » de l'espace organisateur (contenus signalés, contenus masqués) et
directement dans les discussions. Ils masquent un contenu, même sans signalement, le rétablissent,
ou le gardent en ligne en classant ses signalements. Ils ne voient jamais qui a signalé
(03_PRIVACY_RLS §55 ; 05_ROUTES_FLOWS §6.5).

Thèmes possibles :

- préparation ;
- course ;
- logistique ;
- matériel et Nutrition ;
- assistance ;
- retours.

PLUKA V1 ne doit pas devenir un réseau social :

- pas de followers ;
- pas de stories ;
- pas de feed général ;
- pas de messagerie privée complexe.

Les faits de course doivent rester séparés des conseils communautaires.

---

# 22. Demander à PLUKA

« Demander à PLUKA » est une capacité transversale.

Ce n’est pas un chatbot généraliste.

## 22.1 Sources de réponse

Les réponses doivent privilégier :

- faits structurés publiés ;
- sources associées ;
- extraits de sources ;
- données personnelles autorisées du Plan ;
- Conditions lorsque la fenêtre J-14 est ouverte.

## 22.2 Comportement

Si l’information fiable est insuffisante :

> **« Je n’ai pas trouvé une information suffisamment fiable. »**

PLUKA ne doit pas inventer une réponse.

## 22.3 Citations

Les réponses factuelles sur la course doivent permettre à l’utilisateur de vérifier la source.

## 22.4 Interdits

L’IA ne doit pas calculer le pacing du Plan.

Elle ne doit pas transformer une information communautaire en règle officielle.

---

# 23. Après-course

Après une course, le coureur peut enregistrer un retour simple.

Informations possibles :

- statut ;
- temps réel manuel ;
- objectif vs résultat ;
- ressenti ;
- précision perçue du Plan ;
- Nutrition ;
- Assistance ;
- matériel ;
- ce qui est à répéter ;
- ce qui est à changer ;
- note privée ;
- partage communautaire facultatif.

Le MVP ne nécessite pas une analyse avancée de données wearable.

Les retours doivent pouvoir alimenter la mémoire personnelle de saison sans produire automatiquement de prescription.

**Décisions du 2026-12-04 (0126).**

- *Ouverture* : le jour du départ, dans le fuseau de la course — un finisher le remplit le soir même. Avant, l'écran dit quand il s'ouvrira. L'Accueil y invite dès ce jour.
- *Accès* : tout coureur enregistre son statut (Finisher, Abandon, Hors délai, Non-partant) et son temps. Le reste — ressenti, justesse du Plan, Nutrition (si la course en avait une), Assistance (si elle était activée), matériel, à refaire, à changer, note privée — est le bilan complet, `postrace.edit_advanced` (04 §47). Un accès terminé garde ses réponses, en lecture.
- *Statut* : le statut du bilan devient celui de la participation — Finisher → `finished`, Abandon et Hors délai → `dnf`, Non-partant → `dns`. Le bilan garde « Hors délai ». Corriger le bilan corrige le statut.
- *Temps* : saisi par le coureur ; PLUKA ne lit aucun résultat officiel. L'écran montre l'objectif et l'écart, sans verdict : le coureur dit lui-même si son Plan était réaliste.
**Décisions du 2026-12-05 (0130) — « le plus aidé » et « Et PLUKA ? ».**

- *Le plus aidé* : « Qu'est-ce qui t'a le plus aidé ? », plusieurs choix facultatifs (Plan de course, Matériel, Nutrition, Assistance, Infos course, Communauté), posé à tout coureur dans son bilan, Free compris. Le bilan relu l'affiche (« Le plus utile »).
- *Et PLUKA ?* : une carte à part, sous le bilan relu. « Est-ce que PLUKA t'a aidé à mieux préparer cette course ? » (Oui beaucoup, Oui un peu, Pas vraiment), « Ce qu'on pourrait améliorer en priorité » (Plan de course, Nutrition, Assistance, Préparation, Infos course, Communauté, Usage mobile), un mot libre facultatif. Il faut au moins une réponse. Envoyé à l'équipe PLUKA, jamais publié, jamais lu par l'organisation ; renvoyable pour corriger. Tout coureur, Free compris.
- *Lecture* : l'équipe PLUKA lit ces réponses dans la console (Paramètres, Retours coureurs), sans identité — des totaux au global et par course, et les mots libres avec leur course et leur date, jamais le compte.

**Décisions du 2026-12-05 (0129) — partager son bilan.**

- *Entrée* : le bilan relu propose « Partager un retour aux futurs participants » (prototype, `postSaved`), si la Communauté est ouverte. Le bilan, lui, reste privé.
- *Contenu* : un titre, un conseil écrit pour les futurs participants (proposé à partir de « je referais pareil »), et trois cases — afficher mon prénom et afficher mon chrono (cochées), publier « ce que je changerais » (décochée). Le ressenti et la justesse du Plan viennent du bilan quand le coureur les a remplis. Un point du parcours en option. L'aperçu suit ce qui est coché. La note privée, la Nutrition, l'Assistance et le matériel ne sont jamais publiés (03 §57).
- *Anonymat* : sans prénom, le retour se lit « Participant · <course> · édition <année> », sans photo, jusque dans les réponses de son auteur sous ce retour. La modération sait toujours qui l'a écrit.
- *Visibilité* : un sujet « Retours » dans la communauté de son édition, et lisible des éditions suivantes du même événement — le retour seul, sans les réponses de son édition ; elles peuvent le dire utile ou le signaler, pas y répondre. Il échappe à l'effacement de la Communauté à 12 mois ; ses réponses, non (03 §93).
- *Retrait* : le coureur le retire quand il veut, puis peut en publier un autre ; pas de modification d'un retour publié. Supprimer son bilan, ou son compte, le retire aussi.
- *Droits* : tout coureur qui a fait son bilan et participe à l'édition, Free compris. Aucun droit premium.

---

# 24. Expérience organisateur — principes

PLUKA Organisateur doit apporter une valeur propre à l’organisation, sans devenir un outil opérationnel lourd.

Promesse :

> **L’organisation fournit les données qu’elle possède déjà. PLUKA analyse et remonte ce qui mérite son attention.**

Règle produit :

> **La puissance est sous le capot. La simplicité est à l’écran.**

PLUKA doit demander le moins de travail possible à l’organisation.

L’organisation reste le décideur.

---

# 25. Navigation organisateur

La navigation principale V1 est volontairement courte :

- **Accueil**
- **Ma course**
- **Analyse**
- **Participants**
- **Paramètres** en secondaire

Ne pas réintroduire comme onglets principaux indépendants :

- Peloton ;
- Prévisions ;
- Barrières ;
- Conditions ;
- Enrichissement ;
- Insights ;
- Partenaires.

Ces capacités restent des contenus, drill-downs ou actions ponctuelles.

---

# 26. Accueil organisateur

L’Accueil est un **centre d’attention**.

Il répond à :

> **« Qu’est-ce qui mérite mon attention aujourd’hui ? »**

## 26.1 Priorités

Afficher au maximum 3 à 4 sujets majeurs, classés par :

- À faire
- À vérifier
- À savoir

Exemples :

- contradiction de source ;
- information manquante ;
- vague particulièrement hétérogène ;
- point de parcours avec pic notable ;
- question participant sans réponse officielle ;
- exposition météo significative à partir de J-14.

Ne pas créer une alerte pour chaque observation.

## 26.2 Résumé

Une ligne synthétique peut afficher :

- participants ;
- couverture analysable ;
- vagues ;
- adoption PLUKA ;
- état des informations.

Pas de dashboard SaaS rempli de KPI équivalents.

---

# 27. Brief organisateur

PLUKA génère automatiquement un **Brief avant-course**.

L’organisation ne configure pas ce brief manuellement.

## 27.1 Contenu possible

- état des informations de course ;
- incohérences restantes ;
- synthèse du peloton ;
- principaux flux ;
- barrières à surveiller ;
- principaux sujets participants ;
- Conditions à partir de J-14 ;
- changements récents.

## 27.2 Temporalité

Le brief évolue selon la proximité de la course :

- J-60 : informations / participants ;
- J-30 : peloton / principaux flux ;
- J-14 : Conditions ;
- J-3 : changements récents, Conditions et sujets participants critiques.

## 27.3 Partage

Le brief doit pouvoir être :

- consulté ;
- copié / partagé ;
- imprimé ou exporté selon l’implémentation.

Il ne contient que des données autorisées et agrégées.

## 27.4 Décisions du 2026-12-05 (0131)

- *Emplacement* : une page `/org/[organizationId]/brief`, sans nouvel onglet ; « Voir le brief » depuis l'Accueil et l'Analyse. Elle s'imprime.
- *Génération* : un snapshot par édition, régénéré chaque nuit pour les éditions dont une course part dans les 120 jours, et à l'ouverture par un membre quand il a plus d'une heure. Une information publiée sur l'une de ses courses le réécrit aussitôt, s'il existe déjà (0142) : une réponse officielle retire tout de suite le thème des manques. La page dit « Mis à jour le … ».
- *Contenu* : seulement ce qui existe — Course (barrières horaires, ravitaillements, matériel obligatoire publiés ; contradictions et informations à vérifier ; avis officiels en cours), Participants (inscrits, activés, vagues de départ, par épreuve), Changements récents (avis et informations officielles republiées sur 14 jours), Communauté (sujets, quand elle est ouverte). En tête, « À retenir » : trois conclusions au plus. Peloton, flux, barrières sous tension et Conditions agrégées viendront avec le moteur Race Intelligence : rien n'est annoncé ni inventé d'ici là. De J-3 au Jour J, un bandeau invite à relire les changements récents.
- *Race Intelligence (RI16, 0134)* : pour une épreuve d'une organisation pilote qui a une analyse terminée, une section « Peloton et passages » dit la date de la prévision bêta et sa couverture, le peloton en une phrase, les trois points au plus fort pic attendu (dans l'ordre du parcours, avec le cœur du peloton et la plage du pic), les barrières à surveiller et ce qui empêche encore l'estimation. Dans la fenêtre J-14, une section « Conditions » dit chaque nuit au point, la part du peloton attendue avec sa plage, les faits de la prévision et leur date, puis que la décision reste celle de l'organisation. Les phrases sont celles de l'Analyse, avec les mêmes seuils de confidentialité. À partir de J-30, les observations de l'analyse entrent dans « À retenir » : celles à vérifier (barrières) après les contradictions, les autres après les informations à compléter. Un run terminé régénère le Brief. Flags `race_intelligence` et `weather_b2b_exposure` coupés : rien de l'analyse ne s'affiche. Depuis 0136, la section « Conditions » ajoute les nuits entre deux points, avec le flag `weather_b2b_segment_exposure`.
- *Sujets participants (0141)* : une section « Sujets participants » reprend, par épreuve, les questions agrégées de l'onglet Participants (§34) : les trois thèmes les plus demandés à PLUKA sur 7 jours et les thèmes restés sans information publiée, chacun d'au moins 10 participants, sans aucun texte de question. De J-3 au Jour J, ces manques entrent dans « À retenir », après les contradictions (§27.2, « sujets participants critiques »). Les questions agrégées sont remises à jour à l'écriture du Brief. Sur l'Accueil, un sujet « À vérifier » nomme le thème le plus demandé sans réponse publiée et mène à l'onglet Participants. Indépendant de Race Intelligence et de ses flags (RACE_INTELLIGENCE §115).
- *Partage* : voir 05_ROUTES_FLOWS §12.3.

---

# 28. Ma course — organisation

« Ma course » représente :

> **ce que PLUKA sait officiellement de l’événement.**

Il regroupe notamment :

- Informations
- Sources
- Épreuves
- éléments secondaires d’événement / partenaires si nécessaires

## 28.1 Informations

L’organisation peut :

- consulter les faits structurés ;
- valider ;
- corriger ;
- publier ;
- gérer un conflit ;
- voir la provenance.

L’écran doit mettre les exceptions en avant plutôt que demander de surveiller un pipeline technique.

## 28.2 Sources

L’organisation peut fournir :

- site ;
- PDF ;
- GPX ;
- autres documents supportés.

Flow attendu :

**Importer → PLUKA analyse → exceptions → validation humaine → publication**

Quand le site PLUKA de l’événement est en ligne, son adresse est proposée comme page à analyser. L’organisation reste libre de la modifier et de l’ajouter ou non. Une information publiée que ce site reprend revient à vérifier comme toute autre, et rien n’est publié sans validation humaine.

---

# 29. Participants — organisation

L’espace Participants regroupe :

- liste ;
- import ;
- invitations ;
- questions / compréhension ;
- adoption ;
- enrichissement ponctuel facultatif.

## 29.1 Import

Le MVP doit fonctionner sans intégration à un outil d’inscription.

Import CSV avec mapping et gestion des erreurs / doublons.

Champs utiles :

- prénom ;
- nom ;
- email ;
- épreuve ;
- dossard facultatif ;
- vague facultative ;
- date d’inscription facultative ;
- sexe facultatif ;
- date de naissance facultative ;
- nationalité facultative ;
- identifiants / indices de performance facultatifs.

Dossard et vague sont souvent attribués au dernier moment. Un participant existe sans eux, et un nouvel import les complète :

- un participant se reconnaît à son épreuve et à son e-mail : un import ne crée jamais de doublon ;
- une case vide du fichier n'efface rien ;
- une correction à la main n'est jamais écrasée par un fichier, et la vérification le dit avant l'import ;
- seuls le dossard et la vague d'une personne déjà présente changent. Sa date d'inscription reste figée une fois vérifiée ; une date déclarative est remplacée par celle du fichier (§6.5.3).

Un owner ou un admin corrige le dossard et la vague d'un participant. La vague se choisit dans une liste : celles de l'épreuve, et celles déjà apportées par un fichier. Il retire de la liste un participant qui n'a pas activé son compte : la ligne reste, au statut Retiré, et se rétablit. Un fichier ne rétablit pas un participant retiré.

La date d’inscription importée constitue la date d’inscription **vérifiée** utilisée pour l’éligibilité early bird (§6.5.3).

Le même mécanisme d’import sert à intégrer l’export des acheteurs du canal B (§6.5.5).

## 29.2 Invitations

L’organisation peut inviter les participants à activer PLUKA.

L’invitation est personnalisée à l’événement.

L’activation doit ouvrir un onboarding court et co-brandé.

Règles décidées le 2026-11-09 (migration 0069) :

- un owner ou un admin invite toute la liste d’un geste, ou renvoie une invitation ligne par ligne ; renvoyer remplace le lien précédent ;
- ne sont invités ni un participant retiré, ni une ligne sans adresse, ni un compte déjà rattaché, ni une épreuve non publiée, annulée ou partie. Retirer un participant révoque son invitation ;
- le lien vaut jusqu’au départ de l’épreuve ;
- il s’active avec un compte dont l’adresse est celle de l’invitation : un lien transféré ne suffit pas (03_PRIVACY_RLS §117). Avant connexion, la page ne montre que l’événement, l’épreuve et l’adresse masquée ;
- un coureur déjà inscrit seul à la course garde sa participation et sa préparation : le dossard, la vague et l’adresse du fichier la rejoignent, et la ligne importée disparaît ;
- l’accès « Inclus par l’organisation » s’ouvre seulement si l’édition le prévoit. Ce réglage est contractuel : PLUKA le pose, l’organisation ne le change pas. L’ouvrir l’accorde aux participants de la liste déjà sur PLUKA, puis à chaque activation ; le fermer ne retire rien de ce qui a été donné (0072) ;
- l’organisation voit l’état de chaque invitation (envoyée, en échec, expirée), jamais le lien ;
- l’e-mail dit d’où vient l’adresse (l’organisation l’a transmise à PLUKA) et porte un lien pour refuser d’être contacté. Refuser se fait par un bouton, sans compte : l’invitation est révoquée et l’adresse n’est plus recontactée par cette organisation, ni par un renvoi ni par un nouvel import (0075). L’organisation voit seulement « A refusé d’être contacté ».

Les invitations restent coupées en production (flag `participant_invitations`) tant que l’envoi d’emails aux inscrits n’est pas validé juridiquement.

## 29.3 Enrichissement ITRA / UTMB

L’enrichissement est facultatif et doit rester simple.

La V1 ne doit pas dépendre d’une API publique non contractuelle ou de scraping.

Le workflow produit supporte notamment :

- import d’une Startlist ITRA enrichie obtenue par l’organisation ;
- import d’un fichier contenant des données UTMB Index obtenu légitimement par l’organisation ;
- continuer sans enrichissement.

Après import, PLUKA fait le matching et demande une intervention uniquement sur les exceptions.

ITRA Performance Index et UTMB Index restent des signaux de sources distinctes et ne doivent pas être présentés comme un indice unique interchangeable.

---

# 30. Analyse organisateur

La page Analyse fusionne :

- compréhension du peloton ;
- principaux flux ;
- barrières ;
- Conditions.

Elle doit commencer par des **conclusions**, puis permettre un drill-down.

La spec du moteur réel est dans `engines/RACE_INTELLIGENCE.md`.

## 30.1 Statut du moteur Race Intelligence

Le prototype contient des données simulées servant à valider l’UX.

Elles ne constituent pas une spécification mathématique valide.

Tant que `RACE_INTELLIGENCE.md` n’est pas spécifié et validé :

- ne pas transformer les formules de démonstration en moteur production ;
- utiliser un feature flag, un mode beta ou des données explicites de démonstration pour les écrans concernés.

**Décidé le 2026-12-05.** Le moteur RI1–RI14 tourne en **bêta** pour des organisations **pilotes** activées par PLUKA, derrière le flag `race_intelligence`, avec la config prudente non calibrée de `RACE_INTELLIGENCE.md` §195.1. L'écran Analyse dit « Prévision PLUKA · version bêta ». Les autres organisations gardent l'écran Analyse qui annonce le moteur. Conditions agrégées : voir §33 (RI15). Intégration au Brief : voir §27.4 (RI16).

## 30.2 À retenir

En haut de page : maximum trois enseignements utiles, par exemple :

- vague plus hétérogène ;
- principal pic de passage ;
- barrière à surveiller.

## 30.3 Peloton

Afficher notamment :

- nombre de participants ;
- proportion disposant de données exploitables ;
- distribution globale ;
- comparaison simple des vagues.

L’interface nominale doit privilégier des conclusions comme :

- relativement homogène ;
- plus dispersée ;
- couverture limitée.

Les détails mathématiques ne sont disponibles qu’en drill-down.

## 30.4 Sources du modèle

Les prévisions peuvent utiliser conceptuellement, par ordre de signal utile :

1. Plan PLUKA existant ;
2. donnée de performance disponible ;
3. vague / historique disponible ;
4. distribution générique lorsque nécessaire.

L’organisation ne voit jamais les Plans individuels.

## 30.5 Couverture

Toujours afficher la couverture du modèle sous une forme lisible :

- bonne ;
- partielle ;
- limitée ;

avec la proportion de participants disposant de données exploitables.

Ne pas afficher de fausse précision du type « fiabilité 94,7 % ».

---

# 31. Flux prévisionnels organisateur

Les flux servent à anticiper les **périodes de charge** avant la course.

Ils ne remplacent pas le suivi temps réel.

## 31.1 Support principal

Le profil altimétrique de la course est la scène principale.

Les principaux points sont sélectionnables :

- départ ;
- ravitos ;
- barrières ;
- assistance ;
- arrivée.

## 31.2 Vue synthétique

Par point :

- premiers passages ;
- cœur du peloton ;
- pic attendu ;
- fin du flux principal.

Préférer des plages et des formulations d’estimation plutôt que des chiffres inutilement exacts.

## 31.3 Drill-down

Le détail peut afficher :

- courbe par tranche de temps ;
- intervalle estimé ;
- ventilation par vague ;
- couverture de données.

Pas de filtre permettant de reconstituer le Plan d’un individu.

---

# 32. Barrières — organisation

Les barrières sont intégrées à l’Analyse et au profil de course.

Elles ne sont pas un module principal distinct.

Une barrière peut être qualifiée comme « à surveiller » si le modèle agrégé le justifie.

Le drill-down peut afficher la répartition des marges estimées, par exemple :

- > 60 min ;
- 30–60 min ;
- < 30 min ;
- au-delà dans le scénario.

PLUKA ne doit jamais produire une liste nominative de « coureurs à risque » ou de « risque DNF ».

---

# 33. Conditions — organisation

À partir de J-14, l’Analyse peut croiser :

- Conditions ;
- zone du parcours ;
- fenêtre temporelle ;
- flux prévisionnels.

Exemple fonctionnel :

> Froid + vent probable au Rawil de 15:30 à 19:00. Environ 68 % du peloton devrait traverser la zone pendant cette période.

La ventilation par vague peut être affichée si les seuils de confidentialité sont respectés.

Cette analyse éclaire une décision, mais ne déclenche jamais automatiquement :

- kit froid ;
- changement de parcours ;
- consigne sécurité.

La décision officielle appartient à l’organisation.

**Décidé le 2026-12-05 (RI15, bêta, 0133).** La première Condition croisée est la **nuit** : elle se calcule par l'astronomie, sans seuil. Pour chaque point de flux, l'Analyse dit la période de nuit, la part du peloton attendue à ce point pendant cette période (avec sa plage et son dénominateur), la ventilation par vague d'au moins 10, et les faits de la prévision (températures, ressenti, vent, rafales, pluie) avec leur date. Aucun qualificatif « froid », « vent fort » ou « pluie significative » tant que `WEATHER_CONDITIONS.md` §38 n'a pas de seuils calibrés. Avant J-14, l'écran dit la date d'ouverture, sans tendance. Derrière le flag `weather_b2b_exposure`.

**Ajouté le 2026-12-05 (bêta, 0135).** Entre deux points de flux consécutifs, l'Analyse peut dire aussi la nuit sur le tronçon : la part du peloton attendue sur le sentier entre ces points à un moment de la nuit, avec sa plage, ses vagues d'au moins 10 et les faits de la prévision aux deux points. Plus sensible aux hypothèses (RACE_INTELLIGENCE §88), derrière un second flag, `weather_b2b_segment_exposure`. Le Brief les reprend dans sa section « Conditions », après les nuits aux points, sans détail par vague (0136).

---

# 34. Questions et compréhension participants

PLUKA peut agréger les questions posées par les participants pour aider l’organisation à améliorer son information.

## 34.1 Vue agrégée

Afficher notamment :

- thèmes les plus demandés ;
- questions fréquentes ;
- question sans réponse officielle fiable ;
- sujet pourtant documenté mais générant encore de nombreuses questions.

## 34.2 Boucle d’amélioration

Flow :

**Question récurrente → manque détecté → réponse organisation → publication → information structurée → meilleures réponses participants**

L’organisation peut ajouter une réponse officielle et éventuellement une source.

Une fois publiée, cette information peut être exploitée dans :

- Course ;
- Assistance si pertinent ;
- Demander à PLUKA.

## 34.3 Ton

PLUKA ne doit pas dire « votre communication est mauvaise ».

Préférer :

> « Cette règle continue de générer beaucoup de questions. »

---

# 35. Changements officiels et impact

Lorsqu’une information officielle est modifiée :

- conserver l’historique ;
- identifier les préparations potentiellement concernées ;
- diffuser l’information selon les canaux du produit ;
- permettre de suivre des agrégats de consultation.

Le coureur peut couper les notifications d’un changement officiel pour une course donnée
(`participant_race_settings.notifications_enabled`, actif par défaut). L’annulation et le
rétablissement d’une course n’en dépendent pas (§4.1). Ce réglage ne concerne que la
diffusion : l’impact reste visible dans l’application, qui est le canal
ne dépendant d’aucun fournisseur. Une préférence ne doit jamais empêcher un coureur de
constater qu’une information de sa course a changé.

Exemples d’agrégats organisation :

- préparations concernées ;
- notifications / communications envoyées ;
- consultation de la modification ;
- Plans revérifiés après changement.

Ne jamais exposer une liste nominative des comportements privés de préparation.

---

# 36. Adoption organisateur

Les analytics d’adoption restent secondaires par rapport à la valeur métier.

Exemples :

- participants invités ;
- activés ;
- Plans créés ;
- Nutrition commencée ;
- Assistance configurée.

Ils servent à mesurer la valeur du service, mais ne doivent pas redevenir le centre du BO.

---

# 37. Confidentialité B2B

Règle absolue : l’organisation ne voit jamais :

- objectif individuel ;
- Plan individuel ;
- ETA individuel ;
- stratégie Nutrition ;
- produits consommés ;
- sacs ;
- détails de l’Assistance privée ;
- notes personnelles ;
- retours privés ;
- profil sportif détaillé individuel utilisé pour la préparation.

Les capacités Race Intelligence utilisent des données :

- agrégées ;
- anonymisées / non exposées individuellement ;
- soumises aux règles de confidentialité définies dans `03_PRIVACY_RLS.md`.

## 37.1 Seuil de groupe

Ne pas afficher une analyse de sous-groupe si elle concerne moins de **10 participants**.

Si le filtre produit un groupe trop petit :

> « Groupe trop petit pour afficher une analyse agrégée. »

---

# 38. Back-office PLUKA

Le back-office interne PLUKA est distinct de l’espace organisateur.

Il doit permettre les opérations nécessaires à :

- validation / publication ;
- administration des courses ;
- gestion des sources ;
- support ;
- gestion des organisations ;
- contrôle des droits / entitlements si nécessaire.

Les détails UI et droits sont documentés séparément.

---

# 39. Intelligence artificielle — règles fonctionnelles

L’IA / LLM peut être utilisée pour :

- extraction assistée de documents ;
- classification ;
- détection de conflits candidats ;
- synthèse ;
- Q&A « Demander à PLUKA » avec sources ;
- aides textuelles clairement encadrées.

Elle ne doit pas être le moteur direct pour :

- Plan / pacing ;
- calcul des ETA ;
- Nutrition déterministe ;
- entitlements ;
- règles de confidentialité ;
- décision officielle organisation ;
- calcul météo fournisseur ;
- accès aux données.

Les moteurs critiques doivent être déterministes, testables et explicables.

---

# 40. Offline, exports et Race Pack

L’objectif fonctionnel à terme V1 est de permettre au participant premium d’accéder à l’essentiel de sa préparation même dans des conditions de réseau dégradées.

Le Race Pack peut inclure selon la tranche technique retenue :

- Plan ;
- points clés ;
- Nutrition ;
- matériel ;
- Assistance ;
- informations officielles importantes ;
- export PDF ;
- GPX lorsque pertinent.

Les détails d’implémentation PWA / offline appartiennent à `01_ARCHITECTURE.md`.

**Première tranche livrée le 2026-12-07 : le Race Pack imprimable.** Une page de la course
(`/courses/[participantRaceId]/race-pack`, lien « Race Pack » dans la bannière du Plan) rassemble
sur un document à imprimer ou à enregistrer en PDF depuis le navigateur :

- le Plan point par point — kilomètre, D+ cumulé, heure de passage et temps écoulé, arrêt, barrière
  avec sa marge, et ce que la stratégie Nutrition fait prendre depuis le point précédent et au point ;
  l’assistance et le drop bag attendus à chaque point ;
- le matériel, l’officiel avec son exigence telle que la source la dit, puis le personnel, en cases
  à cocher ;
- les sacs et leur contenu, y compris ce que la Nutrition y range ;
- les rendez-vous d’Assistance (fenêtre de passage, consignes, « à me donner ») et le contact
  d’urgence ;
- les informations officielles du jour J : départ, sécurité, abandon, contacts de l’organisation.

Le document dit l’heure à laquelle il a été produit et la version du Plan, et rappelle qu’il ne se
met pas à jour. Les Conditions n’y figurent pas : imprimées, elles vieilliraient sans le dire. Rien
n’est stocké chez PLUKA (pas de fichier, pas de lien signé). Droit : `racepack.export` (Race Pass,
Organizer Included, PLUKA+ ; 04 §56).

**Hors ligne (2026-12-07), derrière le flag `advanced_offline`.** Depuis son Race Pack, le coureur
peut « Garder hors ligne sur cet appareil » : une copie refaite à l’instant y est gardée, avec sa
date. Sans réseau, l’adresse du Race Pack ouvre cette copie, avec un bandeau « Hors ligne : voici la
copie gardée le … » ; toute autre page dit qu’on est hors ligne et liste les copies gardées. La copie
se met à jour ou se retire à la demande, et s’efface à la déconnexion et au changement de compte
(02 §37, point 8). Rien d’autre de l’app n’est disponible hors ligne, et rien ne s’y modifie.

---

# 41. Mobile et responsive — intention fonctionnelle

Le B2C est mobile-first.

Priorités :

- lecture rapide ;
- interactions accessibles ;
- bottom sheets lorsque pertinent ;
- cibles tactiles suffisamment grandes ;
- profil altimétrique exploitable ;
- parcours course simple ;
- Assistance utilisable en mobilité.

Le BO organisateur est desktop-first, mais le mobile doit permettre au minimum :

- consulter les priorités ;
- lire le Brief ;
- valider / publier une information simple ;
- consulter un insight important.

Les analyses complexes peuvent être simplifiées sur mobile.

---

# 42. Règles de langage et confiance

## 42.1 Préférer

- Prévision PLUKA
- Selon ton Plan actuel
- Passage prévu vers…
- Repère indicatif
- À vérifier
- PLUKA te suggère
- Voir l’impact
- Appliquer
- Conserver ma stratégie
- Données agrégées
- Couverture des données
- Période de charge
- Marge estimée

## 42.2 Éviter

- prévision exacte ;
- garanti ;
- optimal ;
- PLUKA sait qu’il fera… ;
- pacing corrigé automatiquement ;
- risque DNF individuel ;
- coureur à risque ;
- IA révolutionnaire ;
- précision 98 % ;
- prédiction certaine.

---

# 43. Données de démonstration

Les données présentes dans le prototype servent à montrer des états UX.

Elles ne doivent pas être copiées dans les moteurs métier comme règles ou vérités.

En particulier :

- chiffres de Race Intelligence ;
- distributions de peloton ;
- ETA de démonstration ;
- météo de démonstration ;
- formule éventuelle de Repère ;
- exemples de questions ;
- exemples Wildstrubel.

Les environnements de développement peuvent utiliser des seeds clairement identifiés comme **demo / fixture**.

---

# 44. Périmètre à ne pas implémenter dans le MVP sans nouvelle validation

Les éléments suivants ne doivent pas être ajoutés spontanément :

- plan d’entraînement ;
- live GPS ;
- PC course ;
- tracking organisateur temps réel ;
- classement social ;
- followers / DM ;
- matching communautaire d’assistance ;
- prédiction individuelle de DNF ;
- médical ;
- gestion stocks ravito automatique ;
- gestion bénévoles ;
- gestion transports complète ;
- billetterie / inscription ;
- intégration API / webhook avec une plateforme d’inscription ;
- simulateur avancé de vagues en expérience MVP principale ;
- intégration ITRA / UTMB par scraping ;
- changement automatique de pacing à cause de la météo ;
- prescription nutritionnelle ;
- intégration wearable analytique poussée.

---

# 45. Statut fonctionnel des grandes briques

| Brique | Statut produit V1 |
|---|---|
| Course / sources / faits | **Core** |
| Onboarding / Profil trailer | **Core** |
| Objectif utilisateur | **Core** |
| Plan | **Core** |
| Préparation / matériel / sacs | **Core** |
| Nutrition | **Core** |
| Assistance | **Core** |
| Conditions J-14 | **Core premium** |
| Ma saison | **Core** |
| Sorties liées Race Pass | **Core premium** |
| Sorties illimitées PLUKA+ | **Core premium** |
| Race Pass early bird | **Core commercial** |
| Vente via l’organisateur — lien + code (canal A) | **Core commercial** |
| Vente via l’organisateur — option d’inscription (canal B) | **Core commercial, sur demande** |
| Bibliothèque | **PLUKA+ / V1** |
| Demander à PLUKA | **V1** |
| Communauté légère | **V1 non bloquante** |
| Après-course | **V1** |
| B2B informations / sources | **Core B2B** |
| Import / invitations participants | **Core B2B** |
| Questions participants agrégées | **Core B2B** |
| Brief organisateur | **Core B2B** |
| Race Intelligence UI | **Cible V1 / beta** |
| Race Intelligence moteur réel | **À spécifier avant production** |
| Repère PLUKA moteur | **À calibrer / feature flag** |
| Enrichissement ITRA / UTMB fichier | **Optionnel B2B** |
| API ITRA / UTMB | **Non requise V1** |
| Intégration API plateforme d’inscription | **Hors MVP** |
| Simulateur de vagues | **Hors MVP visible** |
| Live / PC course | **Hors scope** |

---

# 46. Principes de développement à préserver

Même si les détails sont dans `AGENTS.md` et `01_ARCHITECTURE.md`, toute implémentation doit respecter ces principes fonctionnels :

1. **Ne jamais inventer une feature absente de cette spec ou du prototype figé.**
2. **Ne jamais utiliser une fixture de prototype comme logique métier.**
3. **Ne jamais exposer une donnée privée à l’organisation pour rendre Race Intelligence plus facile à coder.**
4. **Ne jamais remplacer une décision officielle par une déduction PLUKA.**
5. **Ne jamais modifier silencieusement un Plan ou une stratégie à cause d’une extraction, d’une météo ou d’une suggestion.**
6. **Toujours conserver la provenance des informations critiques.**
7. **Faire apparaître la complexité uniquement lorsqu’elle apporte une valeur claire à l’utilisateur.**
8. **Côté organisation : conclusions d’abord, données ensuite.**
9. **Côté coureur : le Plan est le centre ; le reste s’organise autour.**
10. **En cas d’incertitude documentaire, demander une résolution de spec plutôt que décider dans le code.**

---

# 47. Critère de réussite produit

## Côté coureur

Après quelques minutes, un utilisateur doit comprendre :

> « PLUKA prend ma course et mon objectif, construit mon Plan, puis m’aide à organiser tout ce qu’il faut autour pour arriver préparé le jour J. »

## Côté organisation

Après quelques minutes, un organisateur doit comprendre :

> « Je fournis les données que je possède déjà. PLUKA me remonte ce qui mérite mon attention et aide mes participants à mieux se préparer. »

PLUKA doit donner une impression de **préparation structurée**, pas de complexité supplémentaire.

---

# 48. Documents complémentaires attendus

Cette spec doit être complétée par :

- `01_ARCHITECTURE.md`
- `02_DATA_MODEL.md`
- `03_PRIVACY_RLS.md`
- `04_ENTITLEMENTS.md`
- `05_ROUTES_FLOWS.md`
- `06_DESIGN_SYSTEM.md`
- `engines/PLAN_ENGINE.md`
- `engines/NUTRITION_ENGINE.md`
- `engines/SOURCES_EXTRACTION.md`
- `engines/WEATHER_CONDITIONS.md`
- `engines/RACE_INTELLIGENCE.md`
- `ACCEPTANCE_CRITERIA.md`

---

**Fin — PLUKA Product Specification V1**
