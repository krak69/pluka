# PLUKA — Data Model V1

**Fichier de référence :** `docs/02_DATA_MODEL.md`  
**Schémas SQL associés :** `supabase/migrations/0001_initial_schema.sql` + `supabase/migrations/0002_domain_model_hardening.sql`  
**Statut :** Référence de données consolidée — Product / Engine Freeze V1  
**Date :** 2026-09-04  
**Langue de référence :** français

---

## 0. Rôle de ce document

Ce document décrit le **modèle de données canonique de PLUKA V1** : entités, responsabilités, relations, invariants et frontières de confidentialité.

Il complète :

- `00_PRODUCT_SPEC.md` pour le comportement fonctionnel ;
- `01_ARCHITECTURE.md` pour les choix techniques ;
- `03_PRIVACY_RLS.md` pour les politiques d'accès ;
- `04_ENTITLEMENTS.md` pour l'évaluation détaillée des droits ;
- les specs `/docs/engines/*` pour les moteurs métier.

Le SQL associé constitue la **traduction relationnelle de référence** de ce document.

### 0.1 Ordre de priorité

En cas de contradiction :

1. `00_PRODUCT_SPEC.md` fait foi sur le besoin fonctionnel ;
2. la spec moteur spécialisée fait foi sur un calcul métier ;
3. `02_DATA_MODEL.md` fait foi sur la structure conceptuelle des données ;
4. les migrations SQL font foi sur l'état réellement déployé de la base ;
5. le prototype fait foi pour l'intention UX, jamais pour une formule ou une donnée métier.

Une contradiction ne doit jamais être arbitrée silencieusement dans le code.

### 0.2 Ce modèle ne spécifie pas

Ce document ne redéfinit pas :

- l'algorithme du moteur Plan ;
- l'algorithme du moteur Nutrition ;
- le calcul du Repère PLUKA ;
- l'algorithme Race Intelligence, désormais spécifié dans `engines/RACE_INTELLIGENCE.md` ;
- les seuils calibrés Race Intelligence ;
- le fournisseur météo concret ;
- les seuils automatiques Chaud / Froid / Pluie tant que la configuration Conditions n'est pas calibrée ;
- les politiques RLS détaillées ;
- le découpage final des services applicatifs.

Le modèle doit en revanche **permettre de persister et reproduire** les décisions prises dans ces specs sans déporter des invariants critiques dans l'état React ou dans des JSON non documentés.

---

# 1. Principes de modélisation

## 1.1 PostgreSQL / Supabase comme système de référence

La base cible est PostgreSQL via Supabase.

Le modèle utilise notamment :

- UUID pour les identifiants métier ;
- `timestamptz` pour les instants ;
- `jsonb` uniquement pour des payloads réellement variables ou dérivés ;
- PostGIS pour les traces de parcours ;
- pgvector pour les chunks de sources utilisés par la recherche sémantique ;
- RLS comme frontière d'accès côté client.

## 1.2 Explicite plutôt que polymorphique

Les objets structurants sont modélisés explicitement :

- course officielle ;
- participation personnelle ;
- Plan ;
- sortie personnelle ;
- Nutrition ;
- Assistance ;
- Conditions ;
- analyse organisateur.

Le modèle évite autant que possible les tables génériques du type `objects`, `entities` ou `items` qui rendent les droits et invariants difficiles à comprendre.

## 1.3 Donnée source ≠ donnée personnelle ≠ donnée dérivée

Trois catégories doivent rester distinctes.

### Données de référence de course

Partagées entre tous les participants :

- parcours ;
- points ;
- barrières ;
- matériel ;
- règles ;
- sources ;
- faits publiés.

### Données personnelles

Appartiennent au coureur :

- objectif ;
- Plan ;
- Nutrition ;
- sacs ;
- Assistance ;
- sorties ;
- notes ;
- retours privés.

### Données dérivées B2B

Destinées à l'organisation uniquement sous forme agrégée :

- dispersion des vagues ;
- flux prévisionnels ;
- barrières à surveiller ;
- exposition météo du peloton ;
- questions fréquentes ;
- adoption.

Les données personnelles ne sont jamais exposées à l'organisation pour simplifier un calcul B2B.

---

# 2. Vue d'ensemble des domaines

Le schéma physique est volontairement plus riche que l'interface : **le nombre de tables ne correspond jamais au nombre de modules visibles**. Beaucoup sont des tables de détail, de version, de liaison, de preuve, de ledger ou de résultat dérivé.

Les domaines principaux sont :

1. Identité & Profil trailer
2. Organisations
3. Référentiel Event → Edition → Race
4. Sources & faits versionnés
5. Participation & entitlements
6. Plan
7. Changements officiels
8. Préparation
9. Sorties personnelles
10. Nutrition
11. Assistance
12. Bibliothèque
13. Conditions météo
14. Communauté & après-course
15. Imports / invitations / enrichissement B2B
16. Demander à PLUKA
17. Race Intelligence
18. Insights / Brief organisateur
19. Tables techniques privées

---

# 3. Relations structurantes

```mermaid
flowchart LR
  O[Organization] --> E[Event]
  E --> ED[Edition]
  ED --> R[Race]
  R --> W[Race waypoints]
  R --> S[Race segments]
  R --> C[Cutoffs]

  U[User] --> TP[Trail profile]
  U --> PR[Participant race]
  R --> PR
  PR --> RP[Race plan versions]
  RP --> PW[Plan waypoints]
  RP --> PS[Plan segments]

  ED --> SRC[Sources]
  SRC --> SS[Source snapshots]
  R --> RF[Stable race facts]
  RF --> RFV[Race fact versions]
  RFV --> FS[Fact sources]
  SS --> FS

  U --> OUT[Outings]
  PR -. optional link .-> OUT

  RP --> NP[Nutrition plan]
  OUT --> NP

  RP --> WX[Weather forecast run]
  OUT --> WX
  WX --> WXP[Weather points]
  WX --> CP[Condition periods]
```

## 3.1 Hiérarchie de course

La hiérarchie de référence est :

> **Organization → Event → Edition → Race**

Une organisation peut gérer plusieurs événements. Un événement est récurrent. Une édition représente une occurrence datée. Une race représente une épreuve précise de cette édition.

Une course peut exister sans organisation revendiquée : PLUKA peut maintenir une course à partir de sources publiques. Dans ce cas, aucune donnée ne doit être qualifiée « officielle » au sens PLUKA sans validation d'une organisation autorisée.

---

# 4. Identité et Profil trailer

## 4.1 `users`

Profil applicatif lié 1:1 à `auth.users`.

Contient uniquement les informations utiles à l'application :

- email ;
- prénom / nom ;
- avatar : `avatar_path`, clé de la photo de profil dans le bucket privé `avatars`, et
  `avatar_illustration` (`neutral`, `man`, `woman`), l'illustration choisie quand il n'y a pas
  de photo (0115) ;
- sexe facultatif (`sex` : `female`, `male`, `other`), qui ne sert qu'à l'illustration par
  défaut (0115, 03_PRIVACY_RLS §54.1) ;
- locale ;
- timezone ;
- rôle plateforme ;
- rôle dans l’équipe PLUKA (`staff_role` : `super_admin`, `admin`, `support`, migration 0035), présent si et seulement si `platform_role = 'pluka_admin'`.

Le mot de passe et les mécanismes d'authentification restent exclusivement dans Supabase Auth.

## 4.2 `trail_profiles`

Un seul Profil trailer persistant par utilisateur.

Il contient les signaux fonctionnels validés dans `00_PRODUCT_SPEC.md` :

- effort représentatif récent ;
- distance / D+ / durée ;
- allure trail de repli ;
- volume hebdomadaire km / D+ ;
- aisance montée ;
- aisance descente ;
- expérience longue distance.

Il ne contient pas de VO2max, zones cardiaques ou historique de charge d'entraînement.

### Effort représentatif

`00_PRODUCT_SPEC.md` §8.1 décrit l'effort de référence comme un tout — « distance ; D+ ;
durée ; date facultative » — et lui donne une alternative : « à défaut, repère d'allure
trail ».

Deux invariants en découlent.

**Cohérence.** Les trois mesures sont présentes ensemble, ou absentes ensemble
(`trail_profiles_effort_is_whole`, migration 0019). Une distance sans durée ne situe aucune
allure. La contrainte vit en SQL parce que `trail_profiles` est écrite directement par le
client sous RLS : le use case serveur n'est pas le seul chemin d'écriture. Le libellé et la
date restent indépendants — l'un nomme l'effort, l'autre le situe, aucun des deux ne mesure.

**Repère PLUKA.** L'effort saisi depuis « Estime-le pour moi » est enregistré ici, comme
l'allure de repli. Chaque plage affichée est gardée dans `repere_estimates` (0070) avec ses
entrées, la version du moteur et son résultat (plage ou raison du refus), pour le calibrage
de `engines/REPERE_PLUKA.md` §5. Lecture et insertion par le coureur seul, aucune
modification ; aucune policy pour l'organisation.

**Complétude.** Un profil est complet lorsqu'il porte un signal d'allure : un effort
représentatif complet, **ou** une allure de repli. La complétude n'est pas une contrainte de
table — §7.2 veut qu'on puisse reprendre un profil sans reposer toutes les questions, donc
l'enregistrer avant la fin. Un profil partiel est un état normal.

`profile_completed_at` date la **première** complétion. Il ne bouge plus ensuite : le
redater à chaque édition en ferait un doublon d'`updated_at`, et l'effacer quand un profil
redevient incomplet effacerait un fait qui a eu lieu. L'état courant se recalcule à la
lecture ; c'est lui que l'onboarding consulte.

Aucune date d'ancienneté maximale n'est imposée à l'effort : §8 n'en définit aucune. Seul un
effort daté dans le futur est refusé, par le domaine — PostgreSQL n'accepte pas `current_date`
dans une contrainte `CHECK`.

### Repère PLUKA

Aucune table ne contient une « vérité Repère PLUKA » calculée par une formule de prototype.

`participant_race_settings.repere_visible` sert uniquement à autoriser l'UI lorsque la fonctionnalité sera activée.

Le moteur doit rester masqué ou feature-flaggé tant qu'une spec validée n'existe pas.

---

# 5. Organisations

## 5.1 `organizations`

Entité contractuelle / éditoriale organisatrice.

Suppression (migrations 0032, 0038) : une organisation vide est effacée ; une organisation qui porte des données, supprimée par un super-admin, reste en **pierre tombale** — `deleted_at`, `deleted_by_user_id`, statut `archived`, slug libéré — invisible de toutes les lectures, pour que droits « Inclus organisateur », notices officielles et provenance des informations publiées gardent leur référence. Ses événements sont détachés (`organization_id` nul, `management_status = 'pluka_managed'`).

Création d'un événement (décision produit du 2026-10-07) : avec une organisation, `management_status = 'organizer_managed'` ; sans, `pluka_managed`.

Changement d'organisation (décision produit du 2026-10-08, migration 0044) : `events.organization_id` ne change que par `admin_change_event_organization`, **réservée au super-admin PLUKA** ; un trigger refuse toute autre écriture de la colonne par un utilisateur, y compris par les policies UPDATE d'organisation et de `pluka_admin`. Le statut de gestion suit la règle de création. L'accès organisateur à l'événement et aux inscrits de ses épreuves passe d'un bloc à la nouvelle organisation ; imports de participants, provenance des informations publiées et droits des coureurs gardent leur organisation d'origine. Le geste est audité (`event.change_organization`).

## 5.2 `organization_members`

Table d'appartenance avec rôles :

- owner ;
- admin ;
- editor ;
- viewer.

## 5.4 `staff_invitations`

Invitation à rejoindre l’équipe PLUKA (migration 0036) : adresse, rôle d’équipe, statut, expiration à 7 jours, auteur, suivi d’envoi. Même mécanique de jeton que `organization_invitations` : tiré par le worker à l’envoi, seul son SHA-256 stocké. Une seule invitation ouverte par adresse. Aucune policy : accès par les fonctions `staff_*`, `preview_staff_invitation`, `accept_staff_invitation` et `worker_*_staff_invitation`, réservées au super-admin sauf l’aperçu et l’acceptation.

## 5.3 `organization_invitations`

Invitation à rejoindre l'équipe d'une organisation (migration 0033) : adresse email, rôle, statut (`pending → sent → activated`, ou `revoked` / `expired`), expiration à 7 jours, auteur de l'invitation, compteur et dernière erreur d'envoi.

Le jeton n'existe pas à la création : le worker le tire à l'envoi et n'en stocke que le SHA-256 (`token_hash`) ; le jeton en clair n'existe que dans l'email. Une seule invitation ouverte par organisation et par adresse. Aucune policy : la table n'est accessible que par les fonctions `org_*`, `preview_organization_invitation`, `accept_organization_invitation` et `worker_*` de 0033.

Les droits réels seront définis dans `03_PRIVACY_RLS.md`.

Un rôle organisation n'accorde **jamais** de droit automatique sur les données personnelles détaillées d'un participant.

---

# 6. Event, Edition et Race

## 6.1 `events`

Objet récurrent indépendant d'une année.

Suppression d'un brouillon (décision du 2026-12-17, migration 0173) : un événement ne se
supprime que par `admin_delete_draft_event`, réservée à `pluka_admin` et journalisée
(`event.delete_draft`, avec le nom, les éditions, les épreuves et les sources effacées).
Seulement si l'événement est **en brouillon**, n'a **jamais été publié** (aucune entrée
`published` dans `event_status_transitions`), est **maintenu par PLUKA** (sans organisation
gestionnaire : un brouillon d'organisation reste à elle) et ne porte **aucune donnée de
coureur ni d'organisateur** : participant d'une épreuve, fil de communauté, import de
participants, ligne de vente partenaire, demande de course rattachée. Le geste efface
l'événement, ses éditions, ses épreuves et tout ce qui en dépend, ses sources et leurs
snapshots compris. Une course demandée dont il était la fiche perd son lien et revient
« à préparer » dans la file. Un événement publié ne se supprime pas : il s'archive.
Les fichiers bruts des snapshots restent dans le stockage privé, sans plus aucune ligne
qui les cite.

## 6.2 `editions`

Occurrence annuelle / datée d'un événement.

Contrainte : une seule édition par couple `(event_id, year)`.

## 6.3 `event_partners`

Partenaires secondaires d'une édition : nom, logo, site et ordre d'affichage.

Cette table supporte le co-branding / affichage partenaire du prototype sans faire de la gestion partenaire un module B2B central.

## 6.4 `races`

Épreuve d'une édition.

Principales données structurées :

- distance ;
- D+ / D- ;
- date / heure ;
- timezone locale ;
- lieux départ / arrivée ;
- visibilité ;
- statut.

Le GPX source et la géométrie courante sont référencés par pointeurs dédiés.

**Distance et dénivelés synchronisés (migration 0150, décision du 2026-12-12).** La distance,
le D+ et le D- de la fiche ne font qu'un avec les informations officielles `course/distance`,
`course/elevation_gain` et `course/elevation_loss`, dans les deux sens. Publier, corriger ou
restaurer l'une de ces informations met la fiche à jour dans la même transaction (unité lue :
km ou m ; une autre unité ne se devine pas et laisse la fiche telle quelle) ; un retrait ne
touche pas la fiche. Modifier l'un de ces chiffres dans la fiche publie une nouvelle version de
l'information, au nom de son auteur (« Officielle » pour l'organisation, « Validée PLUKA » pour
un admin hors organisation), source « Saisie de l'organisation » ou « Saisie PLUKA » : c'est un
changement officiel comme un autre, signalé aux coureurs, qui ne réécrit jamais leur Plan. Quand
l'information n'existait pas encore, la valeur que la fiche portait jusque-là devient la
version 1, aussitôt remplacée, pour que le coureur lise « avant → après ». Seul un geste humain
publie : une écriture sans utilisateur met la fiche à jour sans rien publier. Un dénivelé
effacé dans la fiche ne retire pas l'information.

## 6.5 `race_start_waves`

Vagues officielles de départ.

Une vague peut être associée à un `race_fact` pour conserver sa provenance.

Depuis 0081 (décision du 2026-11-10), une vague déclarée par l'organisation dans Participants › Vagues l'est toujours : un `race_fact` de catégorie `start`, clé `start/wave/<id>`, versionné. `org_declare_start_wave` et `org_update_start_wave` publient la vague et son information ensemble ; le chemin générique (`revise_race_fact`, retrait) est refusé sur une vague. Depuis 0082, tout départ déplacé par une vague (vague déclarée qui le rattache, heure de sa vague qui change, vague supprimée, changement de vague à la main ou par un fichier) écrit une ligne `participant_start_changes` (avant/après) : e-mail au coureur, et alerte dans son Plan, qu'il referme ou suit en décalant son Plan. Les gestes sur une vague n'enfilent plus l'analyse générique, pour ne pas prévenir deux fois. Seuls les coureurs activés, sans départ personnel, sont prévenus ; l'e-mail part même notifications coupées. `org_delete_start_wave` retire l'information officielle et renvoie ses coureurs à l'heure de l'épreuve.

## 6.6 `race_waypoints`

Points structurants du parcours :

- départ ;
- ravito ;
- eau ;
- contrôle ;
- barrière ;
- assistance ;
- sommet / col ;
- arrivée.

Ils sont partagés par tous les participants.

**Drop bag (migration 0094).** `drop_bag_allowed` dit que l'organisation accepte un drop bag à
ce point. Un drop bag n'est pas offert à chaque ravitaillement : sur un ultra, souvent à un ou
deux points, une base vie. La case s'écrit avec la chaîne, par `set_race_waypoints` (clé
`dropBagAllowed`, absente = faux) ; elle n'entre pas dans l'empreinte qui relance le
prétraitement. Une contrainte l'interdit au départ et à l'arrivée : un sac qu'on y laisse est
un sac de départ ou d'arrivée (décision produit du 2026-11-16).

**Assistance (migration 0098).** `assistance_allowed` dit que l'organisation autorise l'assistance
à ce point, ravitaillements compris (AC-ASST-03, décision produit du 2026-11-17). Elle s'écrit
comme le drop bag, par `set_race_waypoints` (clé `assistanceAllowed`, absente = faux), hors de
l'empreinte, et jamais au départ ni à l'arrivée. Les points de type `assistance` l'ont reçue à la
migration. Un déclencheur refuse un rendez-vous (`assistance_assignments`) ou un sac d'assistance
à un point qui ne l'autorise pas, ou d'une autre course ; si l'organisation la retire ensuite, ce
qui existe reste et l'écran le signale. `race_assistance_rules` n'est pas utilisée.

## 6.7 `race_segments`

Segments déterministes entre waypoints.

Ils portent les caractéristiques utiles aux moteurs :

- distance ;
- D+ / D- ;
- altitude ;
- pente ;
- technicité ;
- ordre.

Les segments virtuels météo sont autorisés pour représenter des checkpoints de Conditions sans modifier les points officiels.

## 6.8 `race_course_geometries`

Versions normalisées de la trace GPX en PostGIS.

La race pointe vers sa géométrie courante via `current_course_geometry_id`.

L'historique de géométrie reste conservé.

## 6.9 Le site de l'événement (0049)

Spécification : `docs/features/EVENT_SITE.md`.

- `event_sites` — un par événement : statut (`draft`, `published`, `suspended`), couleur
  d'accent, police de titres (liste fermée), chemins du logo et de la couverture dans le
  bucket public `event-site-assets` (dépôt par les éditeurs de l'événement, dans son
  dossier — 0051), adresse de contact. Aucune écriture directe : les RPC
  `save_event_site`, `set_event_site_image`, `set_event_site_status` vérifient le rôle du
  geste. Lu en public par `event_site_public(slug)`, qui n'en sort jamais l'adresse de
  contact.
- `event_site_sections` — rubriques des infos pratiques, rattachées à l'événement : un moment
  (avant, pendant, après) et, pour une rubrique de la liste proposée, sa clé (0054).
- `event_site_figures` — chiffres clés, quatre au plus, écrits par l'organisation (0054).
  `event_sites` porte aussi la présentation, le lieu et sept liens utiles en `https`.
- `duplicate_edition` (0059) prépare une édition depuis une autre : épreuves et distances, en
  brouillon, sans informations publiées, traces ni liens d'inscription.
- `event_site_gallery` — photos d'un site, douze au plus (0056). `event_sites` porte le
  fournisseur et l'identifiant de la vidéo, jamais un code d'intégration.
- `event_site_program_items` — programme d'une édition : instant, fuseau, intitulé, lieu
  (0055). Les départs n'y sont pas : ils viennent des épreuves publiques, à la lecture.
- `editions.registration_url`, `races.registration_url` — inscription externe ; celle de
  l'épreuve prime. Enregistrées avec le reste du site par `save_event_site` (0050).
- `editions.registration_opens_at`, `registration_closes_at`, `bib_pickup_starts_at` —
  échéances affichées sur le site, des instants facultatifs ; la clôture doit suivre
  l'ouverture (0159). L'éditeur les saisit à l'heure du lieu, le domaine les convertit.
  Elles font suivre au site le moment des inscriptions, sans rien décider à la place de
  la plateforme d'inscription.
- `races.bib_count` (1 à 100 000) et `races.price_label` (texte libre, 40 caractères) —
  nombre de dossards et tarif tels que l'organisation les annonce, facultatifs (0159).
  Aucun calcul ne les lit : ce sont des informations d'affichage.
- `event_sites.volunteers_text`, `volunteers_contact_name`, `volunteers_email`,
  `volunteers_phone`, `volunteers_photo_path` — bloc bénévoles du site (0159). Sans texte,
  pas de bloc. Ces coordonnées sont **publiques** par choix de l'organisation,
  contrairement à `contact_email`. La photo se dépose par `set_event_site_image`
  (`volunteers`), comme le logo.
- `sources.public_download_at` — diffusion publique d'un document, posée par owner ou admin.
  L'éditeur lit la liste par `event_site_documents(edition)` (0053), réservée aux membres :
  elle dit qu'un fichier existe, jamais où il se trouve.
- `private.event_slug_aliases` — anciens slugs : l'ancien sous-domaine redirige, et un
  ancien slug reste à son événement. Les sous-domaines réservés à PLUKA ne deviennent pas
  des slugs (`private.is_reserved_subdomain`).
- `private.event_site_contact_attempts` — trace sans contenu des envois du formulaire de
  contact, pour la limite de débit ; l'empreinte d'IP est salée par la base
  (`private.event_site_contact_salts`, un sel par jour).
- `private.event_site_contact_messages` — message en attente d'envoi par le worker
  (`submit_event_site_contact`, 0052), effacé une fois envoyé ou abandonné.
- Un fichier de `race-sources` est lisible par tous seulement s'il est celui d'un document
  diffusé d'un site en ligne (policy de 0052) : c'est ce qui permet d'en signer l'adresse.

Le droit d'organisation « site » passe par `private.organization_has_capability` ; en
bêta, toute organisation active l'a.

Demande de présentation organisateur (formulaire de pluka.run/organisateurs, 0152) :

- `private.presentation_request_attempts` — trace sans contenu des demandes, pour la limite
  de débit (3 par heure et par empreinte, 30 par heure en tout) ; même empreinte d'IP salée
  que le formulaire de contact d'un site.
- `private.presentation_requests` — demande en attente d'envoi par le worker
  (`submit_presentation_request`, `email.presentation_request`), effacée une fois envoyée à
  la boîte PLUKA ou abandonnée. Rien n'en est gardé comme prospect. Champs du brief SEO
  du 2026-12-22 (0177) : événement, nom, e-mail obligatoires ; date de l'édition et nombre
  de participants en saisie libre, transmis tels quels ; message facultatif.

Formulaire de contact de pluka.run/contact (0153) : `private.contact_message_attempts` (trace
sans contenu, 5 par heure et par empreinte, 50 par heure en tout) et `private.contact_messages`
(sujet dans une liste fermée, nom facultatif, e-mail, message ; `submit_contact_message`,
`email.contact_message`), effacé une fois envoyé à la boîte PLUKA ou abandonné.

## 6.10 Catalogue des courses et demandes (0166)

`race_catalogue_entries` : `name` (2–160), `search_key` générée (`race_search_key(name)` : sans
casse, accents, espaces ni ponctuation), `city`, `country_code` (2 lettres), `usual_month`
(1–12), `website_url` (http/https), `event_id` (fiche PLUKA, `on delete set null`),
`import_label`, `created_by`. Unicité sur `(search_key, coalesce(country_code, ''))`. Une
entrée liée à un événement ne sort plus de la recherche du catalogue : c'est la fiche qui
s'affiche.

`race_requests` : `user_id` (cascade), `catalogue_entry_id` **ou** `requested_name` (+
`requested_website`, `requested_month` ramené au premier jour), `status`
`pending | ready | declined`, `event_id`. Une seule demande par coureur et par entrée du
catalogue.

Fonctions : `search_events` et `search_race_catalogue` (security invoker), `request_catalogue_race`
et `request_unlisted_race` (security definer, rendent `requested` ou `limited`, dix demandes
nouvelles par 24 h), `admin_import_race_catalogue` (journalisée, 2 000 lignes au plus) et
`admin_list_race_catalogue`.

File et avis (0167) : `admin_list_race_requests` regroupe par `catalogue:<id>` ou
`name:<race_search_key>` ; `admin_resolve_race_requests` (événement publié exigé, demandes
`ready`, entrée du catalogue reliée, un avis par demande) et `admin_decline_race_requests`,
journalisées. `private.race_request_notices` (`pending | sent | failed | cancelled`,
tentatives, une par demande) ; outbox `email.race_request_ready`, fonctions
`worker_claim/complete/fail_race_request_notice`.

Fiche à valider (0168) : `private.race_request_drafts` (`group_key` clé primaire,
`event_id` supprimé avec l'événement, auteur, date) lie une course demandée à la fiche
créée pour elle. `admin_create_event_for_race_request(p_group_key, p_payload)` appelle
`admin_create_event` (mêmes contrôles), reprend le pays du catalogue et pose le lien en une
transaction ; une seule fiche par course (55000), une demande en attente exigée (P0002),
journalisée `race_request.draft`. `admin_list_race_requests` rend aussi
`draft_event_id`, `draft_event_name`, `draft_event_status`.

Découverte assistée (0169) : `private.race_request_discoveries` (groupe, site, état
`deferred | queued | running | done | failed | superseded`, lancée par la première demande
ou par un administrateur, proposition `jsonb`, modèle, version de consigne, empreinte des
pages lues, pages lues ≤ 12 (0172), code d'échec, tentatives). Une seule découverte vivante par
course (index unique partiel). Déclencheur `race_requests_start_discovery` à l'insertion
d'une demande en attente ; plafond `private.race_discovery_daily_left()` (20 lancements
automatiques par jour de Paris) ; `private.release_deferred_race_discoveries()` chaque heure
(pg_cron). Outbox `source.propose` → `pluka_sources`. Fonctions `admin_launch_race_discovery`
(journalisée `race_request.discover`, hors plafond), `admin_get_race_discovery`,
`worker_begin/complete/fail_race_discovery` ; `admin_list_race_requests` rend
`discovery_status`. La proposition (`packages/sources`, `race-proposal-1.0.0`) ne garde que
les valeurs dont la phrase figure sur la page citée.

Signaux de la lecture (`race-proposal-1.3.0`, sans migration) : une valeur de la proposition
peut porter `notes`, codes calculés par `verifyRaceProposal` à partir des pages lues
(`past_edition_page`, `race_not_named`). Le niveau de vérification affiché se calcule à la
lecture (SOURCES_EXTRACTION §11.2, `draft-check-1.0.0`) ; il n'est pas stocké.

Depuis le catalogue (0174) : `admin_launch_race_discovery` et
`admin_create_event_for_race_request` acceptent aussi `catalogue:<id>` sans demande en
attente, tant que l'entrée n'a pas de fiche ; `admin_list_race_catalogue` rend la fiche en
brouillon liée (`draft_event_id`) et l'état de la dernière lecture (`discovery_status`). À sa
publication, une fiche liée à `catalogue:<id>` pose `race_catalogue_entries.event_id` si
l'entrée n'en a pas (déclencheur `link_catalogue_entry_on_publish`), demandes ou non.

Après la fiche (0172) : `admin_launch_race_discovery` accepte aussi une course dont la fiche
existe (`race_request_drafts`), même sans demande en attente ; le site officiel de
l'événement s'ajoute aux sites connus. `admin_get_event_race_discovery(event_id)` rend la
course demandée d'un événement, son site connu et sa dernière lecture.

---

# 7. Sources, snapshots et faits versionnés

Ce domaine est central pour la confiance PLUKA.

```mermaid
flowchart LR
  SRC[Source] --> SNAP1[Snapshot v1]
  SRC --> SNAP2[Snapshot v2]

  SNAP2 --> PARSE[Extraction run / parser]
  PARSE --> BLOCKS[Blocks]
  BLOCKS --> CHUNKS[Chunks]
  CHUNKS --> CAND[Fact candidates]
  CAND --> REVIEW[Human review]

  FACT[RaceFact stable] --> FV1[Fact version 1]
  FACT --> FV2[Fact version 2]

  SNAP1 --> PROOF1[FactSource]
  PROOF1 --> FV1
  SNAP2 --> PROOF2[FactSource]
  PROOF2 --> FV2

  FACT -->|current_version_id| FV2
  SRC -->|current_snapshot_id| SNAP2
```

## 7.1 `sources`

Objet source stable : URL, PDF, GPX, fichier, saisie manuelle ou entrée organisation.

Une source possède un `current_snapshot_id`.

La nomenclature SQL historique (`url`, `pdf`, `gpx`, `file`, `manual`, `organizer_input`) est conservée. Le domaine mappe ces valeurs vers les concepts de `SOURCES_EXTRACTION.md` sans créer une seconde modélisation parallèle.

## 7.2 `source_snapshots`

Version immuable du contenu d'une source.

Un nouveau téléchargement ou une nouvelle version d'une page crée un nouveau snapshot.

Le snapshot n'est jamais modifié après création.

Il conserve explicitement les métadonnées de capture connues au moment de l'acquisition :

- `content_hash` ;
- `content_type` ;
- `size_bytes` ;
- URL finale après redirection ;
- statut HTTP lorsque pertinent ;
- `retrieved_at`.

Les versions de parser / chunker ne sont volontairement **pas** stockées comme état mutable du snapshot : elles appartiennent aux runs privés de traitement.

## 7.3 Parsing privé : blocks et chunks

Le schéma `private` contient désormais :

- `source_blocks` ;
- `source_chunks` ;
- `source_chunk_blocks` ;
- `extraction_runs`.

Un même snapshot peut être retraité par une nouvelle version de parser / chunker sans écraser l'ancien résultat.

Les versions suivantes sont persistables :

```text
engine_version
parser_version
chunker_version
prompt_version
embedding_model
embedding_version
schema_version
```

Les blocks / chunks conservent les informations de localisation nécessaires : page, chemin de section et locator structuré.

## 7.4 `race_facts`

Identité stable d'une information métier.

Exemple :

```text
race_id = Wild 70 2026
fact_key = equipment.waterproof_jacket
```

`race_facts` ne contient pas directement la valeur publiée. Il pointe vers sa version courante.

Retrait (0043) : `archived_at` posé par un geste humain ; le fact et ses versions
disparaissent des lectures publiques, rien n'est effacé, et la restauration lève
`archived_at`. Les changements portent un `race_change_events.change_kind`
(`published`, `revised`, `retired`, `restored`) ; un retrait n'a pas de version d'arrivée.

## 7.5 `race_fact_versions`

Version sémantique d'un fait.

Une version contient :

- valeur texte / numérique / JSON ;
- unité ;
- niveau de confiance ;
- statut de workflow ;
- validation ;
- publication ;
- version remplacée.

Le **payload métier** d'une version est immuable. Une correction crée une nouvelle version.

Le workflow peut faire évoluer une version de draft vers validated/published sans modifier son payload.

## 7.6 `fact_sources`

Provenance exacte d'une version de fait :

- snapshot ;
- page ;
- section ;
- article ;
- extrait ;
- `locator` structuré lorsque disponible.

La provenance est attachée à une **version**, pas simplement au fait stable.

## 7.7 Candidats et preuves multiples

Un candidat d'extraction reste dans `private.fact_candidates`.

`private.fact_candidate_evidence` permet de rattacher **plusieurs preuves** au même candidat : chunks, blocks, page, section, locator et extrait.

Le lifecycle candidat supporte :

```text
detected
needs_review
accepted
rejected
duplicate
conflict
```

Aucun de ces états ne transforme automatiquement le candidat en RaceFact publié.

`rejected` et `duplicate` n'effacent rien. Une proposition écartée par erreur se remet en revue
(0170, `reopen_fact_candidate`, acte `reopen`, audit `fact.reopen`) : elle revient en
`needs_review`, ou en `conflict` avec un nouveau `conflict_reports` ouvert si elle contredit la
valeur publiée du moment. `list_discarded_fact_candidates` les liste pour la revue, avec la même
condition d'accès que `list_fact_candidates_for_review`. C'est le seul retour possible :
`decide_fact_candidate` refuse un candidat déjà tranché (0171).

## 7.8 Conflits

`private.conflict_reports` conserve le conflit, sa résolution éventuelle, une note et la `RaceFactVersion` résultante si applicable.

Une source plus récente est un signal de revue, jamais une autorité automatique.

## 7.9 Niveau « Officielle »

Une version `official` doit être validée par une organisation autorisée.

Une source publique officielle consultée par PLUKA peut donner une donnée `pluka_validated`, mais cela ne signifie pas automatiquement que l'organisation utilise PLUKA.

## 7.10 `private.event_discoveries` — inventaire d'un site officiel (0040, 0042)

Inventaire du site officiel d'un événement, sans IA (SOURCES_EXTRACTION §11.1) : pages
lues et documents liés, proposés à l'analyse à l'étape 4 de la création.

```text
id, event_id (obligatoire), requested_by_user_id, site_url, final_url
status            queued | running | ready | failed
error_code        code technique, jamais un message du fournisseur
pages_read        nombre de pages HTML lues (≤ 15)
discovery_version
inventory         jsonb au schéma contrôlé : siteTitle, pages[], documents[]
created_at, updated_at, completed_at
```

Créé dans la transaction de création de l'événement quand un site est donné, ou par une
relance. `inventory` n'est jamais une donnée publiée. Schéma privé : lecture et écriture
par fonctions `security definer` seulement (§25).

Les documents déposés depuis un poste (PDF) vont dans le bucket privé `race-sources`, sous
`editions/<edition_id>/documents/<sha256>.pdf` ; ils deviennent une `source` de type `pdf`
dont le snapshot est créé au dépôt.

# 8. Informations structurées de course

Certaines informations doivent être facilement interrogeables par les moteurs. Elles disposent donc de tables spécialisées tout en conservant un lien vers les faits.

## 8.1 `race_cutoffs`

Barrières horaires structurées.

## 8.2 `race_assistance_rules`

Règles d'assistance globales ou par point.

## 8.3 `equipment_items`

Catalogue canonique de matériel.

**Non utilisé (décision produit du 2026-10-08, migration 0045).** Pas de catalogue : chaque événement nomme son matériel comme son règlement l'écrit, et un rapprochement imposé bloquerait la saisie. La table reste en place, vide.

## 8.4 `race_equipment_requirements`

Exigences de course : obligatoire, conditionnel, recommandé.

**Non utilisé (même décision).** Le matériel d'une épreuve est porté par des `race_facts` de catégorie `equipment`, pour hériter des versions immuables, du retrait, de la preuve et du signal d'impact :

- `race_facts.fact_key` = `equipment.<slug du nom>` — une clé de rapprochement contre les doublons, pas une normalisation ;
- `race_fact_versions.value_text` = le nom, tel que l'organisation l'écrit ;
- `race_fact_versions.value_json` = `{ "requirement": "mandatory" | "conditional" | "recommended", "condition": texte | null, "detail": texte | null }`. Un conditionnel porte sa condition (SOURCES_EXTRACTION §82). Une version sans `requirement` — matériel extrait sans exigence précisée — se lit « non précisée », jamais « obligatoire ».

La saisie (`add_race_equipment`, plusieurs épreuves d'une même édition en un geste) et la correction (`revise_race_equipment`, version N+1) ont l'autorité des autres gestes sur une information (0043). La correction générique `revise_race_fact` refuse le matériel : elle effacerait sa structure. Une saisie a pour source une source sans document par édition : `organizer_input` « Saisie de l'organisation » quand un éditeur de l'organisation saisit, `manual` « Saisie PLUKA » pour l'équipe PLUKA.

**Matériel lu dans les sources (décision produit du 2026-10-15, migration 0046).** Les documents et pages web de l'événement suivent la chaîne d'extraction habituelle (AGENTS §13) : l'extraction propose un candidat `equipment` avec la même clé `equipment.<slug>` que la saisie (`equipmentFactKey`, `@pluka/contracts`) et la même structure en `value_json` ; la revue montre l'exigence lue et l'exigence publiée, et le relecteur publie l'exigence choisie — ou « non précisée par la source ». Un candidat dont l'exigence diffère de la version publiée est une contradiction (§38) ; une exigence que le document ne dit pas n'en est pas une. Toute version de matériel qui porte une structure la porte bien formée, quel que soit le chemin d'écriture (trigger `check_equipment_version`).

**Gestion depuis l'événement (décision produit du 2026-10-15, migrations 0047, 0048).** Le matériel se règle sur l'écran de l'événement, pour l'édition courante, dans un tableau : une ligne par pièce (sa clé), une colonne par épreuve, et une exigence par case — non concernée, recommandé, conditionnel, obligatoire. Les clics forment un brouillon ; `save_edition_equipment` l'applique en une transaction, case par case, par les gestes existants : ajout (0045), correction en version N+1 (0045), retrait et restauration (0043). Une ligne porte un nom, une condition et une précision communs ; la condition ne s'écrit que dans les cases conditionnelles. Une case vidée retire l'élément (l'historique reste) ; réglée à nouveau, il est restauré. Une exigence inconnue (source muette) s'affiche « à préciser » et n'est jamais envoyée telle quelle. La fiche épreuve lit son matériel et renvoie à l'événement. `set_edition_equipment` (0047, une seule exigence pour les épreuves cochées) est retirée par 0048.

## 8.5 `race_aid_station_items`

Contenu structuré d'un ravitaillement lorsque l'information est suffisamment fiable.

Ces éléments peuvent alimenter le moteur Nutrition.

## 8.6 `race_notices`

Informations / décisions officielles à forte visibilité :

- sécurité ;
- kit froid / matériel ;
- météo ;
- modification de parcours ;
- départ ;
- transport ;
- annulation.

Une `race_notice` porte explicitement son niveau de confiance. Une notice `official` exige une organisation émettrice ; une notice PLUKA issue de sources publiques reste `pluka_validated`.

Une notice autorisée à être publique est visible indépendamment de l'entitlement premium : une information de sécurité officielle ne doit jamais être retenue derrière un paywall.

---

# 9. Participation personnelle à une course

## 9.1 `participant_races`

Pivot entre une Race et un coureur.

Il peut exister avant création d'un compte dans le cas d'un import organisateur.

Il contient uniquement la couche d'inscription / rattachement :

- user éventuel ;
- email d'invitation ;
- snapshot prénom / nom ;
- dossard ;
- vague ;
- départ personnel ;
- date d'inscription vérifiée (`registered_on`) ;
- état de préparation (`preparation_state`) ;
- devenir de la participation (`status`).

`registered_on` (0083) est un jour, pas un instant : celui qu'apporte un import
organisateur. Il fonde l'éligibilité early bird (`00_PRODUCT_SPEC` §6.5.3). Nul, la date
de référence est `created_at`, dite déclarative ; aucune colonne ne la recopie. Une fois
posé, un fichier ne le déplace plus (§29.1) ; une participation sans date vérifiée prend
celle du fichier. Comme le reste de la liste, la colonne n'est lue que côté serveur.

La date de référence et son origine (`verified` / `declared`, jour lu dans le fuseau de
l'épreuve) sont calculées en base par `private.registration_reference` (0084), pour que
l'écran montre ce que le tarif utilisera. Elles sont visibles par l'organisation dans sa
liste de participants, et par le support PLUKA sur la fiche d'un utilisateur et dans la
liste d'une édition ; ces deux lectures du support sont journalisées (`03_PRIVACY_RLS`
§104).

Il ne contient pas le Plan, la Nutrition ou l'Assistance.

Cette séparation est indispensable pour permettre à l'organisation de gérer une liste d'inscrits sans accéder à la préparation privée.

## 9.2 `participant_race_settings`

Préférences personnelles propres à la course :

- objectif ;
- état Assistance ;
- Nutrition active ;
- préférences d'affichage ;
- notifications de changement officiel.

`notifications_enabled` vaut **vrai par défaut** : `SOURCES_EXTRACTION.md` §46 fait de
l'information la règle, et personne ne va chercher un réglage dont il ignore l'existence.
Se taire est donc un choix explicite du coureur.

La préférence ne coupe que l'envoi. `participant_change_impacts` continue d'être écrit et
reste lisible dans l'application, qui est le canal ne dépendant ni d'un fournisseur email,
ni d'un réglage. Couper la notification coupe le message, jamais l'information.

## 9.3 Cycle de vie — deux axes distincts

Une participation porte deux informations qui ne décrivent pas la même chose, et qui ne
sont jamais dérivées l'une de l'autre.

| Colonne | Question à laquelle elle répond | Valeurs |
| --- | --- | --- |
| `preparation_state` | Où en est le coureur dans sa préparation ? | `to_prepare`, `preparing`, `ready` |
| `status` | Qu'est devenue sa participation ? | `active`, `finished`, `dns`, `dnf`, `archived` |

Un coureur peut être `ready` et finir en `dnf` : sa préparation était complète, sa course ne
s'est pas terminée. Dériver une colonne de l'autre écraserait cette distinction et ferait
perdre l'information « il était prêt ».

`dns`, `dnf` et `finished` sont des faits de course, pas des états de préparation. Ils
appartiennent exclusivement à `status`. Symétriquement, `archived` n'a rien à voir avec la
préparation : sortir une participation de la circulation est un geste d'administration.

### Écritures

- `preparation_state` est écrit par le coureur, au fil de sa préparation.
- `status` est écrit à l'inscription (`active`), après la course (`finished`, `dns`, `dnf`),
  puis à l'archivage.
- Aucun chemin d'écriture ne calcule l'une à partir de l'autre.

L'ordre des états n'est contraint sur aucun des deux axes. §11 de `00_PRODUCT_SPEC.md` décrit
une vue, pas un workflow : un coureur qui a saisi un DNF par erreur doit pouvoir le corriger.

### Affichage

`Ma saison` combine les deux axes. Une participation `archived`, `dns` ou `dnf` n'affiche plus
son état de préparation : il n'a plus d'objet.

Aucune table « season » spécifique n'est nécessaire dans la V1.

Décidé le 2026-12-04 (0126, 0127 ; 00_PRODUCT_SPEC §11, §23). `status` s'écrit par le bilan
après-course (`save_post_race_review`). `preparation_state` ne s'écrit que par la déclaration du
coureur (`set_preparation_ready`) : `ready`, ou `to_prepare` quand il revient dessus. Ma saison
lit l'état d'une participation active ainsi : « Prête » si `ready`, sinon « En préparation »
quand un Plan actif existe, sinon « À préparer ». `preparing` n'est pas écrit.

## 9.4 Création d'une participation

Un coureur ne peut se rattacher lui-même qu'à une épreuve `published` dont l'édition et
l'événement sont diffusés, et dont la visibilité est `public` ou `unlisted` — `private`
réserve les participations à un import ou à une invitation organisateur
(`03_PRIVACY_RLS.md` §17). Une épreuve inatteignable répond « introuvable », jamais
« interdit ».

Une course `cancelled` n'accepte **aucune nouvelle participation** : `createParticipantRace`
est refusé (`00_PRODUCT_SPEC.md` §4.1).

La réclamation d'une invitation reste en revanche autorisée. Un coureur invité avant
l'annulation peut encore rattacher son compte : la participation existe déjà, et la
réclamation ne fait que la relier à un utilisateur. La bloquer laisserait des données
orphelines et priverait le coureur de l'accès à sa propre préparation, que §4.1 protège
explicitement.

Le refus ne concerne donc que la création. Une participation existante n'est jamais dégradée
par une annulation — objectif, état de préparation, Plan, Nutrition et Assistance compris.

---

# 10. Entitlements

## 10.1 `entitlements`

Les droits commerciaux ne sont pas codés dans des booléens dispersés.

Les trois entitlements commerciaux V1 restent :

```text
race_pass
plus
organizer_included
```

Le Free est implicite.

Chaque entitlement conserve :

- son origine ;
- son `scope_type` (`global` ou `participant_race`) ;
- les références user / participation / organisation applicables ;
- début / fin ;
- statut ;
- référence externe ;
- révocation et raison éventuelle.

### Scope

- `plus` : global utilisateur ;
- `race_pass` : participation précise ;
- `organizer_included` : participation précise + organisation financeuse.

Le resolver serveur reste la source de vérité fonctionnelle.

### Droits accordés par le support (0161)

- `grant_reason` : raison interne d'un droit `source = support`, obligatoire pour cette source (contrainte `entitlements_support_reason_check`, 1 à 500 caractères). Lue par l'équipe PLUKA, jamais par le résolveur ni par le coureur.
- `granted_by_user_id` : membre de l'équipe qui a accordé le droit (`on delete set null`).

Écritures, réservées à un admin PLUKA (Support exclu), chacune au journal sans le texte de la raison : `admin_grant_support_entitlement` (Race Pass sur une participation du compte, ou le Pass Saison global ; date de fin future obligatoire ; refusé si la course ou le compte est déjà couvert), `admin_set_support_entitlement_end` (prolonger ou avancer la fin d'un droit `support` en cours), `admin_revoke_support_entitlement` (raison obligatoire, dans `revoke_reason`). Un droit d'une autre source ne se modifie pas par ces fonctions.

### Échéance

Un droit dont `ends_at` est passé reste `active` en base ; le résolveur l'ignore (04_ENTITLEMENTS §22) et la fiche admin le rend `expired`. Depuis 0161, le déclencheur `trg_entitlements_close_lapsed` le passe à `expired` juste avant l'insertion d'un droit de même nature et de même portée (même compte pour le Pass Saison, même participation sinon) : les index uniques d'un droit actif ne bloquent plus l'achat qui suit un droit échu.

## 10.2 `beta_access_grants`

L'accès testeur est volontairement séparé des trois produits commerciaux.

Un grant bêta peut être :

```text
global
participant_race
```

avec dates, statut, motif et révocation.

Cette séparation évite de modifier artificiellement Free ou de créer un faux produit commercial `beta`.

Écritures (0073) : `admin_grant_beta_access` ouvre un accès **global** à une liste d'adresses jusqu'à une date de fin obligatoire, ou le prolonge s'il est en cours ; `admin_revoke_beta_access` le retire avec sa raison. Une adresse sans compte est gardée dans `private.beta_access_reservations`, et l'accès s'ouvre à la création du compte. Réservé à un `pluka_admin`, inscrit au journal sans adresse. Le coureur lit ses propres accès sous RLS.

## 10.3 `purchases`

Historique minimal de transaction commerciale distinct de l'entitlement résultant.

Il conserve notamment :

- user ;
- `product_key` stable ;
- participation éventuelle ;
- provider ;
- statut ;
- montant / devise lorsque disponibles ;
- références checkout / payment / customer ;
- entitlement créé ;
- timestamps paiement / remboursement.

Le moteur d'autorisation ne dépend jamais du prix payé.

Depuis 0088 : `channel` (`app` ou `organizer_link`), `organization_id` et `referral_code_id`
portent l'attribution du canal A, recopiée de la participation à la création de l'achat. Un
seul achat `pending` par participation (`ux_purchases_pending_race_pass`) : un second clic
reprend le premier. Un paiement confirmé alors que la course est déjà couverte reste `paid`,
sans droit, avec `metadata.conflict = true` : à rembourser.

Le produit (`race_pass`, prix unique depuis 0175) et le montant sont décidés en base par
`start_race_pass_purchase` ; le client ne transmet ni prix, ni date, ni éligibilité. Le droit naît dans `billing_record_checkout_event`,
idempotent par `(provider, provider_event_id)` dans `private.billing_webhook_events`.

**Point ouvert :** `purchases.user_id` est en `on delete cascade` depuis 0001 : supprimer un
compte supprime ses achats, alors que les pièces comptables se conservent en principe dix ans.
À trancher avant d'encaisser.

## 10.3.0 `billing_products` — le catalogue

Prix TTC en centimes par clé produit, grille du 2026-12-16 (0175) : `race_pass` 990,
`plus_annual` 3 490 et `plus_monthly` 690 (Pass Saison, même droit `plus`). `race_pass_early`
(0088) est inactif : l'early bird est retiré, la ligne reste pour les achats qui la citent. Le
Pass Édition n'est pas au catalogue (couverture activée dans l'admin). Le domaine ne connaît que
les clés (§72). `get_plus_offer()` (0090, 0175) en lit les prix annuel et mensuel pour l'écran
d'offre, avec le Pass Saison déjà actif du coureur de la session ; lecture seule, le catalogue
reste fermé au client.

## 10.3.0.1 `private.billing_webhook_inbox` — les livraisons du webhook

Le Route Handler de l'application dépose le corps brut et la signature (0089) ; il n'a pas la
clé de service et ne décide rien. Le worker vérifie la signature avec l'adaptateur du
prestataire, puis applique. `status` : `received`, `processed`, `rejected` ; `result` garde
la réponse de la base ou le motif du rejet. Le dépôt passe par l'outbox
(`billing.webhook_received` → file `pluka_billing`).

## 10.3.1 `partner_sale_lines` — canal B (retiré)

> **Retiré par 0176 (grille du 2026-12-16).** `editions.partner_sales_enabled` est toujours
> faux (contrainte `editions_partner_sales_retired`) et `admin_set_edition_partner_sales`
> n'existe plus : un fichier qui porte la colonne Option PLUKA n'enregistre aucune vente.
> La table, la colonne et la source `partner_sale` restent pour l'historique ; un droit déjà
> accordé ne se retire pas. La description ci-dessous est celle de 0086.

Une vente de l'option « Prépa PLUKA » encaissée par l'organisation dans son formulaire
d'inscription (`00_PRODUCT_SPEC` §6.5.5, 0086). C'est la trace commerciale d'un Race Pass
`partner_sale`, qui n'a pas de `purchase` (`04_ENTITLEMENTS` §71), et la base de la
facturation de l'organisation au prix de cession, fixé par contrat hors de cette base.

- une ligne par référence d'export dans l'organisation (`unique (organization_id,
  external_reference)`) : un fichier rejoué ne crée rien (E46) ;
- `status` : `pending` tant que la participation n'a pas de coureur, `granted` quand le Race
  Pass est né (`entitlement_id`), `conflict` quand la participation avait déjà un Race Pass
  actif (E47) ; l'organisation rembourse ;
- `participant_race_id` passe à nul si la participation disparaît : la vente, elle, a eu lieu ;
- lue et écrite uniquement par les fonctions de 0086 ; aucune policy.

Le Race Pass naît à l'import si la participation a déjà un coureur, sinon à l'activation de
l'invitation, qui reporte la ligne sur la participation du coureur en cas de fusion. Il porte
`source = partner_sale`, l'organisation et la référence (contrainte
`entitlements_partner_sale_traced`, §69).

`editions.partner_sales_enabled` ouvre le canal, par PLUKA seul (trigger), et exclut
`participants_included` (contrainte) : un coureur ne paie pas ce que son organisation lui
offre. Fermé, les colonnes Option PLUKA et Référence du fichier sont lues mais rien n'en sort.

## 10.3.2 `organization_referral_codes` — canal A

Le code d'une édition, porté par le lien que l'organisation met dans sa confirmation
d'inscription (`00_PRODUCT_SPEC` §6.5.4, 0087). Un par édition (`edition_id` unique), créé
avec elle par trigger, et pour les éditions d'un événement rattaché plus tard à une
organisation. Lisible (`LES9CLOCHERS27`), unique, `^[A-Z0-9]{4,24}$`. `active` : PLUKA seul
le coupe ; couper ne retire rien de ce qui est déjà attribué. Aucune policy : lu et écrit
par les fonctions de 0087.

`participant_races.referral_code_id` porte l'attribution : posée une fois, par
`attach_participant_race`, quand le coureur valide sa course avec un code valide de
l'édition ; jamais exposée au client. L'achat la reportera sur le `purchase`
(`04_ENTITLEMENTS` §73.1) ; la commission se calcule dans Billing, hors de cette base.

## 10.4 `entitlement_usage`

Ledger idempotent des usages consommant un quota.

V1 l'utilise notamment pour les **2 sorties liées** Race Pass / Pass Édition.

Règle importante :

> supprimer une Outing ne restitue pas automatiquement un usage consommé.

Le quota n'est donc plus déduit du simple nombre de sorties actuellement présentes.

## 10.5 Webhooks billing privés

`private.billing_webhook_events` conserve l'identité des événements provider déjà reçus afin de rendre le traitement idempotent.

Le payload brut n'est pas une donnée métier publique.

## 10.6 Historique

Entitlements, purchases et usages restent auditables même après expiration / révocation selon la politique de rétention.

# 11. Plan de course

```mermaid
flowchart LR
  PR[ParticipantRace] --> RP1[RacePlan v1]
  PR --> RP2[RacePlan v2 active]
  RP2 --> PW[Plan waypoints]
  RP2 --> PS[Plan segments]
  RP2 --> PC[Cutoff statuses]
  RP2 --> DEP[Fact version dependencies]
```

## 11.1 `race_plans`

Une modification / régénération significative produit une version de Plan.

Le Plan conserve :

- version moteur ;
- objectif initial ;
- objectif actuel ;
- arrivée calculée ;
- snapshot / hash d'entrée.

Une seule version peut être `active` par participation.

## 11.2 `plan_waypoints`

Projection personnelle d'un waypoint officiel :

- ETA ;
- temps écoulé ;
- arrêt ;
- verrou ;
- note.

## 11.3 `plan_segments`

Durée prévue de chaque segment, avec indication d'override manuel.

## 11.4 `plan_cutoff_statuses`

Résultat calculé des marges barrières pour une version de Plan.

## 11.5 `plan_version_dependencies`

Table essentielle pour les changements officiels.

Elle mémorise **les versions exactes de RaceFacts** utilisées par un Plan.

Ainsi, lorsqu'une nouvelle version d'un fait est publiée, PLUKA peut savoir quels Plans ont été construits sur une ancienne version et doivent être signalés comme potentiellement impactés.

Un changement officiel ne modifie jamais silencieusement un Plan.

---

# 12. Changements officiels

## 12.1 `race_change_events`

Événement de publication représentant le passage d'une version de fait à une autre.

## 12.2 `participant_change_impacts`

Liste technique des préparations potentiellement concernées et module affecté :

- Plan ;
- Préparation ;
- Nutrition ;
- Assistance ;
- Course ;
- Conditions.

Cette table est personnelle / technique.

L'organisation ne doit recevoir que des **agrégats** du type :

> 638 préparations concernées, 487 changements consultés.

Elle ne doit pas lire les comportements détaillés individuels.

---

# 13. Préparation

## 13.1 `tasks`

TODO utilisateur ou PLUKA.

Une tâche peut être générée à partir d'un changement officiel, de Nutrition ou des Conditions.

Une suggestion PLUKA (0097) n'est une ligne qu'une fois ajoutée aux tâches du coureur
(`dismissed_at` nul) ou écartée (`dismissed_at` posé) : `origin = 'pluka'`, `suggestion_key`
(`plan`, `gpx`, `mandatory_equipment`, `bag:<id>`), unique par participation. La retirer de ses
tâches, ou « Réafficher » les suggestions écartées, efface la ligne. Une ligne dont la suggestion ne vaut plus (sac
supprimé, Plan construit) n'est ni affichée ni comptée.

## 13.2 `participant_equipment`

État personnel du matériel pour une course.

Une ligne peut provenir :

- d'une exigence officielle ;
- du coureur ;
- d'une suggestion PLUKA ;
- d'une suggestion Conditions.

Le `origin` est important : une suggestion ne doit jamais devenir matériel obligatoire.

**Checklist (migration 0091).** Une ligne officielle référence le `race_fact` de catégorie
`equipment` de sa course (`race_fact_id`, stable d'une version à l'autre : corriger l'intitulé
ne décoche rien), avec l'origine `official_requirement` ; une ligne personnelle porte un
`custom_label` (1 à 120 caractères) et l'origine `personal`. Exactement un sujet par ligne,
une seule ligne par pièce officielle et par participation. Un trigger refuse un fact d'une
autre course ou qui n'est pas du matériel. L'application n'utilise que deux états : `packed`
(« prêt ») et `planned`. `equipment_item_id` et `source_requirement_id` (0001) restent pour
l'historique et ne sont plus écrits.

## 13.3 `bags` / `bag_items`

Sacs de départ, drop bag, Assistance, arrivée.

Les contenus peuvent référencer :

- matériel ;
- produit Nutrition utilisateur ;
- texte libre.

**Sacs (migrations 0095, 0096).** Un sac de départ et un sac d'arrivée par participation, un
drop bag et un sac d'assistance par point (index uniques : accepter deux fois une suggestion ne
crée qu'un sac) ; les sacs `other` sont libres. Un trigger vérifie le point : de la course de la
participation, `drop_bag_allowed` pour un drop bag (0094), de type `assistance` pour un sac
d'assistance, aucun pour départ, arrivée et `other`. Un point retiré met `race_waypoint_id` à
nul sans faire échouer la réécriture du parcours ; l'écran signale le sac détaché.

Les éléments repris de la checklist ou de « Mon matériel » sont **copiés** par leur intitulé
(`item_type = 'free_text'`), sans lien : les coches d'un sac sont indépendantes de la checklist
(décision produit du 2026-11-16). `equipment_item_id` reste pour l'historique.

`bag_suggestion_dismissals` (participation, clé) retient les suggestions écartées (« Pas
besoin ») : `start`, `finish`, `drop_bag:<point>`, `assistance:<point>`. Effacée avec la
préparation d'une participation détachée, incluse dans l'export (0096).

---

# 14. Sorties personnelles

## 14.1 `outings`

Objet personnel distinct d'une Race.

Il contient :

- nom ;
- GPX ;
- géométrie ;
- distance ;
- D+ / D- ;
- durée prévue ;
- date / heure facultative ;
- conditions manuelles ;
- lien facultatif vers une course.

Le lien vers `participant_races` permet de représenter les sorties test Race Pass / Pass Édition.

Précisé le 2026-12-02 (migration 0120) :

- le fichier GPX n'est pas conservé : il est lu à la création, et la sortie garde sa géométrie (une `LineStringZ` ramenée à un point tous les 5 m), sa distance et son D+ / D- ;
- le jour (`planned_date`) et l'heure de départ (`planned_start_datetime`) sont séparés : un jour sans heure est possible, une heure sans jour ne l'est pas (`outings_start_has_date`) ;
- `manual_conditions` est un objet dont les seules clés possibles sont `hot`, `cold` et `night` ; le nom fait 1 à 120 caractères ;
- les écritures passent par trois fonctions : `create_outing` écrit la sortie, ses points et, pour une sortie liée qui se compte, la ligne de quota (§14.5), dans une seule transaction ; `update_outing` modifie nom, jour, heure, durée et conditions, et réécrit les points ; `outing_track` (invoker, donc sous RLS) rend les coordonnées de la trace à son propriétaire ;
- la suppression reste directe, par le propriétaire.

## 14.2 `outing_waypoints`

Points personnels simples : eau, ravito, sommet, col, autre.

Ils portent également le temps de passage prévu lorsque les données nécessaires sont disponibles.

Précisé le 2026-12-02 (0120) : une sortie a un départ et une arrivée, au plus un de chaque (index uniques partiels), et les points du coureur entre les deux. Les heures de passage viennent du moteur Plan, qui répartit la durée visée sur le relief, sans arrêt ni barrière ; sans heure de départ, seule la durée depuis le départ est connue. Un nom de point fait 1 à 80 caractères. Les points sont réécrits par `update_outing` : un point gardé garde son identifiant.

## 14.2 bis Nutrition d'une sortie

Décidé le 2026-12-03 (migration 0121 ; 00_PRODUCT_SPEC §19.3) : une sortie a au plus une stratégie, la ligne de `nutrition_plans` dont `outing_id` est la sortie (`ux_nutrition_plan_outing`, 0001). `save_outing_nutrition` l'écrit ou la remplace après avoir vérifié que la sortie et chaque produit choisi appartiennent au coureur ; `disable_outing_nutrition` la désactive en gardant ses réglages. Placement, densité et réserve gardent leurs valeurs par défaut (intelligent, auto, 0). Le droit de régler (`outing.edit`) se décide dans le domaine. Aucune prise n'est stockée : le moteur recalcule la stratégie à la lecture, sur la durée et les points actuels de la sortie ; `input_hash` et `input_snapshot` gardent l'entrée du dernier réglage. La stratégie d'une course liée n'est jamais écrite. L'export du compte la donne avec la sortie.

## 14.3 `outing_equipment`

Checklist matérielle légère d'une sortie.

Décidé le 2026-12-03 (migration 0123 ; 00_PRODUCT_SPEC §19.3 bis) : une pièce est un intitulé libre (`custom_label`, 1 à 120 caractères), prête (`packed`) ou non (`planned`) ; `equipment_item_id` (catalogue inutilisé) n'est jamais écrit. Une sortie ne porte pas deux fois la même pièce (`ux_outing_equipment_label` sur `lower(btrim(custom_label))`). `add_outing_equipment(sortie, intitulés)` (invoker, sous la RLS du propriétaire de 0005) ajoute plusieurs pièces décochées en ignorant celles déjà présentes : un double envoi n'ajoute rien. Reprendre le matériel d'une course liée en lit les facts de matériel publiés et le matériel personnel de la participation, puis les copie : la course n'est pas écrite. Le droit de modifier la sortie (`outing.edit`) se décide dans le domaine. L'export du compte donne le matériel avec la sortie.

## 14.4 `outing_feedback`

Retour court après une sortie test.

`proposed_race_changes` peut contenir des suggestions à présenter au coureur, mais **aucun changement n'est appliqué automatiquement à la course**.

Décidé le 2026-12-03 (0125 ; 00_PRODUCT_SPEC §19.5) : le retour pose les questions du produit — `strategy_ease` (`easy`, `hard`), `ate_enough` (`yes`, `not_enough`, `too_much`), `drank_enough` (`yes`, `not_enough`), `digestion` (`good`, `difficult`) — et `notes` porte « Que changerais-tu ? » (1 000 caractères au plus). Les colonnes de 0001 qui ne correspondent pas à ces questions (`overall_feeling`, `nutrition_feedback`, `equipment_feedback`, `actual_duration_seconds`) restent, inutilisées. Les ajustements à la course ne sont pas stockés : ils se calculent à la lecture, à partir du retour et des écarts entre la stratégie de la sortie et celle de la course, et `proposed_race_changes` reste vide. `race_changes_applied_at` note que le coureur les a appliqués lui-même, pour ne pas les reproposer.

## 14.5 Quota des sorties liées

Décidé le 2026-12-02 (0120 ; 04_ENTITLEMENTS §31 et §32) : une sortie liée créée avec un Race Pass ou un Pass Édition écrit une ligne dans `entitlement_usage`, de clé `linked-outing:<outing_id>`. Le domaine décide du droit et passe le quota à `create_outing` ; la fonction compte les lignes sous un verrou propre au coureur et à la participation, refuse au-delà (`QUOTA_EXCEEDED`) et écrit la sortie et la ligne ensemble. L'identifiant de la sortie vient du formulaire : un double envoi retrouve la même sortie sans consommer deux fois. Supprimer la sortie met `outing_id` à null et garde la ligne : la place n'est pas rendue. Pass Saison et l'accès bêta n'écrivent pas de ligne.

---

# 15. Nutrition

Le même domaine fonctionne sur une course et sur une sortie.

## 15.1 Catalogues

### `nutrition_products`

Catalogue canonique PLUKA (migration 0039 pour les champs au-delà de 0001).

- **Identité** : type (`category`), marque, nom, saveur (`variant`), portion (`serving_quantity` + `serving_unit`, le poids en g), image (`image_url`).
- **Valeurs par portion** : glucides, sodium, caféine, hydratation — les seules que lit le moteur (`NUTRITION_ENGINE.md` §765) — puis kcal, potassium, magnésium, protéines, lipides, fibres, nullables : une valeur absente reste `null`, jamais 0 inventé (AGENTS §38).
- **Description** : texture (`gel`, `liquid`, `semi_liquid`, `solid`, `chewy`), ratio glucose/fructose, Vegan / Bio / Sans gluten (nullables : inconnu n’est pas « non »).
- **Tags** : liste fermée de faits — Caféiné, Riche en glucides, Riche en sodium, Salé, Isotonique, Hydrogel. Aucune allégation (« naturel », « scientifique », « estomac sensible »…), décision produit du 2026-10-07 ; le moteur ne les lit pas.
- **Achat** : `purchase_url` et `purchase_is_affiliate` — transparence de `06_DESIGN_SYSTEM.md` §98.
- **Statut** : `draft` (À vérifier), `validated`, `archived`. Une fiche se supprime seulement si aucun coureur ne l’a dans ses produits ; sinon elle s’archive. Une stratégie confirmée garde ses valeurs (snapshot, §734).
- Clé naturelle : marque + nom + saveur, sans casse — l’import met à jour une fiche existante plutôt que de la dupliquer.

### `user_nutrition_products`

Sélection personnelle ou produit privé créé par le coureur. C'est « Mes produits nutrition » :
la même banque pour la Nutrition des courses, celle des sorties et la Bibliothèque (§17.3).

## 15.2 `nutrition_plans`

Une stratégie Nutrition appartient **exactement** à :

- une version de Race Plan ;
- ou une sortie.

Jamais aux deux.

Elle stocke les cibles :

- glucides ;
- hydratation ;
- sodium ;
- caféine ;
- réserve.

Elle conserve désormais les métadonnées de reproductibilité prévues par `NUTRITION_ENGINE.md` :

```text
engine_version
engine_config_version
input_snapshot
input_hash
generated_at
confirmed_at
```

**Tranche 1 (migration 0102).** `water_share_percent` (part d'eau pure, 0–100), `placement_density` (`frequent`, `auto`, `sparse`) et `aid_buffer` règlent le placement. L'écriture passe par `save_nutrition_settings`, qui vise le Plan actif et vérifie la propriété ; `nutrition_plans` reste en lecture seule pour le navigateur (0005).

## 15.3 Conditions Nutrition

`nutrition_conditions` et `nutrition_condition_ranges` représentent les périodes Chaud / Froid / Nuit utilisées par le moteur.

Une plage météo appliquée référence éventuellement le `condition_period` qui l'a déclenchée.

La plage possède toujours un début et une fin.

**Mise en œuvre (migration 0112).** Une condition par type et par stratégie (`ux_nutrition_conditions_plan_type`). Ses cibles horaires sont sur la condition (`carbs_g_per_hour`, `hydration_ml_per_hour`, `sodium_mg_per_hour`) : nulles, la proposition PLUKA s'applique (NUTRITION_ENGINE §14 bis) ; la Nuit n'en a jamais. `enabled` garde les plages d'une condition désactivée sans les appliquer. Les cibles par plage de `nutrition_condition_ranges` et son `caffeine_distribution_weight` restent inutilisés en V1. `nutrition_plans.caffeine_spread` (`auto`, `late`, `night`, `manual`) dit comment le total de caféine se répartit. L'écriture passe par `save_nutrition_conditions`, qui remplace le tout en une transaction et refuse chaud et froid sur le même intervalle (`HOT_COLD_OVERLAP`). Les conditions suivent la stratégie quand le Plan change (`apply_nutrition_to_active_plan`) et figurent dans l'export du compte.

## 15.4 `nutrition_waypoints`

Les jalons Nutrition sont des objets stables du plan nutritionnel.

Ils possèdent désormais :

- `origin` ;
- `stable_key` ;
- `is_customized` ;
- `is_locked` ;
- distance ;
- position géographique optionnelle ;
- altitude de parcours optionnelle.

Origines V1 :

```text
plan_waypoint
outing_waypoint
generated_checkpoint
manual
```

Un jalon virtuel peut ainsi rester localisable sans dépendre d'un waypoint officiel.

`stable_key` sert à préserver les personnalisations lors d'un recalcul.

## 15.5 `nutrition_waypoint_items`

Contient les actions :

```text
consume
refill
carry
```

Les contributions glucides / sodium / caféine / hydratation sont snapshotées sur la ligne afin que la stratégie passée reste reproductible même si le catalogue produit évolue.

S'ajoutent :

- label produit snapshoté ;
- `product_snapshot` ;
- `is_customized`.

## 15.6 `nutrition_recalculations`

Objet de proposition persisté pour les recalculs.

Il conserve :

```text
before_snapshot
proposed_snapshot
diff_payload
status
engine_version
engine_config_version
input_hash
```

Statuts :

```text
proposed
applied
rejected
```

**Changement de Plan (migration 0111).** `nutrition_plans` reste un enregistrement par version du Plan. Quand le coureur valide sa stratégie sur une nouvelle version, `apply_nutrition_to_active_plan` recopie la plus récente sur la version active : toutes ses colonnes de réglage, et ses `nutrition_waypoints` modifiés avec leurs `nutrition_waypoint_items`. Une prise qui garde sa place prend sa nouvelle heure ; une prise sans place reste telle quelle, à replacer. La stratégie de la version précédente n'est pas modifiée. Le diff validé est enregistré ici, au statut `applied` (`trigger_reason` `plan_changed`). Il ne cite que des clés et des heures, présentes dans les deux stratégies que l'export du compte contient. Le test pgTAP 82 échoue si une colonne est ajoutée à l'une de ces trois tables sans que son report soit décidé.

Une proposition n'altère pas la stratégie active tant que l'utilisateur ne l'a pas explicitement appliquée.

Ce mécanisme sert notamment aux changements de Plan et aux propositions Conditions.

# 16. Assistance

## 16.1 `race_assistants`

Un participant peut avoir plusieurs assistants.

## 16.2 `assistance_assignments`

Rendez-vous à un waypoint autorisé.

Contient :

- ETA ;
- fenêtre ;
- instructions ;
- accès ;
- parking.

La validation métier « assistance autorisée à ce point » est contrôlée côté domaine et doit être renforcée par les contraintes / tests décrits dans la spec Assistance.

**Mise en œuvre (0098, 0099, décisions du 2026-11-17).** Un déclencheur refuse un rendez-vous à un point sans `assistance_allowed`, ou d'une autre course. L'heure n'est pas stockée : elle se lit dans le Plan actif à chaque affichage (AC-ASST-04, AC-ASST-05). `planned_at` et les fenêtres restent donc vides, et la fenêtre affichée suit PLAN_ENGINE §42. Les champs sont bornés : prénom et nom 60 caractères, téléphone 30, consignes 1000, une ligne de « À me donner » 120. `export_my_data` inclut les `assistance_items`.

## 16.3 `assistance_items`

Ce que l'assistant doit apporter ou faire.

## 16.4 `assistant_access_tokens`

Jeton opaque hashé pour la page privée sans compte.

Le token brut n'est jamais stocké.

L'accès par token doit passer par un endpoint contrôlé et ne jamais donner un accès SQL direct large.

## 16.5 `emergency_contacts`

Objet distinct de l'assistant, avec consentement explicite.

---

# 17. Bibliothèque

## 17.1 `library_templates`

Objet volontairement générique limité aux modèles réutilisables :

- stratégie Nutrition ;
- sac ;
- préparation ;
- autre modèle approuvé.

Le catalogue de produits personnels reste dans `user_nutrition_products`.

La Bibliothèque ne doit pas devenir un système de documents arbitraires.

**Migration 0128 (décisions produit du 2026-12-04).** « Mes stratégies » utilise
`library_templates` avec `template_type = 'nutrition_strategy'`, sous la RLS du propriétaire
(0005) ; le droit (`strategy.reuse`) se décide dans le domaine. La base vérifie un nom de 1 à 80
caractères, un payload objet, et la présence de `version` pour une stratégie Nutrition. Le
payload, version 1, validé par le domaine à la lecture :

- `source` : `{ participantRaceId, raceName, raceStart }` de la course d'origine, ou nul ;
- `targets` : `carbsGPerHour`, `hydrationMlPerHour`, `sodiumMgPerHour`, `caffeineTotalMg` ;
- `settings` : `waterSharePercent`, `density`, `aidBuffer`, `placementMode`, `intervalMinutes`,
  `reservePercent`, `caffeineSpread` ;
- `productIds` : identifiants de `user_nutrition_products` ;
- `containers` : `flaskCount`, `flaskCapacityMl`, `bladderMl` ;
- `conditions` : `type`, `enabled` et les trois cibles par heure, sans plages.

Une stratégie gardée est une copie : appliquer, c'est réécrire la Nutrition de la course visée
par les mêmes chemins que le réglage à la main (`nutrition_plans`, `nutrition_conditions`).

**Migration 0147 (décisions produit du 2026-12-11).** « Mes sacs » utilise `library_templates`
avec `template_type = 'bag'`, sous la même RLS du propriétaire. La base vérifie que le payload
porte `version` et un tableau `items` (`library_templates_bag_shape`). Le payload, version 1,
validé par le domaine à la lecture : `items`, une liste de `{ label, quantity }` (intitulé de 1 à
120 caractères, quantité entière de 1 à 99), 100 pièces au plus, sans doublon à la casse près.
Ni point de course ni produit Nutrition. Remplir un sac de course depuis un modèle copie les
pièces absentes dans `bag_items` en texte libre, sans lien vers le modèle.

## 17.2 `user_equipment_items` — « Mon matériel »

**Migration 0092 (décisions produit du 2026-11-13).** L'inventaire du matériel que le coureur
possède, une pièce par ligne (`label`, 1 à 120 caractères), unique par coureur à la casse près
(`ux_user_equipment_items_label` sur `lower(btrim(label))`). Il sert à ajouter une pièce à la
Préparation d'une course d'un clic, sans la retaper : l'ajout est une copie dans
`participant_equipment`, retirer la pièce de la course ne la retire pas de l'inventaire.

Une pièce saisie dans une course rejoint aussi l'inventaire quand le coureur a `library.edit`
(Pass Saison) et laisse cochée « Garder dans mon matériel ». Propriétaire strict, aucune policy
organisation ; supprimé avec le compte et inclus dans `export_my_data` (`equipmentLibrary`).
Une table plutôt qu'un modèle dans `library_templates` : on ajoute et retire une pièce, et le
doublon se refuse en base.

**Catégories et tags (migration 0093).** Chaque pièce porte une catégorie de la liste fixe
`gear_category` — vêtements et accessoires, éclairage, sécurité, hydratation, nutrition,
portage, électronique, soins, divers — devinée à l'ajout par mots-clés dans le domaine
(`guessGearCategory`, pas d'IA) et corrigeable, et 0 à 10 tags libres (`tags text[]`,
minuscules, 1 à 30 caractères, sans doublon, vérifiés par trigger). La bibliothèque se filtre
par catégorie et par tag. `gear_category` et non `equipment_category` (0001), qui appartient au
catalogue `equipment_items` inutilisé.

## 17.3 `user_nutrition_products` — « Mes produits nutrition »

**Migration 0122 (décisions produit du 2026-12-03).** Pas de nouvelle table : la Bibliothèque
montre `user_nutrition_products` (0001, 0104), que la Nutrition d'une course ou d'une sortie
remplit. Le favori est la colonne `favorite` (0001), écrite sous la RLS du propriétaire (0005).
Deux fonctions s'ajoutent, fermées à `anon` :

- `my_nutrition_product_usage()` (invoker) : pour chaque produit du coureur, les stratégies
  activées qui le retiennent dans `selected_user_product_ids` — la plus récente de chaque
  participation et celle de chaque sortie — avec le nom de la course ou de la sortie.
- `remove_my_nutrition_product(id)` (definer, propriétaire seulement, sinon `42501`) : en une
  transaction, retire l'identifiant de la sélection de toutes les stratégies du coureur (sans
  quoi leur prochain enregistrement serait refusé), change une pièce de sac qui citait le
  produit en texte libre à son nom (la contrainte de `bag_items` refuse un produit nul), puis
  supprime le produit. Une prise modifiée garde son `generic_label` (`on delete set null`).

Le droit d'écrire depuis la Bibliothèque (`library.edit`) se décide dans le domaine ; la base
ne vérifie que la propriété.

---

# 18. Conditions météo

```mermaid
flowchart LR
  RP[Race Plan] --> RUN[Weather forecast run]
  OUT[Outing] --> RUN
  RUN --> PTS[Forecast points]
  RUN --> PERIOD[Condition periods]
  PERIOD --> PROP[User proposals]
  PROP --> N[Nutrition / Preparation]
```

## 18.1 `weather_forecast_runs`

Un run correspond exactement à :

- une version de Race Plan ;
- ou une sortie.

Il conserve :

- provider / modèle ;
- heure d'émission de référence du run ;
- heure de récupération de référence du run ;
- timezone ;
- `input_hash` ;
- `input_snapshot` minimal ;
- statut lifecycle ;
- complétude ;
- code d'erreur éventuel ;
- versions du moteur et de ses configurations.

Versions persistables :

```text
conditions_engine_version
conditions_config_version
provider_config_version
sampling_config_version
normalizer_version
```

`conditions_config_version` peut rester vide pour un run point-by-point tant que l'interprétation automatique n'est pas activée.

La règle J-14 n'est pas une contrainte SQL dynamique : elle est imposée par le domaine / service Conditions.

## 18.2 Lifecycle vs complétude

Le lifecycle existant reste :

```text
active
stale
failed
```

La complétude est séparée :

```text
unknown
complete
partial
```

Un run partiel n'est donc pas confondu avec un run failed.

## 18.3 `weather_forecast_points`

Donnée point par point contextualisée avec :

- lat / lon ;
- altitude du parcours ;
- vraie `planned_datetime` ;
- température ;
- ressenti ;
- pluie ;
- vent ;
- rafales ;
- code météo ;
- payload provider privé au scope utilisateur.

`point_key` est unique dans un run.

Un point virtuel est localisé explicitement et n'utilise jamais une clé globale réutilisée.

### Traçabilité temporelle par point

Chaque point persiste sa propre origine temporelle :

```text
forecast_issued_at
fetched_at
```

Ces deux colonnes existent aussi sur le run, où elles ont une sémantique différente :

| Niveau | Sens |
| --- | --- |
| `weather_forecast_runs` | Valeurs de référence du run. Émission la plus ancienne et récupération la plus récente parmi les points obtenus. |
| `weather_forecast_points` | Origine réelle de **cette** valeur affichée. Fait foi. |

Cette séparation est nécessaire : un run peut interroger le provider en plusieurs appels, ou
n'obtenir qu'une partie de ses points — c'est exactement ce que décrit
`completeness_status = 'partial'` en §18.2. Sans traçabilité par point, deux valeurs affichées
côte à côte peuvent provenir d'émissions différentes sans que rien ne permette de le savoir.

`forecast_issued_at` reste nullable : certains providers ne communiquent pas leur heure
d'émission. `fetched_at` est toujours renseigné.

Ces colonnes n'entrent jamais dans `input_hash` — voir `WEATHER_CONDITIONS.md` §30.

### Implémentation (0113, 2026-11-25)

- Un run porte aussi `astronomy_version` (le calcul de la Nuit) ;
  `sampling_config_version` reçoit la version de la sélection des points
  (`route-points-*`). Un run échoué porte un `failure_code` court
  (`provider_timeout`, `no_forecast`…), et un run réussi n'en a pas.
- Un seul run `active` par version de Plan ; un même calcul (Plan, empreinte,
  heure d'obtention) n'est enregistré qu'une fois. Un nouveau run réussi rend
  l'ancien `stale` ; un échec garde l'actif.
- Un point garde `distance_km` et `elapsed_seconds`. `weather_code` y porte
  la taxonomie PLUKA du ciel, le code du fournisseur reste dans
  `provider_payload`.
- Les nuits sont des `condition_periods` de type `night`, d'origine
  `astronomy`.
- `private.weather_series` est le cache technique des séries du fournisseur,
  une par point de course : tous les coureurs d'une course passent aux mêmes
  points, un appel les sert tous (`WEATHER_CONDITIONS.md` §93, §94). Il n'est
  jamais lu par l'application.
- `request_weather_refresh` : le coureur demande un rafraîchissement de son
  Plan actif, dans la fenêtre J-14, au plus une fois par tranche de
  10 minutes. Le worker revérifie ses droits avant tout appel au fournisseur.
- Un point de course sans coordonnées officielles est placé sur la trace, à sa
  distance (`worker_weather_race_plan`).

### Sorties (0124, 2026-12-03)

- Un run de sortie (`scope = 'outing'`, `outing_id`) : un seul `active` par
  sortie (`ux_weather_runs_active_outing`) ; un même calcul (sortie,
  empreinte, heure d'obtention) n'est enregistré qu'une fois
  (`ux_weather_runs_outing_hash_fetch`). `sampling_config_version` vaut
  `outing-route-points-*`.
- Ses points renvoient au point de la sortie (`outing_waypoint_id`) ; un point
  virtuel n'en a pas. Aucune série n'est mise en cache : une sortie n'est
  courue que par son coureur.
- `request_outing_weather_refresh(sortie)` : le propriétaire demande une
  prévision, avec une date, une heure de départ et une durée, dans la fenêtre
  J-14. Le worker revérifie le droit (`conditions.outing.read`) avant tout
  appel au fournisseur. Les fonctions `worker_*` de 0124 sont réservées à
  `service_role`.

## 18.4 `condition_periods`

Périodes continues significatives détectées :

- chaleur ;
- froid ;
- froid + vent ;
- pluie ;
- nuit.

Une période a toujours une vraie fin.

`severity` reste interne / optionnelle tant que sa sémantique n'est pas calibrée.

## 18.5 `condition_proposals`

Une Condition peut créer une proposition :

- Nutrition ;
- Préparation.

La proposition mémorise :

- état avant ;
- proposition ;
- impact ;
- statut.

Seul un choix explicite de l'utilisateur la rend `applied`.

La météo ne modifie jamais automatiquement le pacing.

# 19. Communauté et après-course

## 19.1 Communauté

Tables :

- `community_threads` ;
- `community_posts` ;
- `community_reactions` ;
- `community_reports` ;
- `private.community_moderation_notices` : l'e-mail à l'auteur d'un contenu masqué (0119), en attente, envoyé, échoué ou annulé ; ni motif ni texte, lus à l'envoi.

La communauté est liée à une édition / course, sans follower, story, DM ou feed général.

Les contenus communautaires ne deviennent jamais des faits officiels par simple popularité.

## 19.2 Après-course

`post_race_reviews` est privé par défaut.

`post_race_review_publications` est une projection explicitement consentie du retour pouvant être partagée dans la communauté.

Le modèle sépare donc le bilan privé de sa version publiée.

Décidé le 2026-12-05 (0129 ; 00_PRODUCT_SPEC §23) : une publication par bilan (`review_id` unique), écrite par `publish_post_race_review` et retirée par `withdraw_post_race_review`, jamais directement. `community_thread_id` pointe le sujet `review` ouvert dans l'édition ; `published_change_text` est ajouté. Le chrono n'est copié que si `show_finish_time` ; `published_author_name` est nul sans prénom. Un sujet supprimé passe `is_published` à faux ; une publication supprimée (bilan supprimé) supprime son sujet.

Décidé le 2026-12-04 (0126 ; 00_PRODUCT_SPEC §23) : le bilan s'écrit par `save_post_race_review`, qui vérifie la propriété et le jour du départ (fuseau de la course), puis écrit le bilan et `participant_races.status` ensemble — `finisher` → `finished`, `dnf` et `cutoff` → `dnf`, `dns` → `dns` (§9.3). Le coureur n'écrit plus la table directement : les policies d'insertion et de mise à jour de 0005 sont retirées, la lecture et la suppression restent. Le droit au bilan complet est décidé par le domaine ; sans lui, la fonction ne touche que le statut et le temps. Un non-partant n'a pas de temps (contrainte) ; les textes sont bornés (2 000 caractères, 4 000 pour la note privée). Décidé le 2026-12-05 (0130) : `helped_most` (plusieurs choix bornés) s'écrit par `save_post_race_review`, pour tout coureur ; nul en entrée, la réponse ne change pas. « Et PLUKA ? » s'écrit par `send_pluka_feedback` : `pluka_help` (`pluka_help_level`), `pluka_improve_areas`, `pluka_feedback` (2 000 caractères) et `pluka_feedback_at`, qui date le dernier envoi. `pluka_helpfulness` (note de 1 à 5, jamais écrite) est retirée. L'équipe PLUKA lit par `admin_runner_feedback`, sans identité.

---

# 20. Imports participants et invitations B2B

## 20.1 `participant_imports` / `participant_import_rows`

Workflow CSV :

> Upload → mapping → validation → erreurs / doublons → import

`raw_data` conserve la ligne d'origine ; `mapped_data` contient la projection normalisée proposée. Le temps de l'import seulement : `commit_participant_import` (0060) les vide, et le fichier n'est pas stocké (`storage_path` reste nul).

Sexe, date de naissance et nationalité vont dans `private.participant_demographics`, indices et identifiants dans `private.participant_performance_signals`, un fournisseur par ligne. Aucune organisation ne les relit.

Une vague se rattache par son nom à `race_start_waves`. Sans vague de ce nom sur l'épreuve, la ligne reste importée, l'organisation en est prévenue à la vérification, et le nom est gardé dans `participant_races.declared_wave_name` (0061). Il devient `start_wave_id` dès qu'une vague du même nom existe. Le fichier ne crée jamais de vague : une vague officielle porte une heure de départ, que le fichier n'a pas.

La liste d'une édition dit ce qui reste à vérifier (0062) : un même dossard sur plusieurs lignes d'une épreuve. Un tel dossard n'est pas refusé à l'import : c'est un signal, l'organisation tranche. Une vague à déclarer se mentionne sans alerte, tant qu'aucun écran ne permet de la déclarer.

Un import repris complète les présents (0064) : l'épreuve et l'e-mail les reconnaissent, seuls `bib_number` et la vague changent, une case vide n'efface rien. `bib_set_manually` et `wave_set_manually` marquent une correction à la main, qu'aucun fichier n'écrase ; vider le champ à la main rend la place au fichier. Un participant retiré est au statut `archived`, garde sa ligne, et sort de la liste, des comptes et des conflits de dossard ; un fichier ne le rétablit pas. Le retrait est refusé à un participant rattaché à un compte.

## 20.2 `participant_invitations`

Invitation liée à une participation.

Le token est hashé.

L'activation associe la participation importée au compte utilisateur sans exposer le Plan à l'organisation.

Mécanique de 0069, celle de l'équipe (0033) : pas de jeton à la création, le worker le tire à l'envoi et n'en stocke que le SHA-256. Une seule invitation ouverte (`pending`, `sent`) par participation ; un renvoi révoque la précédente. `expires_at` est le départ de l'épreuve. `send_attempts` et `last_send_error` suivent l'envoi, `invited_by_user_id` et `accepted_by_user_id` les auteurs. Écritures uniquement par `org_send_participant_invitations`, `accept_participant_invitation` et les fonctions `worker_*` ; lectures par `org_list_participant_invitations` (état sans adresse) et `preview_participant_invitation` (anonyme, adresse masquée).

L'activation exige l'adresse invitée. Si le compte a déjà sa participation sur l'épreuve, la ligne importée y est fusionnée : invitation, lignes d'import, données déclaratives et signaux privés la rejoignent, puis elle est supprimée ; dossard, vague, indicateurs de saisie manuelle, `invite_email` et `external_registration_id` passent sur la participation du coureur.

Refus d'être contacté (0075) : `private.participant_contact_optouts` garde le couple (organisation, adresse) ; `decline_participant_invitation` l'écrit depuis le lien de l'e-mail, sans compte, et révoque l'invitation ouverte ; `org_send_participant_invitations` saute ces adresses ; `org_list_contact_optouts` dit à l'organisation quelles lignes ont refusé, sans adresse.

`editions.participants_included` (0069) ouvre un Pass Édition à l'activation, et, au moment où PLUKA l'ouvre, à chaque participation active de l'édition rattachée à un compte et venue de la liste de l'organisation (`invite_email` renseigné, 0072). Le fermer ne révoque rien. Le Pass Édition porte `source = organization`, l'organisation de l'événement, et son origine en `metadata` (invitation ou ouverture de l'édition). Un trigger refuse son changement à tout autre qu'un `pluka_admin` : la policy d'écriture des éditions ne suffit pas à le poser.

---

# 21. Enrichissement ITRA / UTMB

## 21.1 `enrichment_imports`

Import facultatif d'un fichier obtenu légitimement par l'organisation.

Providers supportés conceptuellement V1 :

- ITRA ;
- UTMB.

Aucun scraping ou appel API non contractuel n'est implicite dans ce modèle.

## 21.2 `enrichment_import_rows`

Contient le workflow de matching visible :

- matched ;
- review ;
- unmatched ;
- ignored.

L'utilisateur organisation n'intervient que sur les exceptions.

## 21.3 `private.participant_performance_signals`

Une fois le matching accepté, le signal numérique est stocké dans le schéma `private` pour alimenter des calculs agrégés.

Important :

- ITRA PI et UTMB Index restent des sources distinctes ;
- ils ne sont jamais additionnés ou fusionnés naïvement ;
- cette table n'est pas un leaderboard ;
- le Plan PLUKA n'est pas copié dans cette table : le moteur Race Intelligence peut utiliser les Plans via un service backend autorisé sans les exposer à l'organisation.

---

# 22. Demander à PLUKA

## 22.1 `pluka_conversations`

Conversation appartenant à un utilisateur et éventuellement contextualisée sur :

- une participation ;
- une sortie.

## 22.2 `pluka_messages`

Messages user / assistant / system.

Les champs `theme` et `normalized_question` servent à l'analyse privée et à la construction d'agrégats.

## 22.3 `pluka_answer_sources`

Traçabilité des réponses vers :

- source ;
- snapshot ;
- version de fait ;
- point météo.

Une réponse factuelle doit rester vérifiable.

## 22.4 Demander à PLUKA, tranche 1 (0138)

- `pluka_messages.answer_status` (`pending`, `answered`, `not_found`, `unavailable`) : porté par la question seule ; nul sur une réponse et sur un message d'avant 0138.
- `pluka_messages.reply_to_message_id` : la réponse pointe sa question (au plus une réponse par question).
- `pluka_messages.ai_model`, `prompt_version`, `input_tokens`, `output_tokens` : sur la réponse, le modèle et sa consommation, pour l'audit et le coût. Jamais exposés à l'écran.
- `pluka_answer_sources.source_chunk_id` (→ `private.source_chunks`, set null) : le passage cité quand la preuve venait d'un extrait de document.
- Écritures par fonctions : `ask_pluka` (le coureur), `worker_record_ask_answer` (le worker, `service_role`). Lecture par `ask_pluka_conversation`.
- Garde-fou de coût : 5 questions par 24 h glissantes et par utilisateur, toutes courses confondues, identique pour toutes les formules (0146, décision du 2026-12-08 ; 30 en 0138, 10 en 0145). Ce n'est pas une règle commerciale : aucune formule ne l'achète ni ne la relève. Atteinte, `ask_pluka` lève `ASK_DAILY_LIMIT retry_at=<UTC>` — 24 h après la 5e question la plus récente — et PLUKA dit « Tu as déjà posé 5 questions ces dernières 24 heures. Tu pourras en poser une nouvelle dans 12 heures et 37 minutes. » (attente arrondie à la minute supérieure).

---

# 23. Race Intelligence — stockage des sorties agrégées

Le moteur est désormais spécifié dans `engines/RACE_INTELLIGENCE.md`.

Le Data Model persiste :

1. des **inputs individuels strictement privés** nécessaires à l'audit / reproductibilité ;
2. des **sorties B2B uniquement agrégées**.

Aucune ETA dérivée individuelle performance/generic n'est persistée.

## 23.1 `race_intelligence_runs`

Un calcul complet pour une Race.

Modes :

```text
demo
beta
production
```

Le run conserve désormais :

```text
algorithm_version
config_version
calibration_version
input_hash
readiness
primary_performance_provider
coverage
counts
input_snapshot safe
```

`calibration_version` peut être vide en beta mais doit exister avant un passage production validé.

Ajouts de 0132 (bêta) : `peloton` (base, couverture, libellé de dispersion de la course entière), `observations` (codes structurés §101), `issues` (codes `RI_*`), `flow_summaries` (vue synthétique de chaque point : premiers passages, cœur, pic, fin — instants et comptes agrégés), `failure_code` pour un run `failed`. Un seul run `completed` par (course, mode, `input_hash`, versions) : un retry rend le run existant. L'organisation ne lit plus ces tables directement (03_PRIVACY_RLS §74).

## 23.1 bis `private.race_intelligence_pilots`

Organisations pilotes de Race Intelligence bêta (0132) : `organization_id` (clé), `enabled_at`, `enabled_by_user_id` (mis à nul à la suppression du compte). Écrite par `admin_set_race_intelligence_pilot`, pluka_admin seulement, journalisée.

`input_snapshot` est public B2B mais contient **uniquement des agrégats / versions safe** : jamais de participant IDs, Plan IDs, indices individuels ou ETA.

## 23.1 ter `private.race_intelligence_backtests`

Rapports de backtest pilote (RI17, 0137 ; RACE_INTELLIGENCE §195.5) : `race_id`, `run_id` (la dernière analyse terminée avant le départ, en cascade), `backtest_version`, `source_label`, `rights_confirmed_at`, `row_count` (≥ 10), `report` (mesures de §122 et §123, et histogramme des passages réels par point à 5 min), `created_by_user_id` (mis à nul à la suppression du compte), `created_at`. Aucun identifiant de coureur, aucun fichier source. Écrite et lue par les fonctions `admin_*_race_intelligence_backtest*`, pluka_admin seulement, journalisées.

## 23.2 `private.race_intelligence_run_members`

Snapshot privé minimal des inputs individuels d'un run :

- participant ;
- type de signal utilisé : `plan`, `performance`, `generic` ;
- RacePlan de référence si `plan` ;
- performance signal si `performance`.

Cette table ne persiste volontairement **aucune ETA individuelle dérivée**.

Elle est inaccessible au BO organisateur.

## 23.3 `race_intelligence_wave_summaries`

Résumé agrégé d'une vague.

Contrainte : au moins 10 participants dans le groupe persisté / exposé conformément à Privacy.

## 23.4 `race_intelligence_waypoint_flows`

Prévision agrégée par waypoint et tranche temporelle :

- expected ;
- lower ;
- upper ;
- `modeled_count` ;
- `coverage_pct` ;
- breakdown par vague safe.

Aucune ligne participant n'est stockée dans cette table.

## 23.5 `race_intelligence_cutoff_summaries`

Répartition agrégée des marges barrières.

Pas de liste individuelle « à risque ».

## 23.6 `race_intelligence_weather_exposures`

Croisement agrégé Conditions × flux :

- zone ;
- période ;
- condition ;
- pourcentage exposé ;
- expected / lower / upper exposed count ;
- population modélisée ;
- couverture ;
- breakdown vague safe.

Cette table éclaire une décision organisation mais ne crée jamais une décision officielle.

Écrite depuis 0133 (RI15, bêta) : `condition_type` vaut `night` seulement ; `expected_exposed_pct` a pour dénominateur `modeled_participant_count`, tous les participants éligibles modélisés au point, pool générique compris ; `wave_breakdown` porte `{participantCount, expectedExposedPct}` par vague ; `weather_summary` les faits de la prévision sur la période (`temperatureMinC`, `temperatureMaxC`, `apparentTemperatureMinC`, `windMaxKmh`, `gustMaxKmh`, `precipitationMm`, `precipitationProbabilityMaxPct`, `hours`) ; `provider` et `provider_updated_at` l'âge de la prévision. Les deux JSON doivent être des objets. Le snapshot du worker porte désormais `latitude`, `longitude` et `altitudeM` des points.

Depuis 0135 (§87, §88) : une exposition porte **soit** un point (`race_waypoint_id`), **soit** un tronçon (`race_segment_id`), jamais les deux (`num_nonnulls = 1`). Les deux clés partent en cascade avec leur point ou leur tronçon, comme les flux : le `on delete set null` de 0001 empêchait de supprimer un point ou un tronçon exposé. Le snapshot du worker porte les `segments` de la course ; le run écrit `weatherSegmentExposures`.

## 23.7 Gate production

La présence des tables n'autorise pas le mode production.

Le passage production exige les gates de `RACE_INTELLIGENCE.md` et `ACCEPTANCE_CRITERIA.md` : calibration, backtests, Privacy Review et activation serveur explicite.

# 24. Insights organisateur

## 24.1 `question_insight_snapshots`

Agrégat de questions participants.

Contrainte physique : `participant_count >= 10`.

Peut référencer un RaceFact servant déjà de réponse officielle.

**Tranche 1 (0139).**
- `pluka_messages.theme` reçoit une catégorie de fait (`fact_category`) : celle du fait cité par la réponse, sinon celle choisie par le modèle dans cette liste fermée, sinon nulle (comptée `other`).
- `question_insight_snapshots.kind` : `theme` (participants par thème), `documented` (participants dont la réponse s'appuyait sur ce fait, `official_answer_fact_id`), `missing` (participants restés sans fait publié, par thème).
- Fenêtre de 7 jours glissants ; seules les questions `answered` et `not_found` comptent ; chaque ligne ≥ 10 participants distincts.
- `normalized_question` reste vide : aucun texte issu d'une question ne sort ; le libellé d'une ligne `documented` vient du fait, déjà public.
- Recalcul par `private.refresh_question_insights`, à l'ouverture (`organizer_question_insights`) quand le dernier calcul a plus de 15 minutes. Les lignes d'une course sont remplacées à chaque calcul.

**Tranche 2 (0140) — réponse officielle (§34.2, AC-B2B-Q-05/06).**
- `publish_race_answer(race, catégorie, texte)` crée un `RaceFact` de la catégorie du thème, clé `answer/<catégorie>/<12 hex>`, version 1 publiée, `trust_level = official`, source « Saisie de l'organisation » (`organizer_input`), validée par l'organisation ; acte de publication, audit (`origin = question_insight`) et `race_change_events` comme toute publication.
- Rôle editor ou plus de l'organisation de la course ; l'équipe PLUKA ne publie pas une réponse « Officielle ». Le matériel garde son formulaire (exigence structurée, 0045). Texte de 3 à 1 000 caractères.
- Le fait est ensuite un fait comme les autres : lu dans Course, cité par Demander à PLUKA, corrigé ou retiré depuis Ma course · Informations.
- Une ligne `missing` porte `answerPublishedAt` : la date de la dernière information publiée sur ce thème depuis le début de la fenêtre. Les questions passées restent comptées.

## 24.2 `organization_adoption_snapshots`

Snapshots agrégés de l'adoption :

- invités ;
- activés ;
- Plans ;
- Nutrition ;
- Assistance.

Cette table évite d'exposer les événements analytics individuels au BO.

## 24.3 `organizer_briefs`

Snapshot du Brief organisateur généré automatiquement.

Le contenu est un JSON de présentation **déjà agrégé et autorisé**.

Un lien de partage facultatif utilise un token hashé et révocable.

Le Brief ne doit jamais contenir de donnée privée individuelle.

Depuis 0131 : une ligne par édition (`race_id` nul, index unique), réécrite à chaque génération ; le contenu est construit par `private.organizer_brief_content`. Le lien de partage porte aussi `share_created_at`, `share_created_by_user_id`, `share_open_count` et `share_last_opened_on`. Depuis 0134 (RI16), chaque épreuve du contenu porte `intelligence` : les conclusions masquées de sa dernière analyse Race Intelligence (nul hors pilote ou sans analyse), et un run terminé régénère le Brief de son édition. Depuis 0136, `intelligence.weatherSegments` porte les nuits par tronçon ; un snapshot plus ancien se lit sans elles.

## 24.4 `guides` (0178)

Les guides du site public (décision du 2026-12-24, `01_ARCHITECTURE.md` §4.1).
Une ligne par guide, de deux sources :

- `source = 'editor'` : écrit dans l'administration. `title` (titre de la page
  et de l'onglet, 10–90), `h1` (10–140), `description` (50–220, meta et
  extrait), `body` (JSON de l'éditeur, `guideBodySchema`, 400 Ko au plus),
  `related_label` / `related_href` facultatifs et ensemble (une page du site,
  chemin commençant par `/`).
- `source = 'code'` : un guide écrit dans `apps/www` (MDX et blocs calculés).
  La ligne ne porte que le slug, le titre pour la liste de l'administration et
  le statut ; `body` est toujours nul.

`slug` unique (`^[a-z0-9]+(-[a-z0-9]+)*$`, 3–80), figé dès la première
publication (`first_published_at`) : une adresse publiée ne change plus.
`status` : `draft` ou `published`. Publier pose `reviewed_on` (la date de
relecture affichée, brief SEO §6) et `published_at` ; dépublier rend le guide
au brouillon. Seul un brouillon de source `editor` se supprime ; un guide du
code se dépublie. `created_by`, `updated_by`, `created_at`, `updated_at`.

Aucune donnée personnelle. Écriture et lecture complète par les fonctions
`admin_*_guide*`, réservées au `pluka_admin` et journalisées ; lecture publique
limitée aux guides publiés (03_PRIVACY_RLS §18.2).

---

# 25. Tables techniques privées

Le schéma `private` n'est jamais exposé directement aux clients.

## 25.1 Sources / extraction

- `source_blocks`
- `source_chunks`
- `source_chunk_blocks`
- `ingestion_jobs`
- `extraction_runs`
- `fact_candidates`
- `fact_candidate_evidence`
- `conflict_reports`

Les candidats d'extraction ne deviennent jamais automatiquement un fait publié.

## 25.2 Données de calcul sensibles

- `participant_performance_signals`
- `race_intelligence_run_members`

Signaux et références individuelles servant aux calculs agrégés.

Aucune ETA Race Intelligence individuelle dérivée n'est persistée.

## 25.3 Billing technique

- `billing_webhook_events`

Ledger privé servant à l'idempotence des webhooks provider.

## 25.4 Analytics

- `analytics_events`

Événements produit bruts, interdits d'accès direct organisateur.

Les surfaces B2B lisent des agrégats autorisés.

## 25.5 Opérations

- `audit_logs`
- `outbox_events`

L'outbox sert aux événements asynchrones : notifications, recalculs, ingestion, etc.

# 26. Ownership et frontières de lecture

Cette matrice décrit l'intention. Les politiques SQL exactes appartiennent à `03_PRIVACY_RLS.md`.

| Domaine | Coureur propriétaire | Autres coureurs | Organisation | PLUKA admin/service |
|---|---:|---:|---:|---:|
| Course publiée / faits publiés | Lecture | Lecture selon visibilité | Lecture / gestion si autorisée | Gestion |
| Sources publiques publiées | Lecture | Lecture | Lecture / gestion si autorisée | Gestion |
| ParticipantRace | Lecture / gestion de sa participation | Non | Données d'inscription nécessaires | Gestion support |
| Profil trailer | Oui | Non | **Non** | Support strict |
| Plan / ETA | Oui | Non | **Non** | Service autorisé |
| Nutrition | Oui | Non | **Non** | Service autorisé |
| Préparation / sacs | Oui | Non | **Non** | Service autorisé |
| Assistance privée | Oui | Non | **Non** | Service autorisé |
| Sorties | Oui | Non | **Non** | Service autorisé |
| Messages Demander à PLUKA | Oui | Non | **Non** | Service autorisé |
| Signaux ITRA/UTMB techniques | Non exposés en B2C | Non | Workflow import seulement, pas leaderboard | Service autorisé |
| Race Intelligence agrégée | Non nécessaire | Non | Oui | Oui |
| Insights questions agrégés | Non nécessaire | Non | Oui | Oui |
| Brief organisateur | Non | Non | Oui | Oui |

---

# 27. Invariants de confidentialité B2B

Les invariants suivants doivent être considérés comme **non négociables** :

1. Aucun `race_plan`, `plan_waypoint` ou `plan_segment` n'est lisible par l'organisation.
2. Aucun détail Nutrition n'est lisible par l'organisation.
3. Aucun rendez-vous Assistance privé n'est lisible par l'organisation.
4. Aucune sortie personnelle n'est lisible par l'organisation.
5. Aucun message individuel « Demander à PLUKA » n'est lisible par l'organisation.
6. Race Intelligence ne persiste que des résultats agrégés dans le schéma public B2B.
7. Les signaux de performance individuels normalisés sont dans `private`.
8. Les analyses de sous-groupe Race Intelligence / Questions sont bloquées sous le seuil de 10 participants.
9. Une décision officielle organisation est distincte d'une prévision PLUKA.
10. Un accès de service backend n'autorise pas l'UI organisateur à exposer les mêmes données.

---

# 28. Temporalité et fuseaux horaires

## 28.1 Stockage

Tous les instants métier sont stockés en `timestamptz`.

Les objets Race et Outing conservent également leur timezone IANA locale, par exemple :

```text
Europe/Zurich
Europe/Paris
```

## 28.2 Conditions

`weather_forecast_points.planned_datetime` est toujours une vraie date/heure.

Ne jamais remplacer cette information par « minutes depuis le départ » comme source temporelle unique.

Le temps écoulé peut coexister pour les calculs, mais la météo dépend d'une vraie date.

Cela permet :

- passage après minuit ;
- courses > 24 h ;
- multi-jours ;
- sunrise / sunset ;
- timezone locale correcte.

---

# 29. JSONB : usages autorisés

`jsonb` est utilisé pour :

- snapshot d'inputs de moteur ;
- métadonnées fournisseur ;
- breakdown agrégé variable ;
- Brief généré ;
- payload de templates ;
- propositions / impacts ;
- raw rows d'import ;
- données techniques d'extraction.

Il ne doit pas remplacer des colonnes structurées lorsqu'une donnée est :

- centrale au métier ;
- filtrée régulièrement ;
- contrainte ;
- utilisée dans une relation ;
- soumise à un droit spécifique.

Exemple : une barrière horaire n'est pas un JSON dans `race_facts` uniquement ; elle possède aussi `race_cutoffs`.

---

# 30. Versioning et reproductibilité

## 30.1 Sources

Les snapshots sont immuables.

Une nouvelle version de parser / chunker crée un nouveau run et un nouveau jeu de blocks / chunks ; elle ne réécrit pas le snapshot ni les anciens traitements.

## 30.2 RaceFacts

L'identité du fait est stable ; la valeur est versionnée.

La provenance publiée reste rattachée au snapshot exact et à un locator exploitable.

## 30.3 Plan

Chaque version de Plan conserve :

- version du moteur ;
- inputs ;
- hash ;
- dépendances RaceFact exactes.

## 30.4 Nutrition

Une stratégie est liée à une version précise de Plan ou à une sortie.

Elle conserve :

- moteur ;
- config ;
- input snapshot / hash ;
- date de génération / confirmation ;
- contributions produit snapshotées.

Les recalculs proposés sont historisés dans `nutrition_recalculations` avant application.

## 30.5 Météo

Un `weather_forecast_run` est un snapshot temporel versionné par :

- inputs ;
- moteur Conditions ;
- config Conditions ;
- config provider ;
- sampling ;
- normalizer.

Une modification du Plan crée / sélectionne un nouveau run correspondant aux nouvelles ETA ; elle ne réécrit pas rétroactivement l'ancien forecast.

## 30.6 Race Intelligence

Un run completed est immuable fonctionnellement.

Sa reproductibilité repose sur :

```text
algorithm_version
config_version
calibration_version
input_hash
private run members
```

Les sorties publiques restent agrégées.

## 30.7 Entitlements

Le droit courant n'efface pas son historique.

Les transactions, grants et usages de quota sont séparés afin d'éviter les compteurs mutables et les droits reconstruits depuis l'UI.

# 31. Archivage et suppression

La règle par défaut est :

- archiver les objets métier historiques ;
- supprimer en cascade les sous-objets purement personnels lorsque leur parent est réellement supprimé ;
- préserver les versions nécessaires à l'audit / provenance tant que la race existe.

Une organisation importée peut conserver son enregistrement d'inscription même lorsqu'un utilisateur supprime son compte, sous réserve des règles légales et du processus de purge à définir.

Le processus complet de suppression/anonymisation utilisateur doit être documenté dans `03_PRIVACY_RLS.md` / politiques de rétention avant production.

---

# 32. Sécurité SQL par défaut

Le schéma SQL associé :

- active RLS sur les tables publiques ;
- ne crée **aucune policy permissive** dans la migration initiale ;
- révoque l'accès client au schéma `private`.

Conséquence volontaire : après `0001_initial_schema.sql` seul, les clients `anon` et `authenticated` ne peuvent pas exploiter les tables.

La migration RLS doit être écrite et testée avant de brancher l'application.

---

# 33. Tables Core, Premium, B2B Beta

Le fait qu'une table existe ne signifie pas que son moteur doit être livré au premier sprint.

| Domaine | Statut d'implémentation |
|---|---|
| Users / Profil trailer | Core |
| Event / Edition / Race | Core |
| Sources / Facts / versioning | Core |
| ParticipantRace | Core |
| Entitlements / usage ledger | Core |
| Purchases / billing | Activé lorsque paiement réel activé |
| Beta access grants | Core période test |
| Plan | Core |
| Préparation | Core |
| Nutrition | Core premium |
| Assistance | Core premium |
| Conditions participant / sortie | Core premium |
| Outings | Core premium |
| Bibliothèque | V1 Pass Saison |
| Community | V1 non bloquante |
| Après-course | V1 |
| Import / invitations B2B | Core B2B |
| Enrichissement fichier | Optionnel B2B |
| Question insights | Core B2B |
| Brief organisateur | Core B2B |
| Race Intelligence | V1 beta, production sous gate de calibration |
| Repère | Feature flag / moteur à calibrer |

# 34. Ce que Claude Code ne doit pas déduire du schéma

Le schéma autorise la persistance d'une fonctionnalité ; il ne lui donne pas automatiquement une règle métier.

Claude Code ne doit notamment pas déduire :

- une formule de pacing à partir des colonnes Plan ;
- une formule Repère ;
- une formule de conversion ITRA ↔ UTMB ;
- une formule Race Intelligence ;
- des seuils chaud / froid ;
- une prescription Nutrition ;
- une logique de paywall différente de `04_ENTITLEMENTS.md` ;
- une exposition organisateur parce qu'une table se trouve dans `public`.

Les politiques RLS et services métier restent obligatoires.

---

# 35. Séquence de développement recommandée

Le modèle complet est une cible, pas une instruction de coder toutes les tables dans l'UI dès le premier lot.

Ordre recommandé après consolidation des specs :

1. appliquer / valider `0001_initial_schema.sql` ;
2. appliquer `0002_domain_model_hardening.sql` ;
3. écrire / tester la migration Privacy-RLS suivante ;
4. Identity / Auth / Profil trailer ;
5. Event / Edition / Race / GPX ;
6. Sources / snapshots / RaceFacts ;
7. ParticipantRace / Entitlements ;
8. Plan + tests ;
9. Préparation ;
10. Nutrition ;
11. Assistance ;
12. Outings ;
13. Conditions ;
14. Ask PLUKA ;
15. Import / invitations B2B ;
16. Questions / Brief ;
17. Race Intelligence Beta ;
18. Community / After-race selon priorité produit ;
19. calibration / hardening production.

La migration RLS doit couvrir **le schéma après hardening**, pas seulement `0001`.

# 36. Schéma SQL associé

Le modèle est matérialisé par deux migrations structurelles :

```text
supabase/migrations/0001_initial_schema.sql
supabase/migrations/0002_domain_model_hardening.sql
```

`0001` contient le socle :

- extensions ;
- enums initiaux ;
- tables ;
- contraintes ;
- indexes ;
- triggers d'intégrité ;
- bootstrap `auth.users` → `public.users` ;
- activation RLS deny-by-default.

`0002` consolide les specs rédigées après le schéma initial :

- blocks / preuves multiples Sources ;
- metadata extraction / parser / prompt ;
- entitlement scope / révocation ;
- beta grants ;
- purchases / webhook audit ;
- usage ledger des quotas ;
- reproductibilité Nutrition ;
- `nutrition_recalculations` ;
- metadata Weather ;
- metadata Race Intelligence ;
- run members privés Race Intelligence.

La migration Privacy/RLS doit être ajoutée **après** ces deux migrations et testée séparément.

Les migrations structurelles ne contiennent pas :

- moteur Plan / Nutrition / Conditions / Race Intelligence ;
- règles de paiement provider ;
- provider météo concret ;
- policies RLS finales ;
- données démo production.

# 37. Points ouverts avant production

Les principaux points encore volontairement ouverts sont désormais :

1. **Repère PLUKA** — aucun moteur production validé.
2. **Weather provider** — choix concret, licence, cache et quotas à valider.
3. **Conditions auto-detection** — seuils Chaud / Froid / Pluie à calibrer avant activation automatique.
4. **Race Intelligence** — algorithme spécifié, mais `production` interdit avant calibration / backtests / Privacy Review.
5. **RLS** — migration détaillée et tests pgTAP indispensables après `0002`.
6. **Rétention / droit à l'effacement** — politique juridique et processus complet à formaliser.
7. **ITRA / UTMB** — import fichier uniquement tant qu'aucune intégration contractuelle/API n'est disponible.
8. **Race Pack offline** — tranché le 2026-12-07 : seule la copie d'un Race Pack que le coureur demande à garder est stockée sur l'appareil (Cache API, avec les fichiers statiques qui l'affichent), jamais une autre page ; pas de chiffrement applicatif (la clé vivrait sur le même appareil) ; purge de toutes les copies à l'écran de connexion (déconnexion, compte fermé, session expirée), au changement de compte sur l'appareil (empreinte du compte, pas son identifiant) et à l'extinction du flag `advanced_offline` ; une copie dont le droit est perdu s'efface à la mise à jour suivante. Aucune table : rien n'est persisté côté serveur.
9. **Billing provider** — provider concret et politiques refund/chargeback à brancher lorsque le paiement réel est activé.

# 38. Critères d'acceptation du modèle de données

Le modèle est considéré aligné avec les specs V1 si :

1. Event → Edition → Race est explicite.
2. Course partagée et préparation personnelle sont séparées.
3. Le Profil trailer est persistant et indépendant d'une course.
4. Les SourceSnapshots sont immuables et hashés.
5. Un même snapshot peut être retraité par plusieurs versions de parser/chunker sans écrasement.
6. Les candidats d'extraction peuvent posséder plusieurs preuves exactes.
7. Les RaceFacts sont stables et versionnés avec provenance exacte.
8. Un nouveau contenu source ne remplace jamais silencieusement un fait publié.
9. Un Plan référence les versions de faits dont il dépend.
10. Les changements officiels peuvent signaler des préparations impactées sans les modifier.
11. Nutrition fonctionne sur une course et une sortie.
12. Les jalons Nutrition possèdent des stable keys et des flags de personnalisation / lock.
13. Les recalculs Nutrition sont persistables sous forme before / proposed / diff avant application.
14. Les Conditions utilisent de vraies dates/heures de passage.
15. Un WeatherRun conserve ses versions moteur/config/provider/sampling et sa complétude.
16. Une proposition Conditions doit être confirmée avant application.
17. Assistance est privée et partageable par token limité.
18. Race Pass / Pass Saison / Pass Édition sont représentables sans booléens métier dispersés.
19. L'accès bêta est représenté séparément du produit commercial.
20. Les achats sont distincts des entitlements résultants.
21. Les 2 sorties liées Race Pass / Pass Édition sont protégées par un ledger idempotent.
22. Supprimer une sortie ne restitue pas automatiquement le quota consommé.
23. L'organisation ne nécessite aucune lecture des Plans individuels pour Race Intelligence.
24. Les inputs individuels Race Intelligence nécessaires à l'audit restent dans `private`.
25. Aucune ETA Race Intelligence dérivée individuelle n'est persistée.
26. Les sorties Race Intelligence persistées côté B2B sont agrégées.
27. Les expositions météo B2B conservent dénominateur / couverture exploitables.
28. Les données privées de calcul restent hors accès direct `anon` / `authenticated`.
29. Les nouveaux objets publics sont RLS-enabled deny-by-default avant la migration de policies.
30. PostgreSQL reste la source de vérité : aucun invariant critique ajouté par les specs n'est laissé uniquement dans React/localStorage.
31. `0001` reste intact ; les corrections sont portées par `0002_domain_model_hardening.sql`.
32. La future migration Privacy/RLS s'applique sur le schéma consolidé.

---

**Fin — PLUKA Data Model V1 consolidé**
