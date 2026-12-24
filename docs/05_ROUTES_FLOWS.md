# PLUKA — Routes & Flows V1

**Fichier de référence :** `docs/05_ROUTES_FLOWS.md`  
**Statut :** Référence technique — V1  
**Date de consolidation :** 2026-09-30  
**Principe :** une adresse par chose qu'on veut montrer à quelqu'un ; l'état pour tout le reste

---

# 0. Rôle de ce document

Ce document fixe **l'arborescence de routes** des surfaces PLUKA et le rattachement de chaque écran du prototype figé à une adresse.

Il répond à trois questions :

> **Quelle est l'URL de cet écran ?**
>
> **Cet élément est-il une route ou un état ?**
>
> **Dans quelle application vit-il ?**

Il ne définit ni les droits d'accès — c'est `04_ENTITLEMENTS.md` — ni les données lisibles — c'est `03_PRIVACY_RLS.md`. Une route existe indépendamment du droit d'y voir quelque chose : `04_ENTITLEMENTS.md` §40 est explicite, « ne pas bloquer toute la route par entitlement ».

## 0.1 Documents de référence

- `docs/00_PRODUCT_SPEC.md`
- `docs/01_ARCHITECTURE.md`
- `docs/02_DATA_MODEL.md`
- `docs/03_PRIVACY_RLS.md`
- `docs/04_ENTITLEMENTS.md`
- `docs/06_DESIGN_SYSTEM.md`
- `/reference/prototype/PLUKA.dc.html`
- `/reference/prototype/PLUKA Homepage.dc.html`
- `/reference/prototype/PLUKA Organisateurs.dc.html`

### Ordre de priorité

En cas de contradiction :

1. `01_ARCHITECTURE.md` fait foi sur la répartition en applications ;
2. ce document fait foi sur la forme des routes ;
3. `03_PRIVACY_RLS.md` fait foi sur ce qu'une route peut afficher ;
4. `04_ENTITLEMENTS.md` fait foi sur qui peut en obtenir le contenu ;
5. le prototype fait foi uniquement sur l'intention d'écran.

Le prototype ne contient **aucune route** : il est bâti sur un `screen` et un `tab` en mémoire. Il ne peut donc pas trancher la forme d'une URL, seulement l'existence d'un écran.

---

# 1. Les neuf règles

Ces règles tranchent. Tout ce qu'elles ne tranchent pas est listé en §12, sans être décidé.

Les six premières sont d'origine. Les trois dernières tranchent trois cas qui figuraient en §12.

## 1.1 L'espace organisateur vit dans `apps/app`, sous `/org`

`01_ARCHITECTURE.md` §4.2 : « Le B2B reste dans la même application et le même domaine métier. Il ne possède pas son propre backend. »

Il n'y a donc pas d'`apps/organizer`. Le prototype présente l'organisateur comme un shell séparé (`screen: 'org'`, sa propre `orgNav`, sa propre barre latérale) ; c'est une intention d'interface, pas un découpage d'application.

## 1.2 Devient une route tout onglet, et tout élément qu'on veut partager par lien

Un onglet de navigation est une route. Un écran qu'on veut pouvoir envoyer à quelqu'un est une route.

Restent des **états**, jamais des routes :

- les tiroirs et panneaux latéraux ;
- les modales et feuilles ;
- les étapes d'un formulaire.

Le test est le partage, pas la profondeur. Un sous-onglet de troisième niveau est une route ; une modale de premier niveau n'en est pas une.

## 1.3 Conditions est une route, rendue en panneau sur le Plan

`…/plan/conditions` est une adresse réelle. Son rendu reste le panneau que le prototype pose sur le Plan (`tab === 'plan' && wxOpen`).

Route et rendu sont deux choses : l'URL rend le panneau partageable et profondément liable, la composition ne change pas. `04_ENTITLEMENTS.md` §40 parle d'ailleurs bien d'« une route Conditions », qu'un Free doit pouvoir ouvrir pour y voir les notices officielles et le paywall.

## 1.4 La navigation organisateur suit `ORG_GROUPS` ; les identifiants `ORG_LEGACY` deviennent des redirections

Le prototype porte deux générations de navigation. `ORG_GROUPS` est la cible :

```text
overview
course   → infos · sources · epreuves
analyse
parts
settings → event · partenaires
```

Les onze identifiants de `ORG_LEGACY` ne sont pas repris comme routes. Ils deviennent des redirections permanentes vers leur destination canonique (§7.3).

## 1.5 `/a/<token>` est une route publique, hors authentification, dans `apps/app`

La page assistance est adressée par jeton et n'a pas de session. Elle vit dans `apps/app`, pas dans `apps/www` : `01_ARCHITECTURE.md` §4.1 interdit à `www` de lire la base, et cette page lit un payload sûr (`03_PRIVACY_RLS.md` §46).

## 1.6 Les liens entre `app` et `admin` sont des liens absolus

Ce sont deux applications, deux origines. Un passage de l'une à l'autre est un `<a href>` vers `NEXT_PUBLIC_APP_URL` ou `NEXT_PUBLIC_ADMIN_URL`, jamais un `<Link>` ni une transition de routeur.

La même règle vaut de `www` vers `app`.

## 1.7 La participation naît quand le coureur valide sa course

Un `participant_race` est créé au moment où le coureur valide la course qu'il prépare, depuis la fiche épreuve — pas à la génération du plan, pas à l'achat.

Tout ce qui suit dans l'entonnoir est donc scopé : **l'objectif de course est `/courses/[participantRaceId]/objectif`**, et non une route globale.

Deux écrans de l'entonnoir restent globaux, et c'est cohérent avec la même règle :

- `/profil` — le profil trailer est une donnée d'utilisateur, pas de participation. `trail_profiles` est unique par personne, et le prototype le dit lui-même : « Il a servi à préparer tes courses précédentes. » Un seul profil sert toutes les courses.
- `/offre` — le choix d'offre n'est pas un écran de participation. Un Race Pass a une portée `participant_race`, un Pass Saison une portée `global` ; cette distinction appartient à `04_ENTITLEMENTS.md` §7 et ne change pas la forme de la route. L'entonnoir y entre en portant la participation comme contexte.

La validation passe par `attach_participant_race` (0087) : la base pose elle-même le coureur de la session, la date d'arrivée et l'attribution du canal A. Aucun client n'écrit une participation directement.

### 1.7.1 Le lien de l'organisation — `/r/[code]` (canal A)

L'organisation colle `/r/{code}` dans sa confirmation d'inscription (`00_PRODUCT_SPEC` §6.5.4). La page, publique et non indexée, montre l'édition et ses épreuves publiées ; chaque épreuve mène à sa fiche avec `?code=`. Le code suit le coureur dans l'adresse — fiche, connexion (`returnTo`), validation — jamais dans un cookie, puis se pose sur sa participation (`participant_races.referral_code_id`). Un code inconnu, coupé ou d'une autre édition est ignoré : la course s'ajoute sans attribution, et l'anomalie est journalisée. Un lien coupé affiche « Ce lien n'est plus actif ». L'organisation trouve son lien et un texte prêt à coller dans Participants.

## 1.8 La page publique de course vit dans `apps/app`, en route publique hors authentification

Il n'y a **qu'une** fiche épreuve, pas deux. Elle est servie par `apps/app`, sans session, et c'est la même page que celle de l'entonnoir : `screen: 'race'` du prototype.

Conséquences directes, à traiter comme telles :

1. `apps/app` cesse d'être entièrement non indexable. L'en-tête `X-Robots-Tag: noindex` de son `next.config.ts` doit exempter cette route, et elle seule.
2. La visibilité gouverne le rendu. Telle que l'implémentation la traite aujourd'hui : seule une course `public` est lisible sans session et indexable ; `unlisted` et `private` renvoient une 404 à un visiteur anonyme, et ne s'ouvrent qu'au participant, à l'organisation gestionnaire ou à l'admin plateforme. La 404 est volontaire — une page d'erreur d'autorisation révélerait l'existence de la course (§120).

   C'est la règle depuis le 2026-12-08 : `unlisted` demande une session, et `03_PRIVACY_RLS.md` §17 a été reformulé dans ce sens (§12.10).
3. La page lit la base sans session. C'est une lecture publique, soumise à la RLS de §16 sur la lecture publique des événements, éditions et courses.

`01_ARCHITECTURE.md` §4.1 enregistre la même décision et ne confie plus les pages publiques de courses à `apps/www`. Les deux documents disent la même chose.

## 1.9 Slugs pour les identifiants publics, UUID pour tout ce qui est privé

Une route publique porte des slugs. Une route privée porte des UUID.

Le schéma les fournit déjà, avec leurs portées d'unicité — `0001_initial_schema.sql` :

| Table           | Colonne | Unicité               |
| --------------- | ------- | --------------------- |
| `organizations` | `slug`  | globale               |
| `events`        | `slug`  | globale               |
| `editions`      | `slug`  | par `event_id`        |
| `races`         | `slug`  | par `edition_id`      |

Un `races.slug` seul ne désigne donc rien : « wild-70 » existe dans chaque édition. Le chemin public d'une course porte les trois niveaux :

```text
/epreuves/[eventSlug]/[editionSlug]/[raceSlug]
```

C'est la plus courte forme que les contraintes d'unicité rendent non ambiguë, et elle reste lisible et stable.

Les jetons ne relèvent d'aucune des deux catégories : `[token]` est un secret opaque, ni slug ni identifiant d'entité.

## 1.10 Le site d'un événement vit sur son sous-domaine, servi par `apps/app`

Spécification : `docs/features/EVENT_SITE.md`.

`{eventSlug}.pluka.run` — `{eventSlug}.localhost` en local — est reconnu par le proxy de
`apps/app` et réécrit vers les routes internes `/site/[siteSlug]` :

| Adresse du site | Route interne | Écran |
| --- | --- | --- |
| `/` | `/site/[siteSlug]` | Accueil : épreuves, infos pratiques, documents, partenaires |
| `/epreuves/[raceSlug]` | `/site/[siteSlug]/epreuves/[raceSlug]` | Fiche épreuve habillée |
| `/documents/[sourceId]` | `/site/[siteSlug]/documents/[sourceId]` | Téléchargement d'un document diffusé (redirection vers une adresse signée, 1 min) |

Règles :

1. La racine des sites est l'hôte de l'app sans son `app.` ; les sous-domaines réservés à
   PLUKA ne sont jamais des sites.
2. `/site/...` atteint depuis l'hôte de l'app répond 404.
3. Un site n'ouvre pas de session : le proxy n'y rafraîchit aucun cookie.
4. Les en-têtes se décident sur l'hôte : un site est indexable, sous une politique de
   contenu stricte ; l'app reste `noindex`.
5. Rien en ligne à l'adresse : 404. Un ancien slug : redirection permanente, même chemin.
6. La fiche épreuve du site est la fiche publique de §1.8, rendue par le même composant ;
   « Préparer ma course » mène à celle de l'app, où naît la participation (§1.7).

---

# 2. Les trois applications

| Application  | Origine                 | Indexable          | Session          |
| ------------ | ----------------------- | ------------------ | ---------------- |
| `apps/www`   | `NEXT_PUBLIC_SITE_URL`  | oui                | aucune           |
| `apps/app`   | `NEXT_PUBLIC_APP_URL`   | non, sauf §1.8     | requise, sauf §4 |
| `apps/admin` | `NEXT_PUBLIC_ADMIN_URL` | non                | requise + rôle   |

`apps/worker` n'expose pas de route HTTP de produit.

---

# 3. `apps/www` — site public

```text
/                        Homepage coureur
/organisateurs           Landing organisateurs
/contact                 Contact — formulaire à sujets, envoyé à hello@pluka.run (§12.9)
/confidentialite         Politique de confidentialité
/cgu                     Conditions d'utilisation
/mentions-legales        Mentions légales
/faq                     Questions des deux landings réunies — non indexée (§12.9)
/a-propos                À propos, provisoire — non indexée (§12.9)
/cgv                     Conditions générales de vente (2026-12-22) — masquées (404, aucun lien) tant que le vendeur n’existe pas (décision du 2026-12-24)
/blog                    Bientôt — non indexée
/courses                 Liste des courses avec recherche — non indexée tant qu'aucune course ne l'est (§12.11)
/courses/[event]         Un événement et ses formats ; un seul format redirige vers la course — même règle
/courses/[event]/[race]  Page de course, gabarit sur une course fictive — non indexée (§12.11)
/preparation-trail       Redirection permanente vers /guides/sacs-ultra-trail (décision du 2026-12-24)
/plan-de-course          Page produit Plan de course (brief SEO 2026-12-22, lot 4)
/nutrition               Page produit Nutrition (lot 4)
/preparation             Page produit Préparation : matériel obligatoire, matériel personnel, sacs, tâches (décision du 2026-12-23)
/assistance              Page produit Assistance, « page accompagnant » du brief SEO §2, avancée avant l'ouverture (décision du 2026-12-23)
/tarifs                  Offres coureur, montants lus dans content/offers.ts (lot 4)
/organisateurs/exemple-brief  Brief avant-course de démonstration, course fictive, indexable (lot 4)
/guides                  Guides relus ; non indexée tant qu'aucun guide n'est relu (lot 5)
/guides/[slug]           Un guide, écrit dans le code (MDX) ou dans l'administration (décision du 2026-12-24) ; un guide du code en brouillon reste lisible et non indexé, un brouillon de l'administration n'existe pas pour le site (404)
/api/guides/revalidate   Rafraîchit le cache des guides à la demande de l'administration (secret partagé, 01_ARCHITECTURE §4.1)
```

Deux landings et des pages secondaires, contenu statique, aucune donnée privée (`01_ARCHITECTURE.md` §4.1). Seuls les guides publiés se lisent en base, mis en cache et rafraîchis à la publication.

Le commutateur d'audience de l'en-tête relie les deux par `<Link>` interne. Tous les appels à l'action renvoient vers `NEXT_PUBLIC_APP_URL` en absolu (§1.6).

Les ancres de section sont normatives : elles sont citées par les menus, par les pieds de page et entre les deux pages. Elles sont listées dans l'ordre de la page (réalignées sur le code le 2026-12-23) ; `#ressources` n'existe que lorsqu'un guide relu est publié.

| Page             | Ancres                                                                                                                  |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `/`              | `#top` `#comment` `#sources` `#produit` `#autour` `#conditions` `#saison` `#tarifs` `#ressources` `#questions` `#beta` |
| `/organisateurs` | `#top` `#fonctionnement` `#pourquoi` `#espace` `#brief` `#participants` `#pass-edition` `#questions` `#contact` |

---

# 4. `apps/app` — zone publique

Six routes seulement échappent à la session.

```text
/connexion                                     Connexion par lien magique
/auth/callback                                 Route Handler — échange du jeton
/a/[token]                                     Page assistance, par jeton (§1.5)
/invitation/[token]                            Invitation participant, par jeton
/invitation-equipe/[token]                     Invitation à l'équipe d'une organisation (0033)
/epreuves/[eventSlug]/[editionSlug]/[raceSlug] Fiche épreuve publique (§1.8, §1.9)
```

## 4.1 `/a/[token]`

Rendu du payload sûr de `03_PRIVACY_RLS.md` §46. Aucune session, aucun compte à créer — c'est la promesse tenue par la homepage (« Un lien privé suffit : pas de compte à créer de son côté »).

Les trois étapes de la page restent l'état interne d'un écran unique.

## 4.2 `/invitation/[token]`

Le lien envoyé par l'organisation. C'est par définition une adresse partagée : elle est une route.

Les trois étapes du prototype (`invStep` 0 à 2) sont des étapes de formulaire, donc un état (§1.2).

**Remarque de confidentialité, hors périmètre de ce document :** le prototype préremplit prénom, nom, email, dossard et vague. `03_PRIVACY_RLS.md` §28 impose de minimiser l'email ; le contenu exact du payload de cette route appartient à `03_PRIVACY_RLS.md`, pas ici.

**État livré (0069).** Sans session, la page montre l'événement, l'épreuve, la date de départ, l'adresse masquée et si l'accès est offert, puis propose la connexion avec retour. Connecté, un bouton active l'invitation ; une autre adresse est refusée sans citer celle attendue. Activée, la page renvoie vers `/courses/[participantRaceId]/objectif`. Elle n'est pas indexée, n'envoie pas de referrer, et répond 404 tant que le flag `participant_invitations` est coupé. Côté organisation, l'écran Participants porte « Inviter les participants » à côté de l'import, l'état d'invitation de chaque ligne, et le renvoi dans le panneau Corriger.

**Relance, tranché le 2026-12-14 (0156).** La relance est manuelle : « Relancer N participants » dans Participants, ou dans la console PLUKA. Elle ne vise qu'un invité dont la dernière invitation est partie depuis au moins 7 jours, sans erreur d'envoi et non expirée, qui n'a pas activé son compte, n'a pas refusé d'être contacté et n'a pas moins de 15 ans. Elle s'arrête au départ de son épreuve, et après trois relances. Elle remplace l'invitation par une nouvelle, avec un e-mail qui commence par « Rappel ». Le geste est réservé à l'owner, à l'admin et à l'équipe PLUKA, et il est inscrit au journal avec le nombre de relances.

**Export CSV, tranché le 2026-12-14 (0157).** « Exporter la liste (CSV) » donne, pour l'owner, l'admin et l'équipe PLUKA, la liste complète de l'édition. Le fichier contient le nom, le prénom, l'adresse, l'épreuve, le dossard, la vague, la date d'inscription et son origine, et le statut PLUKA. Rien de la préparation n'y figure (03_PRIVACY_RLS §88). Le fichier naît dans la réponse (`no-store`, `noindex`) et n'est jamais stocké. Chaque export est inscrit au journal avec son nombre de lignes, sans adresse. Une cellule qui commence par `=`, `+`, `-` ou `@` est neutralisée pour le tableur.

## 4.3 `/epreuves/[eventSlug]/[editionSlug]/[raceSlug]`

La fiche épreuve, unique et publique (§1.8). C'est à la fois la page indexable de la course et la première étape de l'entonnoir : c'est ici que le coureur valide la course qu'il prépare, et c'est cette validation qui crée la participation (§1.7).

Elle est donc lue dans deux situations :

- **sans session** — elle présente la course et propose de la préparer, ce qui mène à `/connexion` en conservant la destination (§9.4) ;
- **avec session** — la validation crée le `participant_race` et redirige vers `/courses/[participantRaceId]/objectif`.

La visibilité de la course décide du rendu, pas de la route : `public`, `unlisted` ou `private` (§1.8).

C'est la seule route de `apps/app` qui porte des slugs, et la seule qui puisse être indexée.

---

# 5. `apps/app` — espace coureur

## 5.1 Zone globale

```text
/                        Accueil coureur
/saison                  Ma saison
/sorties                 Mes sorties — liste
/sorties/[outingId]      Sortie — aperçu
/sorties/[outingId]/plan
/sorties/[outingId]/nutrition
/sorties/[outingId]/materiel
/bibliotheque            Ma bibliothèque — redirige vers /materiel
/bibliotheque/materiel
/bibliotheque/produits   Mes produits nutrition — la banque où puise la Nutrition
/bibliotheque/sacs
/bibliotheque/strategies
/produits                → redirige vers /bibliotheque/produits (décision du 2026-12-03)
/communaute              Communauté de l'édition — ?edition=, ?categorie= (§12.4)
/communaute/nouveau      Créer un sujet
/communaute/sujets/[threadId]
```

Ces routes ne portent pas de course dans leur chemin : elles correspondent aux cinq entrées de `navGlobal` du prototype, qui vivent au-dessus d'une course particulière.

`/` affiche les actions prioritaires de la course courante, choisie par le sélecteur de l'en-tête. Ce choix est un état, pas un segment d'URL : on ne partage pas son propre accueil.

Les quatre onglets de la bibliothèque (`bTab`) et les quatre onglets d'une sortie (`sortieTab`) sont des onglets, donc des routes (§1.2).

Créer une sortie (`sortieNew` du prototype) est un état de la liste, `/sorties?nouvelle`, pas une route : c'est un formulaire qui ouvre la sortie créée, `/sorties/[outingId]`. Sans droit de créer, `?nouvelle` affiche la liste. Une sortie inexistante ou d'un autre rend un 404.

## 5.2 Zone course

```text
/recherche                                  Trouver ma course

/courses/[participantRaceId]                → redirige vers /plan
/courses/[participantRaceId]/objectif        Mon objectif (§1.7)
/courses/[participantRaceId]/plan            Plan de course
/courses/[participantRaceId]/plan/conditions Conditions — panneau sur le Plan (§1.3)
/courses/[participantRaceId]/nutrition
/courses/[participantRaceId]/preparation     → redirige vers /materiel
/courses/[participantRaceId]/preparation/materiel
/courses/[participantRaceId]/preparation/sacs
/courses/[participantRaceId]/preparation/todo
/courses/[participantRaceId]/assistance
/courses/[participantRaceId]/course          La course — informations officielles
/courses/[participantRaceId]/apres-course
/courses/[participantRaceId]/demander       Demander à PLUKA — tiroir depuis l'en-tête (§12.7, 0138)
/courses/[participantRaceId]/race-pack      Race Pack imprimable — depuis la bannière du Plan (00 §40, 2026-12-07)
```

`/courses/[participantRaceId]` n'a pas d'écran propre : le prototype n'a pas d'accueil de course, il ouvre sur le Plan. La route redirige.

Le segment est un `participant_race_id`, pas un `race_id` : tout ce qui vit sous `/courses/` est la préparation d'une personne, et porte donc un UUID (§1.9). `/epreuves/…` est l'inverse — la course elle-même, avant toute participation, publique et en slugs (§4.3).

`/objectif` est scopé parce que la participation existe déjà quand on y arrive (§1.7). L'aperçu du plan qui le suit dans le prototype — `screen: 'preview'` — n'est pas une route : c'est le premier état de `/plan`.

Les trois onglets de Préparation (`prepTab`) sont des routes. La sous-application Nutrition est une route ; ses quarante clés d'état, dont son assistant en étapes, restent un état.

## 5.3 Entonnoir d'entrée

L'entonnoir traverse les trois zones : public, global, puis scopé à la participation dès qu'elle existe.

```text
/recherche                                      Trouver ma course              global
/epreuves/[eventSlug]/[editionSlug]/[raceSlug]  Fiche épreuve — validation     public
/profil                                         Profil trailer                 global
/profil/repere                                  Couples de calibrage du Repère (bêta, 0074)
/courses/[participantRaceId]/objectif           Mon objectif                   participation
/offre                                          Choix de l'offre               global
/courses/[participantRaceId]/plan               Génération, puis premier plan  participation
```

La bascule se fait à la fiche épreuve : la validation crée le `participant_race` (§1.7). Tout ce qui vient après peut donc être scopé, et l'est dès que l'écran porte sur cette course.

`/profil` et `/offre` restent globaux, pour les raisons données en §1.7.

Une course connue du catalogue mais sans fiche (`00_PRODUCT_SPEC.md` §4.2) s'arrête à `/recherche` : le coureur la demande depuis la liste des résultats, ou signale une course absente par « Ma course n'est pas sur PLUKA ». Aucune route nouvelle — le résultat revient sur `/recherche`, et la demande s'affiche dans `/saison`, section « En préparation ».

Les quatre étapes du profil trailer (`profStep` : `intro`, `a`, `b`, `recap`, plus l'état `known`) sont des étapes de formulaire, donc un état (§1.2).

Les écrans `building` et `ready` du prototype ne sont pas des routes : ce sont deux états transitoires du Plan — génération en cours, puis premier plan disponible. Ils appartiennent à `/courses/[participantRaceId]/plan`.

L'écran `mobile` du prototype n'est pas une route : c'est une largeur de fenêtre.

## 5.4 Ce qui reste un état

Aucun de ces éléments n'a d'URL.

| Élément du prototype       | Nature                    |
| -------------------------- | ------------------------- |
| `wxOpen`                   | panneau — mais route §1.3 |
| `srcOpen`                  | tiroir de source          |
| `reportFor`                | modale de signalement     |
| `tiersOpen`                | feuille de paywall        |
| `settingsOpen`             | tiroir de réglages        |
| `shareOpen`, `sharePerson` | modale de partage         |
| `racePickerOpen`           | sélecteur d'en-tête       |
| `nutStep`, `nut*`          | étapes et panneaux        |
| `profStep`                 | étapes de formulaire      |
| `invStep`                  | étapes de formulaire      |
| `sortieNew`, `sortieRev`   | formulaires               |
| `plusOpen`                 | menu mobile               |

---

# 6. `apps/app` — espace organisateur, sous `/org`

## 6.1 Arborescence

**La portée est l'organisation** (§12.1, tranché le 2026-10-06). L'appartenance passe par `organization_members`, l'équipe est celle de l'organisation, et une organisation qui vient d'être créée n'a encore ni événement ni édition : une portée d'édition l'aurait laissée sans espace.

```text
/org                                              Mes organisations
/org/nouvelle-course                              Créer une course

/org/[organizationId]                             Accueil organisateur
/org/[organizationId]/course                      → redirige vers /informations
/org/[organizationId]/course/informations
/org/[organizationId]/course/sources
/org/[organizationId]/course/epreuves
/org/[organizationId]/analyse
/org/[organizationId]/participants
/org/[organizationId]/communaute                  Modération de la Communauté de l'édition (§6.5, 0116)
/org/[organizationId]/parametres                  → redirige vers /evenement
/org/[organizationId]/parametres/evenement
/org/[organizationId]/parametres/partenaires
/org/[organizationId]/parametres/site                Site de l'événement : identité, inscription, infos pratiques, mise en ligne (EVENT_SITE)
/org/[organizationId]/parametres/equipe           Équipe : membres, rôles, invitations (0033)
```

La correspondance avec `ORG_GROUPS` (§1.4) est directe :

| `orgTab` / `orgSub`  | Route                                         |
| -------------------- | --------------------------------------------- |
| `overview`           | `/org/[organizationId]`                       |
| `course` / `infos`   | `/org/[organizationId]/course/informations`    |
| `course` / `sources` | `/org/[organizationId]/course/sources`         |
| `course` / `epreuves`| `/org/[organizationId]/course/epreuves`        |
| `analyse`            | `/org/[organizationId]/analyse`                |
| `parts`              | `/org/[organizationId]/participants`           |
| `settings` / `event` | `/org/[organizationId]/parametres/evenement`   |
| `settings` / `partenaires` | `/org/[organizationId]/parametres/partenaires` |
| `orgTeam` (sous `settings`) | `/org/[organizationId]/parametres/equipe` |

L'équipe est un sous-onglet de Paramètres : le prototype pose « Équipe » dans l'écran Paramètres (`orgSettings`). Elle devient une route parce qu'on veut pouvoir y renvoyer un propriétaire (§1.2).

**Une seule organisation, pas de choix (décision du 2026-12-14).** `/org` n'affiche « Mes organisations » qu'à un compte membre de plusieurs organisations : avec une seule, il ouvre directement son Accueil, et le lien « Mes organisations » disparaît de la colonne. Sans organisation, `/org` explique comment y accéder.

**Le choix de l'édition à l'intérieur de l'organisation est tranché — voir §12.1.**

**État livré.** Seules `/org`, `/org/[organizationId]` (Accueil), `/org/[organizationId]/course/informations`, `/org/[organizationId]/course/sources`, `/org/[organizationId]/course/epreuves`, `/org/[organizationId]/participants`, `/org/[organizationId]/communaute`, `/org/[organizationId]/parametres/equipe` et `/org/[organizationId]/parametres/site` ont un écran. Les onglets de l'organisation sont Accueil, Ma course, Participants, Communauté (owner et admin, flag `community` — §6.5), Site et Équipe, tant qu'Analyse n'existe pas. Dans Ma course, l'écran Épreuves porte, épreuve par épreuve, sa trace GPX, ses points de passage et barrières, son matériel et son annulation. L'accueil ne parle que de ce que PLUKA connaît déjà : l'état du site, l'édition, les invitations ; Paramètres n'affiche que ces deux onglets. Tant que l'accueil et l'onglet Événement n'existent pas, `/org/[organizationId]` et `/org/[organizationId]/parametres` redirigent vers l'équipe ; ces redirections tomberont quand leurs écrans arriveront. L'espace n'est ouvert qu'aux membres : un non-membre reçoit un 404, qui ne confirme pas l'existence de l'organisation. La gestion de l'équipe reste réservée au propriétaire (03_PRIVACY_RLS §15) ; les autres rôles voient l'écran et la raison du refus.

## 6.2 Ce qui reste un état

```text
impStep 1–4          assistant d'import participants
riEnrichStep 0–3     assistant d'enrichissement du peloton
riAnswer             modale de réponse officielle
orgImpact            modale d'analyse d'impact avant publication
orgMailOpen          aperçu du mail d'invitation
orgInvitePreview     aperçu de l'invitation
orgEditOpen          édition d'une information
orgRaceOpen          édition d'une épreuve
riPrivacy            note de confidentialité
createStep 0–5       étapes de création d'une course
```

## 6.3 Aperçu participant

Le prototype offre `previewAs`, qui fait basculer l'organisateur dans le shell coureur.

**Cette fonctionnalité n'a pas de route dans ce document, et ne doit pas en recevoir tant que son contenu n'est pas tranché.** `03_PRIVACY_RLS.md` §5 porte **Jamais** pour l'organisation sur Plan, Préparation, Nutrition et Assistance, et §26 les exclut nommément de l'accès opérationnel. Tel que le prototype est construit, l'aperçu rend ces quatre domaines.

C'est un arbitrage de confidentialité, pas de routage : il appartient à `03_PRIVACY_RLS.md`.

## 6.4 Brief organisateur

`riBrief` est un panneau dans le prototype, donc un état (§1.2).

Mais la landing organisateurs promet explicitement : « Partagez-le avec votre équipe : tout le monde n'a pas besoin d'un compte PLUKA pour en profiter. » La page `/org/[organizationId]/brief` et le partage `/b/[token]` sont tranchés au §12.3 (2026-12-05).

## 6.5 Modération de la Communauté

Décision produit du 2026-11-27. Le prototype n'a pas d'écran de modération. L'owner et l'admin de l'organisation modèrent la Communauté de l'édition (03_PRIVACY_RLS §55) à deux endroits :

- **`/org/[organizationId]/communaute`**, onglet « Communauté » de l'organisation, présent quand la Communauté est ouverte (`community`) et seulement pour l'owner et l'admin : l'editor et le viewer n'ont aucun accès à la Communauté (§53). L'édition se choisit comme dans Ma course (§12.1). Deux listes : les **contenus signalés**, un par contenu avec ses signalements — motif, précisions, date, jamais le déclarant —, et les **contenus masqués** ;
- **dans un sujet** de `/communaute`, l'owner et l'admin voient sur le sujet et sur chaque réponse « Masquer » ou « Rétablir », et le nombre de signalements ouverts. Masquer ne demande pas de signalement.

Précisé le 2026-12-02 : l'onglet porte le CTA « Voir les discussions », vers `/communaute?edition=<editionId>`. Cette adresse ouvre la Communauté à l'owner et à l'admin **même sans participation** à l'édition (03_PRIVACY_RLS §53 les compte parmi ses lecteurs) : en mode modération, ils lisent les discussions, masquent et rétablissent, mais n'écrivent pas — ni sujet, ni réponse, ni « utile », ni signalement. La bande les ramène aux signalements (« Signalements à traiter »), comme le pied de chaque discussion qu'ils modèrent. Un owner ou un admin qui court aussi l'édition y garde son accès de participant, avec les gestes de modération en plus.

Précisé le 2026-12-02 : l'Accueil organisateur rappelle les contenus signalés de l'édition affichée, pour l'owner et l'admin seulement — un sujet « À faire » : « N contenus à traiter dans la Communauté », dont le geste « Traiter les signalements » ouvre l'onglet sur la même édition. Rien de signalé : pas de sujet. Il passe après une contradiction dans les informations, avant les manques du site (00_PRODUCT_SPEC §26).

Précisé le 2026-12-02 : dans `/communaute`, la modération voit après les catégories, séparée d'elles par un filet et d'un autre ton (pointillé ambre), la puce « Masqués » et son nombre. Elle ouvre `/communaute?edition=<editionId>&vue=masques` : les sujets et réponses masqués de l'édition, avec « Rétablir » et le lien vers leur discussion, sous la mention « Visible par la modération seulement ». Les participants n'ont ni la puce ni la vue : `vue=masques` leur montre la liste ordinaire. Sur mobile, où la rangée défile, la puce passe en tête.

Gestes (fonctions de 0116, chacune journalisée) :

| Geste            | Effet sur le contenu                                    | Effet sur les signalements ouverts du contenu                       | Audit               |
| ---------------- | ------------------------------------------------------- | ------------------------------------------------------------------- | ------------------- |
| Masquer          | `published → hidden`, avec un motif montré à l'auteur (0117) | `→ resolved`, ceux des réponses d'un sujet compris (même règle que §7.5) | `community.hide`    |
| Rétablir         | `hidden → published`                                    | aucun : rien n'est rouvert                                          | `community.restore` |
| Garder en ligne  | aucun                                                   | `→ dismissed`, ceux de ce contenu seulement                         | `community.keep`    |
| Changer la catégorie (sujet, 0118) | la catégorie, d'un sujet en ligne ou masqué ; refusé sur un sujet supprimé | aucun                                     | `community.recategorize` |

Précisé le 2026-12-02 (0119) : masquer prévient aussi l'auteur par e-mail (motif, précision, lien vers son contenu, recours), envoyé par le worker ; un contenu rétabli avant l'envoi n'envoie rien.

Décision du 2026-12-02 : la catégorie choisie par l'auteur (« Autre » par défaut) peut être fausse. Dans un sujet, la modération voit « Changer » à côté de sa catégorie. L'auteur ne la change pas lui-même après publication.

Garder en ligne classe ensemble les signalements d'un contenu : l'écran les présente ensemble, et la décision porte sur le contenu, pas sur un motif. La console PLUKA garde son geste signalement par signalement (§7.5). Un contenu supprimé par son auteur ne montre plus ni titre ni texte, ne se rétablit pas, et son signalement se clôt par « Clore ». Un geste qui ne change plus rien (double clic) réussit sans rien écrire.

---

# 7. `apps/admin` — administration PLUKA

## 7.1 Arborescence

```text
/connexion
/auth/callback
/refuse

/                                Vue d'ensemble (§12.5)
/vue-d-ensemble                  → redirige vers /
/validation                      File de validation globale
/organisations
/organisations/nouvelle          Créer une organisation — hors prototype, 00_PRODUCT_SPEC §3.5
/organisations/[organizationId]  Fiche et édition d'une organisation — migration 0031
/evenements                      Liste des événements
/evenements/nouveau              Créer un événement — `adminNewEvent`, un écran par étape (`?etape=1…4`)
/evenements/[eventId]            Vue d'ensemble : à faire, résumé du matériel, éditions et épreuves, statut, organisation (changement : super-admin, 0044). Onglets : Vue d'ensemble · Matériel · Documents
/evenements/[eventId]/materiel   Matériel de l'édition (`?edition=`, la plus récente sinon) : tableau pièce × épreuve, une exigence par case, propositions des sources à relire (0046, 0048)
/evenements/[eventId]/documents  Étape 5 : pages et documents du site, dépôt de PDF, analyse (0040, 0042)
/courses/[raceId]                Administration d'une course
/courses/[raceId]/revue          Revue des extractions de cette course
/courses/[raceId]/informations   Informations publiées : corriger, supprimer (retrait), restaurer (0043)
/courses/[raceId]/informations/[factId]  Une information : correction, retrait, historique (0043)
/courses/[raceId]/backtest       Backtest de l'analyse bêta, après la course (RI17, 0137 ; flag race_intelligence)
/sources
/sources/[sourceId]              pas d’écran — voir §7.2
/produits                        → redirige vers /produits/catalogue
/produits/catalogue              Fiches validées
/produits/a-verifier             Fiches à vérifier
/produits/archives               Fiches archivées (0039)
/produits/tous                   Toutes les fiches (0039)
/produits/nouveau                Nouveau produit (0039)
/produits/import                 Import CSV du catalogue (0039)
/produits/[productId]            Fiche produit, édition (0039)
/produits/signalements           état vide explicite — voir §7.2
/signalements
/signalements/[reportId]         lecture journalisée
/utilisateurs
/utilisateurs/[userId]           lecture journalisée
/utilisateurs/beta               testeurs bêta : ouvrir, prolonger, retirer (0073)
/guides                          Guides du site public : liste, publier, dépublier (0178, décision du 2026-12-24)
/guides/nouveau                  Nouveau guide : éditeur, référencement, brouillon
/guides/[guideId]                Un guide : éditer, publier, dépublier, supprimer un brouillon ; un guide du code ne se publie ou dépublie que
/traitements                     Imports et traitements
/journal                         → redirige vers /parametres/journal (ancienne adresse)
/parametres                      → premier onglet permis : /equipe (super-admin), /journal sinon
/parametres/equipe               Équipe PLUKA — super-admin (0035, 0036)
/parametres/journal              Journal d'audit — tout le staff (déplacé le 2026-10-07)
/parametres/repere               Calibrage du Repère : agrégats anonymes (0074)
/invitation-equipe/[token]       Invitation à l'équipe PLUKA — hors équipe, par jeton
```

Les dix entrées de l'`adminNav` du prototype y sont toutes présentes. Les trois sous-onglets de Produits nutrition (`bankTab`) sont des onglets, donc des routes (§1.2). L'entrée « Guides » s'y ajoute (décision de Clément du 2026-12-24) : hors prototype, réservée au `pluka_admin`.

L'administration s'ouvre sur la Vue d'ensemble, à `/`, comme dans le prototype ; la liste des événements est à `/evenements`, et l'ancienne adresse `/vue-d-ensemble` redirige vers `/` (tranché le 2026-12-08, §12.5).

`/courses/[raceId]` se rejoint par Événements → événement → épreuve, et `adminNav` ne change pas (§12.6 tranché).

La liste des événements porte la pastille de type du prototype. Elle se lit sur `events.management_status`, jamais sur la présence d'`organization_id` : `organizer_managed` → « Partenaire », `community` → « Communautaire », `pluka_managed` → « Maintenu par PLUKA ». Ce dernier libellé est absent du prototype et a été décidé pour la console. À la création, la règle est posée (décision produit du 2026-10-07) : un événement créé avec une organisation est `organizer_managed`, sans organisation `pluka_managed` — création manuelle comme depuis le site officiel (0041). Aucune contrainte ne lie ensuite les deux colonnes ; un écart entre elles se voit donc à l'écran au lieu d'être masqué.

`/organisations/nouvelle` crée une organisation par `admin_create_organization` (migration 0030), réservée à `pluka_admin` et auditée. Le prototype n'a pas ce geste ; il vient de « gestion d'organisations » (00_PRODUCT_SPEC §3.5). Le statut ne se choisit pas : la ligne prend le défaut de la colonne, `active`. L'organisation naît sans membre — rattacher un premier responsable n'est pas couvert.

`/organisations/[organizationId]` est la fiche, ouverte par « Ouvrir » ; elle édite le nom, l'email de contact, le site web et le statut par `admin_update_organization` (migration 0031), auditée — l'entrée nomme les champs modifiés, jamais leurs valeurs hors statut. Le slug ne se modifie pas après la création. Hors « Active », la ligne n'est plus publique (`organizations__select__active`) et le site de l'événement est hors ligne. « Suspendu » met en plus l'organisation en lecture seule pour tous ses membres, sans rien effacer ni retirer aux coureurs (03_PRIVACY_RLS §114, migration 0143). Depuis le 2026-12-08, la fiche porte un panneau « Accès de l'organisation » avec « Suspendre l'organisation » (confirmé en deux temps) ou « Réactiver l'organisation » ; le geste relit la fiche et ne change que le statut. « Terminé » reste dans « Modifier les informations ».

La fiche propose aussi la suppression (`admin_delete_organization`, migration 0032), confirmée par une case et auditée. Elle n'est acceptée que pour une organisation **sans aucune donnée liée** : membre, événement, source, provenance d'une information publiée, notice, droit, import. Les clés étrangères effaceraient sinon des accès (`cascade` sur les memberships) ou une traçabilité (`set null` sur la provenance de versions publiées, immuables). Une organisation qui a servi se termine par le statut « Terminé ». Depuis la migration 0037, la fiche dit **avant le clic** ce qui retient l'organisation — « 2 événements, 4 informations publiées » — à partir de la même définition que la suppression (`private.organization_dependencies`), et ne propose le bouton que lorsque rien ne la retient.

**Suppression par un super-admin (migration 0038, décision produit du 2026-10-07)** : un super-admin supprime une organisation **quoi qu'elle porte**, après une seule case de confirmation. Ses membres (accès coupés), invitations et imports de participants disparaissent ; ses événements sont **détachés** et deviennent « Maintenus par PLUKA » ; les préparations et les droits déjà accordés aux coureurs, et la provenance des informations publiées, sont conservés. Pour cela la ligne reste en **pierre tombale** (`organizations.deleted_at`, statut `archived`, slug libéré), invisible partout : un droit « Inclus organisateur » et une notice officielle doivent nommer leur organisation (contraintes de 0001, §13). Le panneau annonce avant la confirmation ce qui sera retiré, détaché et conservé. Un admin, lui, ne supprime toujours qu'une organisation vide.

La fiche porte aussi l'**équipe** (migration 0033) : les membres avec leur rôle modifiable et leur retrait confirmé, les invitations ouvertes avec leur révocation, et le formulaire d'invitation par email. Les quatre rôles de 0001 sont proposés, sous les libellés de l'`orgTeam` du prototype : Propriétaire, Administrateur, Éditeur, Lecture seule. Une organisation garde toujours au moins un propriétaire.

`/invitation-equipe/[token]` (apps/app) reçoit le lien de l'email : aperçu minimal sans session (organisation, rôle, état du lien), connexion avec retour, puis acceptation, réservée au compte dont l'adresse est celle de l'invitation. Le lien expire au bout de 7 jours — durée décidée pour ce lot, aucune spécification ne la chiffrait. La page n'est pas indexée et n'envoie pas de referrer.

Le propriétaire gère la même équipe depuis l'espace organisateur, sous `/org/[organizationId]/parametres/equipe` (§6.1). **Non livré :** la limitation de débit des routes à jeton (AGENTS §64).

Deux routes de détail ouvrent des données personnelles — `/signalements/[reportId]` et `/utilisateurs/[userId]`. Leur lecture s'inscrit dans `private.audit_logs` avant de rendre quoi que ce soit, ainsi que la recherche d'`/utilisateurs` (migration 0028). Les lectures opérationnelles — compteurs, sources, produits, traitements, journal — ne s'y inscrivent pas : chaque visite du journal y ajouterait une ligne, et le bruit masquerait les accès que §104 veut rendre visibles.

## 7.2 Ce qui n'a pas d'écran

Deux adresses de §7.1 ne rendent pas d'écran de données, et pour deux raisons différentes :

| Route                          | Raison                                                                                                                                                          |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/sources/[sourceId]`          | Idem. Le détail d'une source vit aujourd'hui dans le tiroir de provenance de la revue, qui montre snapshot, bloc, page et extrait.                               |
| `/produits/signalements`       | Signaler une fiche nutrition n'existe pas en base : `community_reports` ne porte que `thread_id` et `post_id`, avec une contrainte qui en exige exactement une. L'écran le dit, plutôt que de recycler une autre file. |

## 7.3 Tables `private.*`

Aucune route ne lit une table `private.*` depuis un client. `03_PRIVACY_RLS.md` §8 les réserve au `service_role` : `/traitements` et `/parametres/journal` passent par un use case serveur.

## 7.4 Redirections héritées de l'organisateur

`ORG_LEGACY` du prototype porte onze identifiants. Aucun n'est une route ; chacun redirige.

| Identifiant hérité | Redirection permanente vers               |
| ------------------ | ----------------------------------------- |
| `infos`            | `/org/[organizationId]/course/informations`     |
| `sources`          | `/org/[organizationId]/course/sources`          |
| `epreuves`         | `/org/[organizationId]/course/epreuves`         |
| `participants`     | `/org/[organizationId]/participants`            |
| `invitations`      | `/org/[organizationId]/participants`            |
| `analytics`        | `/org/[organizationId]/participants`            |
| `insights`         | `/org/[organizationId]/participants`            |
| `peloton`          | `/org/[organizationId]/analyse`                 |
| `previsions`       | `/org/[organizationId]/analyse`                 |
| `partenaires`      | `/org/[organizationId]/parametres/partenaires`  |

Quatre identifiants convergent vers `participants` et deux vers `analyse` : la refonte a fusionné des écrans. Une redirection ne préserve donc pas toujours le sous-écran d'origine.

## 7.5 Écritures de la console (lot 4b, migration 0029)

Cinq gestes, chacun porté par une fonction `security definer` qui vérifie `platform_role` en première instruction, contrôle la transition sur la ligne verrouillée et écrit son entrée dans `private.audit_logs` dans la même transaction. Le domaine (`packages/domain/src/admin/actions.ts`) valide l'entrée et traduit les refus — `42501` en `forbidden`, `P0002` en `not_found`, `55000` en `invalid_state` — sans redoubler la garde.

| Route                     | Geste                | Transition                                                        | Confirmation | Entrée d'audit               |
| ------------------------- | -------------------- | ----------------------------------------------------------------- | ------------ | ---------------------------- |
| `/signalements/[reportId]` | Masquer le contenu   | contenu `published → hidden` ; signalements ouverts `→ resolved`  | oui          | `report.hide_content`        |
| `/signalements/[reportId]` | Classer sans suite   | ce signalement `→ dismissed`                                      | non          | `report.dismiss`             |
| `/traitements`            | Relancer             | job `failed → queued`, tentatives à zéro, événement outbox rejoué | non          | `job.retry`                  |
| `/produits/a-verifier`    | Valider              | fiche `draft → validated`                                         | non          | `nutrition_product.validate` |
| `/produits/a-verifier`    | Refuser              | fiche `draft → archived`                                          | oui          | `nutrition_product.archive`  |
| `/produits/catalogue`     | Archiver             | fiche `validated → archived`                                      | oui          | `nutrition_product.archive`  |

Règles de modération :

- masquer clôt **tous** les signalements ouverts (`open`, `reviewed`) sur le contenu, sous **une seule** entrée d'audit ; masquer un fil clôt aussi ceux de ses messages ;
- classer sans suite ne clôt que le signalement traité ;
- chaque signalement garde son motif et son déclarant : seuls `status` et `resolved_at` changent ;
- l'entrée `report.hide_content` liste les signalements clos dans `closedReportIds`. La console n'a pas de restauration ; celle de 0116 (§6.5), ouverte à l'organisation et à l'admin PLUKA, ne rouvre rien automatiquement, et c'est cette liste qui permet de retrouver les signalements concernés ;
- `deleted` n'est jamais posé par la console : la suppression relève de la rétention (`03_PRIVACY_RLS.md` §93).

Règles d'écran :

- un bouton suit le **statut** de l'objet, jamais le rôle de la personne qui regarde. Un refus de droit revient de la base et s'affiche dans le formulaire, sous le bouton (`role="alert"`) ;
- un geste destructeur se confirme par une case explicite, que le schéma du domaine revérifie : une requête sans elle est refusée avant d'atteindre la base ;
- un succès redirige vers l'écran avec `?fait=`, et l'écran l'annonce en `role="status"`. Après une décision, le détail d'un signalement n'est pas rechargé : le relire écrirait une seconde lecture auditée que personne n'a demandée.

## 7.6 Shell de la console

Décision produit du 2026-10-06 : la console suit la barre latérale du prototype (`screen === 'admin'`), et non plus un bandeau d'onglets. `06_DESIGN_SYSTEM.md` §69 en note l'exception.

- **À partir de 1100 px** — le seuil du prototype : barre latérale Ardoise de 238 px. Marque (symbole Lichen et « Administration »), « Équipe PLUKA · toutes organisations », les dix entrées de §7.1 avec leur icône, et en pied « Espace organisateur » et « Espace coureur » (§8).
- **En dessous** : les dix entrées en onglets sous le bandeau, sans icône.
- **Bandeau du haut**, aux deux largeurs : « Administration PLUKA » et le badge « Équipe interne ». Fond plein et filet, sans le flou du prototype (AGENTS.md §42).
- **Le choix entre les deux variantes est fait en CSS.** Les deux navigations sont rendues côté serveur ; aucun hook de largeur ne décide au rendu.
- **Badge de « Validation »** : les extractions à examiner (`candidatesPending` de `admin_platform_counters`, migration 0028), lues par le layout. Pas de badge à zéro, ni quand le compteur n'a pas été lu — sans session ou hors `pluka_admin`. Le compteur est relu à chaque rendu du layout : une navigation côté client ne le rafraîchit pas.
- Les éléments du bandeau de démonstration du prototype — « PLUKA Product Vision V1 · prototype », menu de scénarios, « Données et réponses IA simulées », « Formule : … » — n'ont pas d'équivalent produit (§8.1).
- La déconnexion est à droite du bandeau du haut. Le prototype n'en a pas ; sans elle, on ne pourrait plus se déconnecter.
- **Paramètres** (décision produit du 2026-10-07) : une entrée tout en bas de la barre latérale, séparée des sections de travail par un filet, au-dessus des liens vers les autres espaces ; en dernier onglet sur écran étroit. Visible de toute l’équipe ; ses sous-onglets suivent le rôle : « Équipe PLUKA » au seul super-admin, « Journal » à tous (le journal y est rangé depuis le 2026-10-07 ; « Utilisateurs », outil de support sur les comptes clients, reste au menu). Chaque famille de réglages y est un sous-onglet, et un réglage nouveau prend un sous-onglet, jamais une entrée de plus dans le menu principal.
- **Créer un événement** (décisions produit du 2026-10-07) : un écran par étape sur `/evenements/nouveau?etape=1…4` — événement (nom, ville, organisation, site officiel facultatif ; slug replié), édition, épreuves, vérification — envoyées ensemble en une transaction à « Créer l’événement » ; puis l’étape 5, les documents, sur `/evenements/[eventId]/documents?creation=1`. L’adresse ne porte aucune saisie : une étape ne s’ouvre qu’après les précédentes, et un rechargement repart de la première. Si un site est donné, il est inventorié sans IA (SOURCES_EXTRACTION §11.1) et ses pages et documents de course y sont proposés cochés, à côté du dépôt de PDF. L’IA n’intervient que dans l’extraction des sources choisies.
- **Le menu suit le rôle** (`03_PRIVACY_RLS.md` §4.1) : un support ne voit que Vue d’ensemble, Organisations, Événements, Utilisateurs, Imports et traitements, et Paramètres réduit au Journal ; les pages qu’il ouvre ne lui proposent pas de gestes d’écriture. Le menu n’autorise rien : une adresse tapée à la main reçoit le refus de la base.
- `/invitation-equipe/[token]` est la seule page de la console ouverte hors équipe : aperçu du rôle et de l’état du lien sans session, connexion avec retour, puis acceptation. Non indexée, sans referrer.

Les onglets reprennent les écrans du prototype : un titre de 38 px et sa phrase grise, puis une carte blanche cernée d'un filet par ligne (`--shadow-sm` du prototype vaut `0 0 0 1px`, un filet et non une ombre), des pastilles de statut et des états vides en carte. Un élément du prototype sans donnée en base n'est pas rendu, plutôt que deviné : le type et la date d'un événement, le contrat et la dernière activité d'une organisation, l'origine d'une fiche nutrition, « Demander correction » et « Fusionner ». Le contenu signalé et son auteur restent sur la fiche du signalement, dont l'ouverture est journalisée.

---

# 8. Liens inter-applications

Conformément à §1.6, chacun de ces passages est un lien absolu.

| Départ                                   | Arrivée                              | Origine                   |
| ---------------------------------------- | ------------------------------------ | ------------------------- |
| `www` — tous les appels à l'action       | `apps/app`                           | `NEXT_PUBLIC_APP_URL`     |
| `/org/…` — « Administration PLUKA »      | `apps/admin`                         | `NEXT_PUBLIC_ADMIN_URL`   |
| `/organisateurs` — « Espace organisateur » | `apps/app` `/org`, après connexion si besoin | `NEXT_PUBLIC_APP_URL` |
| Espace coureur — « Espace organisateur » (membres seulement) | `apps/app` `/org`, ou l'organisation s'il n'y en a qu'une | interne, `<Link>` |
| `/org/…` — « Espace coureur »            | `apps/app` `/`                       | interne, `<Link>`         |
| `admin` — « Espace organisateur »        | `apps/app` `/org`                    | `NEXT_PUBLIC_APP_URL`     |
| `admin` — « Espace coureur »             | `apps/app` `/`                       | `NEXT_PUBLIC_APP_URL`     |
| `apps/app` — mentions légales, contact   | `apps/www`                           | `NEXT_PUBLIC_SITE_URL`    |

## 8.1 Passages du prototype qui ne sont pas des liens produit

Trois navigations du prototype n'existent que pour la démonstration et ne se traduisent par aucune route ni aucun lien :

- `goBank` — saut de l'écran Nutrition coureur vers `admin → produits`. Un coureur n'a pas de rôle plateforme ; ce raccourci n'a pas d'équivalent produit.
- `screen: 'site'` et `screen: 'siteorg'` — chargement des deux landings dans une iframe depuis le shell de démonstration.
- `demoMenu`, `demoCurrent`, `wxRow`, `b2b()` — le sélecteur de scénarios.

---

# 9. Conventions de forme

## 9.1 Langue et casse

Les segments sont en français, en minuscules, sans accent, séparés par un tiret : `apres-course`, `nouvelle-course`, `a-verifier`. C'est la convention déjà appliquée par le code existant (`/connexion`, `/evenements`, `/courses`, `/revue`).

## 9.2 Segments dynamiques

Un segment dynamique nomme son entité. Jamais `[id]`.

Sa forme suit §1.9 : slug si la route est publique, UUID si elle est privée.

| Segment                                            | Forme  | Zone   |
| -------------------------------------------------- | ------ | ------ |
| `[eventSlug]`, `[editionSlug]`, `[raceSlug]`       | slug   | public |
| `[participantRaceId]`, `[outingId]`                | UUID   | privé  |
| `[eventId]`, `[editionId]`, `[organizationId]`     | UUID   | privé  |
| `[sourceId]`, `[userId]`, `[raceId]`               | UUID   | privé  |
| `[token]`                                          | secret | public |

Un même événement porte donc les deux formes selon la surface : `[eventSlug]` dans la fiche publique, `[eventId]` dans l'administration. Ce n'est pas une incohérence — l'administration n'est pas indexable et n'a pas besoin d'URL lisibles, et un slug administrable changerait sous les liens internes.

## 9.3 Redirection d'un segment sans écran

Un segment de regroupement qui n'a pas d'écran propre redirige vers son premier enfant plutôt que de rendre une page vide : `/courses/[id]` → `/plan`, `/preparation` → `/materiel`, `/bibliotheque` → `/materiel`, `/org/[id]/course` → `/informations`, `/org/[id]/parametres` → `/evenement`, `/produits` → `/catalogue`.

## 9.4 Retour après authentification

Une route protégée atteinte sans session redirige vers `/connexion` en conservant la destination, comme le fait déjà `lib/return-to.ts` dans `apps/app` et `apps/admin`.

## 9.5 Indexation

`apps/www` est indexable. `apps/admin` ne l'est pas.

`apps/app` ne l'est pas non plus, **à une exception près** : la fiche épreuve publique de §4.3, lorsque la visibilité de la course vaut `public`. L'en-tête `X-Robots-Tag: noindex` de `next.config.ts` doit donc être posée par défaut et levée sur cette seule route — pas l'inverse, qui exposerait toute nouvelle route par défaut.

`/a/[token]` et `/invitation/[token]` ne sont jamais indexables. Une course qui n'est pas `public` ne rend rien à un visiteur anonyme, donc la question de son indexation ne se pose pas (§1.8, point 2).

---

# 10. Ce que ce document ne fait pas

- Il ne décrit pas les transitions ni les animations : `06_DESIGN_SYSTEM.md` §99.
- Il n'attribue aucun droit : `04_ENTITLEMENTS.md`.
- Il ne dit pas ce qu'une route affiche : `03_PRIVACY_RLS.md`.
- Il ne définit pas les Route Handlers d'API internes.

---

# 11. Critères d'acceptation

1. Aucun onglet de navigation n'est un état.
2. Aucun tiroir, aucune modale, aucune étape de formulaire n'est une route.
3. `…/plan/conditions` existe comme adresse et rend un panneau sur le Plan.
4. Les onze identifiants `ORG_LEGACY` redirigent, aucun ne rend d'écran.
5. Aucune route organisateur ne vit hors de `apps/app/org`.
6. `/a/[token]` et `/invitation/[token]` fonctionnent sans session.
7. Tout passage entre `app` et `admin` est un lien absolu construit sur une variable d'origine.
8. Aucun segment de regroupement ne rend de page vide.
9. Aucune route n'est ajoutée pour l'aperçu participant avant l'arbitrage de §6.3.
10. Aucune route privée ne porte de slug, aucune route publique ne porte d'UUID.
11. `/epreuves/[eventSlug]/[editionSlug]/[raceSlug]` répond sans session, et une course `private` y renvoie une 404.
12. `X-Robots-Tag: noindex` est posée par défaut dans `apps/app` et levée sur la seule fiche épreuve publique.
13. Il n'existe qu'une seule fiche épreuve dans tout le produit.
14. `/objectif` n'est atteignable que sous `/courses/[participantRaceId]/`.

---

# 12. Cas non tranchés

Ces dix points ne se déduisent pas des neuf règles de §1. Ils sont listés, pas décidés — sauf §12.1, §12.2, §12.3, §12.4 et §12.6, tranchés depuis.

Trois cas de la première version ont été tranchés depuis, et sont devenus les règles §1.7, §1.8 et §1.9 : la portée des étapes d'entonnoir, la page publique de course, et la forme des identifiants publics.

## 12.1 Entité de portée du back-office organisateur — tranché pour l'organisation

**Tranché le 2026-10-06 : `[organizationId]`** (§6.1). L'appartenance, les rôles et l'équipe sont ceux de l'organisation, et une organisation sans édition doit avoir un espace.

**Tranché le 2026-11-05 : l'édition courante, avec un sélecteur.** Ma course prend la prochaine édition à venir, sinon la dernière, comme le site de l'événement. Un sélecteur d'année n'apparaît que s'il y a plusieurs éditions, et le choix tient dans l'adresse (`?edition=2027`, avec `?evenement=` et `?epreuve=`) pour se partager par lien. Une nouvelle édition se crée en dupliquant la plus récente (`duplicate_edition`, 0059) : mêmes épreuves et distances, horaires décalés en heure locale, tout en brouillon. Les informations publiées, les traces, les points de passage et les liens d'inscription ne suivent pas : ils sont à revalider ou à redonner.

**Précisé le 2026-12-14 : le parcours se reprend, épreuve par épreuve.** Tant qu'une épreuve n'a aucun point de passage, l'écran Épreuves propose « Reprendre le parcours {année} » quand une édition précédente du même événement a une épreuve de même nom court (`slug`) avec des points (`copy_previous_race_course`, 0158). Suivent les points (nom, type, kilomètre, position, altitude), les drop bags et l'assistance autorisés, les barrières décalées comme les horaires de 0059 et le contenu des ravitaillements. La trace GPX et les informations officielles, matériel compris, ne suivent pas : elles se redonnent ou se revalident à partir des documents de l'année, sans jamais être publiées d'office (AGENTS §13, §14). Une épreuve qui a déjà ses points refuse la reprise. Le geste est réservé à l'éditeur, à l'admin, au propriétaire et à l'équipe PLUKA, et il est inscrit au journal. Pour revalider le matériel, le volet « À vérifier » d'Informations montre, en lecture seule, le matériel de la même épreuve à l'édition précédente. Chaque pièce y est marquée « pas encore relevé », « proposé » ou « déjà publié » cette année. Rien n'est repris (décision du 2026-12-14).

**Précisé le 2026-12-08 : le choix suit l'organisateur.** Le même sélecteur d'année se trouve dans Ma course, Participants, Communauté, Analyse et Brief, et le menu de l'organisation garde l'événement et l'année choisis d'un écran à l'autre. L'Accueil et le Site gardent l'événement mais restent sur l'édition courante : l'Accueil dit ce qui compte maintenant, le Site porte l'inscription de l'édition à venir. Le « Voir le brief » de l'Accueil ouvre donc le Brief de l'édition courante ; celui de l'Analyse ouvre le Brief de l'année affichée.

## 12.2 Drill-downs de l'Analyse

Peloton, flux, barrières et conditions sont quatre vues expertes atteintes par un clic depuis la page de conclusions.

Elles ne sont ni des onglets, ni des tiroirs, ni des modales, ni des étapes de formulaire : la règle §1.2 ne les classe pas. Son critère — « qu'on voudrait partager par lien » — est ce qui reste à décider.

Le prototype tranche explicitement dans l'autre sens : `orgGo()` remet `riExpert: null` à chaque navigation, avec le commentaire « Analyse rouvre toujours sur les conclusions ». Un back-office où l'on ne peut pas envoyer un lien vers une conclusion précise est un choix, pas un oubli.

**Tranché le 2026-12-05 : une ancre, pas une route.** Les quatre vues sont des sections de `/org/[organizationId]/analyse`, sous les conclusions de chaque course. Chacune porte une ancre stable préfixée par la course (`#peloton-<raceId>`, `#passages-<raceId>`, `#barrieres-<raceId>`, `#conditions-<raceId>`). Chaque point de passage (`#passage-<raceWaypointId>`) et chaque barrière (`#barriere-<raceCutoffId>`) a aussi la sienne. Le titre d'une section et le nom d'un point mènent à cette ancre, et l'adresse se copie depuis le navigateur. On peut ainsi envoyer un lien vers une conclusion précise à un autre membre de l'organisation, qui garde le même contrôle d'accès. L'onglet Analyse, lui, rouvre toujours en haut, sur les conclusions, comme dans le prototype. Le détail par tranche d'un flux reste un état replié (`<details>`, §1.2), sans adresse propre.

## 12.3 Partage du Brief organisateur hors compte

La landing promet un brief partageable sans compte PLUKA. La règle §1.5 ne couvre qu'un seul jeton public, celui de l'assistance.

Un second jeton public suppose une politique propre : durée de vie, révocation, périmètre agrégé, traçabilité. `03_PRIVACY_RLS.md` §45 à §47 ne traite aujourd'hui que le jeton assistance.

**Tranché le 2026-12-05 (0131).** Le Brief se lit à `/org/[organizationId]/brief` par tout membre de l'organisation, et se partage hors compte à **`/b/[token]`**. Owner et admin créent ou révoquent le lien ; editor et viewer lisent sans partager. Un seul lien actif par édition : en créer un coupe le précédent. Il expire à la fin du lendemain de la dernière course de l'édition, dans son fuseau ; après, aucun lien ne se crée. Jeton aléatoire de 192 bits, haché en base (03_PRIVACY_RLS §76), montré une seule fois au créateur. La page partagée est noindex, sans referrer, limitée en débit, sans lien vers l'espace organisateur ; elle montre le snapshot agrégé seulement. Création et révocation sont journalisées ; les ouvertures sont comptées au jour, sans adresse ni identité.

## 12.4 Portée de Communauté

`navGlobal` place Communauté parmi les cinq entrées globales, au-dessus de toute course. Mais `tabTitle` du même prototype l'intitule « Communauté · Wild 70 2026 », donc scopée à une course.

Deux arborescences s'ensuivent : `/communaute` ou `/courses/[participantRaceId]/communaute`. Aucune règle ne départage.

**Tranché le 2026-11-27.** `/communaute` reste l'entrée globale du menu, sans onglet de course
supplémentaire (AGENTS §39). Une communauté est celle d'une **édition** : toutes ses courses
ensemble (9, 5 et 2 clochers partagent la même), chaque sujet pouvant être rattaché à une course
et à un point. L'écran ouvre la communauté de la prochaine course du coureur ; un sélecteur
apparaît quand il en prépare plusieurs. Le titre suit le prototype : « Communauté · <édition> ».

## 12.5 Index de `apps/admin` — tranché

Le prototype ouvre l'administration sur une vue d'ensemble (`adminTab: 'overview'`). Le code existant place la liste des événements à `/`.

§7.1 écrit les deux. L'état livré par le lot 4a : la vue d'ensemble était à `/vue-d-ensemble`, la liste des événements à `/`.

**Tranché le 2026-12-08 : la Vue d'ensemble est l'index.** Les deux pages ont été échangées : la Vue d'ensemble à `/`, la liste des événements à `/evenements`, et `/vue-d-ensemble` redirige vers `/`.

## 12.6 Rattachement de `/courses/[raceId]` dans `apps/admin` — tranché

C'est la partie la plus aboutie du code actuel — statut, visibilité, import GPX, waypoints, contrôles qualité — et elle n'a aucun équivalent dans l'`adminNav` du prototype, qui traite la course sous Événements et sous Validation.

**Décision du lot 4 :** la route se rejoint par Événements → événement → épreuve. Elle n'entre pas dans `adminNav`, qui garde ses dix entrées. La file de validation globale y renvoie aussi, épreuve par épreuve.

## 12.7 Demander à PLUKA

`01_ARCHITECTURE.md` §4.2 liste « Demander à PLUKA » parmi les zones de l'application, au même rang que le Plan ou la Nutrition. Le prototype le rend en panneau superposé (`askOpen`), ce que §1.2 classe comme un état.

Les deux lectures ne donnent pas la même arborescence. Et si une conversation doit pouvoir être reprise ou citée, `pluka_conversations` existant déjà, il lui faut une adresse.

**Tranché le 2026-12-07 (0138) : une adresse par course, ouverte en tiroir.** `/courses/{participantRaceId}/demander` est une page ; depuis l'application, le bouton « Demander à PLUKA » de l'en-tête l'ouvre en tiroir par-dessus l'écran en cours (route interceptée, comme `/offre`) ; ouverte directement ou rechargée, c'est la page entière. `?conversation={id}` reprend une conversation, `?nouvelle=1` en commence une. Pas d'onglet de navigation (§40 d'AGENTS). Sans course, pas de bouton : la tranche 1 ne répond que sur les informations d'une course.

## 12.8 Route de paiement

§5.3 écrit `/offre`. L'écran `checkout` du prototype est un paiement simulé.

La forme de la route de paiement dépend du contrat du prestataire retenu : page hébergée avec retour sur une URL de succès, ou formulaire embarqué. Aucun prestataire n'est configuré, et `04_ENTITLEMENTS.md` §25 et §26 décrivent le webhook sans fixer le parcours.

**Parcours retenu en attendant le prestataire (0088, 0089) :** page hébergée, le modèle commun à Stripe, Paddle et Lemon Squeezy.

1. `/offre?course={participantRaceId}` (ou `/offre` quand le coureur n'a qu'une course ; sinon l'écran lui demande laquelle) : les trois formules du prototype côte à côte. Free mène au plan, le Race Pass s'affiche au prix que la base appliquera — tarif inscrit en grand, prix standard barré et « tarif inscrit jusqu'au … » —, Pass Saison se montre à son prix du catalogue (0090) avec « Bientôt disponible », sans achat. « Choisir Race Pass » envoie la participation seule.
2. Le serveur crée l'achat, ouvre la session du prestataire et redirige vers sa page.
3. Le prestataire renvoie sur `/offre/merci?achat={id}` (succès) ou `/offre?course=…` (abandon). L'écran de retour lit l'état en base, jamais l'adresse : tant que le webhook n'est pas arrivé, il dit « Confirmation en cours ».
4. Le webhook arrive sur `/api/billing/webhook`, est déposé tel quel, puis vérifié et appliqué par le worker.

En développement, `BILLING_PROVIDER=test` remplace la page hébergée par `/paiement-test/{session}` : aucun débit, et un webhook signé envoyé au même point d'entrée que le vrai. Ce prestataire est refusé en production.

## 12.9 Pages marketing secondaires — tranché

Les pieds de page des deux landings annoncent Blog, FAQ, Courses, Préparation trail, À propos, Contact, Confidentialité et CGU. Le prototype les pointe vers des ancres de la même page, faute de destination.

Lesquelles deviennent des pages de `apps/www` relève du produit, pas de ces règles.

**Tranché le 2026-12-08 : Contact et pages légales maintenant, le reste attend son contenu.** `/contact` oriente chaque demande vers sa porte (coureurs, organisateurs, données personnelles, signalement) avec l'adresse de `content/legal.ts` ; les deux pieds de page y mènent. `/confidentialite`, `/cgu` et `/mentions-legales` existaient déjà. Complété le même jour : le pied de page mène à de vraies pages. `/faq` réunit les questions des deux landings, lues depuis les mêmes fichiers ; `/a-propos` ne reprend que des phrases déjà publiées, en attendant un texte propre. Toutes deux sont `noindex, follow` : le même texte à deux adresses serait du contenu dupliqué, et ce sont les landings qui restent référencées. `/a-propos` deviendra indexable avec son propre texte. Blog, Courses et Préparation trail sont des pages « bientôt », non indexées, sans date ni contenu annoncé.

**Tranché le 2026-12-13 : `/contact` devient un vrai formulaire.** L’expéditeur choisit un sujet dans une liste fermée (question, problème dans l’application, course ou information, espace organisateur, données personnelles, signalement, presse ou partenariat, autre), laisse son e-mail et son message ; le nom est facultatif. Certains sujets affichent une aide courte et la porte qui répond mieux (demande de présentation, politique de confidentialité, conditions d’utilisation). Le message part par le worker à hello@pluka.run (`email.contact_message`, migration 0153), `Reply-To` à l’expéditeur, puis il est effacé. À côté du formulaire, « Avant d’écrire » rappelle la demande de présentation, la FAQ et la règle des informations officielles ; l’adresse n’y est plus affichée, pour limiter le spam (les pages légales la citent toujours).

**Tranché le 2026-12-13 : l’app n’est pas ouverte au public avant la bêta de janvier 2027.** Les deux landings le disent et n’envoient plus vers l’app : ni « Connexion » ni « Espace organisateur » dans l’en-tête. Côté coureur, chaque appel à l’action « Devenir bêta-testeur » mène au formulaire Tally de PLUKA (`https://tally.so/r/OQXroa`), avec `utm_source=pluka.run`, `utm_medium=website`, `utm_campaign=beta_janvier_2027` et un `utm_content` propre à chaque bouton ; PLUKA ne stocke rien de ce côté. Côté organisateur, les appels mènent au formulaire de demande de présentation, inchangé ; le texte annonce la bêta de janvier 2027. Une question « Quand PLUKA ouvre-t-il ? » rejoint chaque FAQ.

**Tranché le 2026-12-14 : inscription fermée pendant la bêta privée (migration 0154).** Un compte ne se crée que pour une adresse réservée pour la bêta dans l’admin, ou qui a une invitation en cours (participant importé, équipe d’une organisation, équipe PLUKA). Le refus est posé par le hook Supabase Auth « before user created », déclaré dans `supabase/config.toml` : il vaut quel que soit le chemin d’appel. Les comptes existants ne sont pas concernés. Sur `/connexion`, une adresse refusée reçoit la même réponse qu’un envoi réussi (pas d’oracle d’inscription) ; une ligne rappelle que la bêta est sur invitation et mène au formulaire de candidature. À l’ouverture publique, on désactive le hook, sans migration.

**Tranché le 2026-12-14 : retour bêta dans l’app (migration 0155).** Un bouton « Un retour ? » reste visible en bas à droite de l’espace coureur et de l’espace organisateur, au-dessus de la barre du bas sur mobile. Il ouvre un petit panneau : un type (Un problème, Une idée, Autre), un message, Envoyer. Le message part à hello@pluka.run par la file du formulaire de contact (sujet `app_feedback`), avec l’adresse du compte connecté et le chemin de l’écran, sans sa query ; il est effacé une fois envoyé. Dix retours par heure et par compte. Le bouton se masque d’une croix jusqu’à la visite suivante.

## 12.11 Pages de course du site public — provisoire (2026-12-22)

Le brief SEO du 2026-12-22 place une page par course sur `pluka.run`, sous
`/courses/[event]/[race]`, sans année dans l'adresse. Cela recoupe la fiche
publique de §1.8, qui vit dans `apps/app` et porte l'édition dans son chemin.

**Décision provisoire de Clément :** le gabarit se construit dans `apps/www` sur
une course fictive, signalée comme telle, avec des données statiques, `noindex`
et hors sitemap (`01_ARCHITECTURE.md` §4.1). Le pont avec les courses publiées
se décidera quand il y en aura davantage ; la fiche `/epreuves/...` de l'app
reste l'étape où naît la participation (§1.7).

**Bouton principal, jusqu'à l'ouverture publique :** « Être prévenu à
l'ouverture », vers la liste d'attente de `pluka.run` avec la course
préremplie (paramètre `course`). Les boutons des landings restent sur le
formulaire de candidature bêta (§12.9) tant que la bêta recrute.

## 12.10 Accès par lien direct à une course `unlisted` — tranché

`03_PRIVACY_RLS.md` §17 range `unlisted` comme accessible par « lien direct ; invitation ; participant concerné ; organisation », et précise que ce qu'il faut empêcher est le **listing** anonyme.

L'implémentation est plus stricte : `private.race_is_publicly_readable` (migration 0005) et `isRacePubliclyReadable` exigent `public_visibility = 'public'`. Un visiteur anonyme muni du lien exact d'une course `unlisted` reçoit donc une 404, alors que §17 le laisserait entrer.

Les deux lectures sont défendables — « pas de listing » et « pas de lecture anonyme » ne sont pas la même règle — et l'écart touche la sécurité, pas le routage.

**Tranché le 2026-12-08 : `unlisted` demande une session.** L'implémentation, plus stricte, est la règle ; `03_PRIVACY_RLS.md` §17 a été reformulé dans ce sens. Aucune policy ni aucun invariant ne change.
