# PLUKA — Auto-évaluation RGPD

**Statut :** document de travail, 2026-11-09. Ce n'est pas un avis juridique.
**Usage :** savoir où PLUKA en est, décider ce qui reste à trancher, et préparer une consultation courte avec un avocat ou un DPO avant d'ouvrir à de vraies organisations.
**Références :** `03_PRIVACY_RLS.md` (§28, §93, §94 et la liste « À valider séparément »), guides de la CNIL.

`03_PRIVACY_RLS.md` interdit d'inventer dans le code une durée de conservation ou une base légale. Ce document propose donc des options. Chaque ligne « À décider » attend ta décision, idéalement confirmée par un professionnel.

---

## 1. Qui est responsable de quoi

| Traitement | Rôle de PLUKA | Rôle de l'organisation |
|---|---|---|
| Compte coureur, Profil trailer, Plan, préparation | Responsable de traitement | Aucun accès (AGENTS §19) |
| Liste d'inscrits importée par l'organisation | **Sous-traitant** : PLUKA traite la liste pour elle | **Responsable** : c'est sa liste |
| Envoi des invitations | Sous-traitant, au nom de l'organisation | Responsable : elle décide d'inviter |
| Participation activée par le coureur | Responsable, puisque le coureur a créé son compte | Voit l'état « Sur PLUKA » et des agrégats ≥ 10 |
| Équipe d'une organisation (membres, rôles) | Responsable | — |
| Formulaire de contact du site d'un événement | Sous-traitant : PLUKA transmet le message | Responsable : elle reçoit le message |
| Testeurs bêta, couples de calibrage du Repère | Responsable | Aucun accès |

**Conséquence :** il faut un **contrat de sous-traitance** (article 28 du RGPD) entre PLUKA et chaque organisation qui importe une liste. La CNIL publie un modèle de clauses, utilisable comme base.

---

## 2. Registre des traitements (à tenir à jour)

| Traitement | Finalité | Base légale proposée | Données | Durée de conservation |
|---|---|---|---|---|
| Compte et préparation du coureur | Fournir le service | Exécution du contrat (CGU) | adresse, nom, profil, Plan, Nutrition, sorties | **À décider** : durée du compte, puis X mois après la dernière connexion ? |
| Liste d'inscrits importée | Inviter et préremplir l'espace | Celle de l'organisation : exécution de l'inscription ou intérêt légitime, à elle de la fixer | nom, adresse, dossard, vague | **À décider** : jusqu'à la fin de l'édition + X mois ? |
| Données déclaratives importées | Agrégats d'ensemble | **À décider** avec l'organisation : consentement à l'inscription ? | sexe, date de naissance, nationalité | **À décider** |
| Indices ITRA / UTMB importés | Agrégats d'ensemble | **À décider** : « légitimement obtenus » (§29.3) reste à préciser | indices | **À décider** |
| Invitations | Envoyer le lien | Celle de l'organisation | adresse, état, jeton haché | Jusqu'au départ, puis **à décider** |
| Refus d'être contacté | Ne plus recontacter | Obligation de respecter le refus | organisation + adresse | Tant que l'organisation existe (sinon, on pourrait la recontacter) |
| Repère et calibrage | Proposer et améliorer la plage | Exécution du contrat / consentement explicite (page dédiée) | efforts, temps | **À décider** |
| Journal d'audit | Sécurité, traçabilité | Intérêt légitime | identifiants, gestes, sans adresse | **À décider** : 1 an ? |
| Messages du site | Transmettre une question | Intérêt légitime de l'organisation | nom, adresse, message | Supprimé après envoi (déjà le cas) |
| Photo de profil, sexe facultatif (0115) | Représenter l'auteur dans la Communauté | Exécution du contrat | photo réencodée sans métadonnées, choix d'illustration, sexe (jamais montré) | Jusqu'au retrait de la photo ou à la fermeture du compte (retrait immédiat) |
| Contributions à la Communauté (0114) | Échanger entre participants d'une édition | Exécution du contrat | sujets, réponses, « utile », « Prénom N. » | Tant qu'elles sont en ligne ; anonymisées à la fermeture du compte ; effacées 12 mois après la fin de l'édition (décidé le 2026-12-02, 0119), sauf un retour après-course publié, gardé jusqu'à son retrait par l'auteur, la suppression de son bilan ou de son compte (0129) |
| Signalements et modération (0114, 0116) | Retirer les contenus illicites ou hors règles | Intérêt légitime ; obligations d'hébergeur (LCEN art. 6, DSA art. 16) | motif, précisions, déclarant (vu de PLUKA seulement), journal des gestes | Avec le contenu visé, donc au plus 12 mois après la fin de l'édition (0119) ; journal 1 an |
| Retour sur PLUKA après course (0130) | Améliorer PLUKA | Intérêt légitime | ce qui a le plus aidé, PLUKA a-t-il aidé, ce qu'il faudrait améliorer, un mot libre ; lu par l'équipe sans identité | Avec le bilan : jusqu'à sa suppression ou celle du compte |
| Contact d'urgence (0101) | Joindre un proche en cas d'urgence liée à la course | Exécution du contrat ; **consentement** pour le montrer à l'organisation | prénom, nom, téléphone, lien | Avec la participation ; consultation par l'organisation journalisée |
| Mesure d'usage (0163) | Voir où les testeurs décrochent, améliorer le produit | Intérêt légitime | nom de l'étape franchie, personne, participation, course, heure ; aucun contenu | 1 an (purge nuit) ; anonymisée à la fermeture du compte ; totaux, et parcours d'un testeur bêta lu par PLUKA admin ou le support, chaque lecture journalisée |

---

## 3. Ce qui est déjà en place dans le produit

- **Confidentialité par construction :**
  - l'organisation ne lit jamais Plan, Nutrition, Assistance, sorties ou notes, même avec l'accès inclus ;
  - les règles d'accès (RLS) sont fermées par défaut, avec des tests de refus.
- **Minimisation :**
  - l'adresse e-mail n'est montrée qu'à qui invite (§28) ;
  - les données déclaratives et les indices vont dans un schéma privé que l'organisation ne relit pas ;
  - les fichiers d'import ne sont pas stockés, et leurs lignes de travail sont vidées.
- **Agrégats :** aucun sous-groupe affiché en dessous de 10 participants.
- **Invitations :**
  - le jeton est haché ;
  - le lien expire au départ ;
  - l'activation exige l'adresse invitée ;
  - l'e-mail dit **d'où vient l'adresse**, et porte un **lien de refus** sans compte (0075).
- **Journaux :** ni adresse, ni contenu, ni jeton.
- **Sécurité :** flags pour garder hors production ce qui n'est pas validé (`participant_invitations`, `repere_pluka`).

---

## 4. Ce qui manque avant d'ouvrir à de vraies organisations

Par ordre d'importance.

1. **Politique de confidentialité et mentions légales.** La politique existe depuis le 2026-11-09 (`pluka.run/confidentialite`, `apps/www/src/content/legal.ts`). Il manque le nom de l'éditeur et l'adresse dédiée : tant qu'ils sont vides, la page affiche « à compléter » et n'est pas indexée. Les mentions légales (`/mentions-legales`, hébergeur Vercel Inc. vérifié sur ses conditions) et les CGU (`/cgu`) existent aussi, et l'e-mail d'invitation renvoie à la politique. Les CGU sont à faire relire.
2. **CGU** pour les coureurs et **conditions organisateurs**, avec le contrat de sous-traitance (§1).
3. **Information dans le formulaire d'inscription de l'organisation.** Les inscrits doivent être prévenus que leur adresse est transmise à PLUKA. C'est à l'organisation de l'écrire, mais PLUKA doit lui fournir le texte.
4. **Purge automatique.** En place depuis 0077 : chaque nuit, `private.purge_expired_data` efface les lignes importées jamais activées et toutes les données déclaratives et indices 12 mois après l'édition, et le journal au-delà d'un an. Elle efface aussi les comptes dont la suppression a été demandée il y a 30 jours (0078). Depuis 0079, un compte sans connexion depuis 3 ans moins 30 jours reçoit un e-mail d'avertissement ; l'effacement suit 30 jours après l'envoi, sauf reconnexion. Sans e-mail parti, rien n'est effacé.
5. **Droits des personnes.** En place depuis 0078, dans le profil : « Télécharger mes données » (JSON, tout ce qui concerne le compte, y compris ce qu'une organisation a importé à son sujet) et « Supprimer mon compte » (fermé tout de suite, effacé 30 jours plus tard, une reconnexion annule). Une participation venue d'une organisation est détachée, pas effacée ; les contenus de communauté sont anonymisés. Refusé, et renvoyé au support : seul propriétaire d'une organisation, auteur d'une publication de faits, équipe PLUKA. Reste l'adresse de contact pour les autres demandes (rectification, opposition), avec réponse sous un mois.
6. **Sous-traitants de PLUKA et transferts hors UE.**
   - Vérifié le 2026-11-09 sur leurs propres pages : Resend et Vercel se déclarent certifiés au Data Privacy Framework UE–États-Unis ; Supabase encadre ses transferts par les clauses contractuelles types. C'est écrit dans la politique. À confirmer sur la liste officielle (dataprivacyframework.gov), et signer leurs DPA.
   - Reste à choisir la région de la base Supabase (une région UE limite les transferts).
7. **Mineurs.** Décidé : PLUKA s'adresse aux 15 ans et plus. C'est écrit dans les CGU et la politique, et depuis 0076 un inscrit de moins de 15 ans d'après sa date de naissance n'est pas invité.
8. **Violation de données.** Écrire une procédure courte : qui prévient la CNIL sous 72 heures, et qui prévient les organisations.
9. **Domaine d'envoi.** Un domaine vérifié dans Resend, pour que l'expéditeur soit identifiable.
10. **Communauté : obligations d'hébergeur (DSA, LCEN).** Ajouté le 2026-12-02.
    - Fait : les CGU décrivent les règles de publication, le signalement et la modération (humaine, journalisée) ; toute personne peut signaler un contenu illicite à l'adresse de contact, avec les éléments que demande l'article 16 du DSA ; les mentions légales donnent ce point de contact.
    - Fait le 2026-12-02 (0117) : l'article 17 du DSA demande d'informer l'auteur d'un contenu masqué, avec les raisons et les voies de recours. Masquer exige maintenant un motif (et admet une précision) ; l'auteur les lit sous son contenu, avec l'adresse de contact pour contester.
    - Fait le 2026-12-02 (0119) : un e-mail prévient l'auteur au moment du masquage, avec le motif, la précision, le lien vers son contenu et l'adresse de recours.
    - Fait le 2026-12-02 (0119) : la Communauté d'une édition est effacée 12 mois après sa fin, comme la liste importée.
    - **À faire relire** : la licence d'affichage des contributions, et leur maintien sans nom après la fermeture du compte.
11. **Crédits météo.** Open-Meteo (CC BY 4.0) est crédité dans les mentions légales ; l'écran Conditions devra aussi l'afficher près des prévisions quand il sera ouvert.

---

## 5. Décisions à prendre (à cocher)

- [x] Durée de conservation du compte inactif : 3 ans sans connexion (2026-11-09)
- [x] Durée de conservation de la liste importée après l'édition : 12 mois (2026-11-09)
- [ ] Base légale et information pour sexe, date de naissance, nationalité
- [ ] Usage des indices ITRA / UTMB : quelles sources sont « légitimes »
- [x] Durée du journal d'audit : 1 an (2026-11-09)
- [x] Durée des repères d'usage (0163) : 1 an (2026-12-16)
- [x] Lecture des repères d'usage par testeur bêta, pour le suivre et l'aider : liste pour PLUKA admin, parcours sur la fiche pour PLUKA admin et le support, chaque lecture journalisée (2026-12-16)
- [x] Mineurs : réservé aux 15 ans et plus (2026-11-09)
- [ ] Contact pour l'exercice des droits : adresse dédiée décidée, à créer
- [ ] Nom de l'éditeur (personne physique pendant la bêta)
- [ ] Sous-traitants retenus et leurs garanties de transfert

---

## 6. Ressources

- CNIL, « RGPD : passer à l'action » et le guide de la sécurité des données personnelles.
- CNIL, modèle de registre des traitements (format tableur).
- CNIL, guide du sous-traitant et exemple de clauses contractuelles de sous-traitance.
- CNIL, « Prospection commerciale par courrier électronique », pour les règles d'un premier e-mail.

Une consultation d'une ou deux heures avec un avocat en droit du numérique, avec ce document en main, suffit souvent à valider les choix de la section 5.
