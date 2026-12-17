import type { Enum } from '../types.js';

/**
 * DTO de la couche données.
 *
 * Les lignes ne sortent jamais telles quelles : le repository projette des
 * colonnes explicites et les renomme en camelCase. Le domaine ne connaît donc
 * pas la forme SQL, et une colonne ajoutée au schéma n'élargit pas
 * silencieusement ce qui circule.
 */
export interface EventRecord {
  readonly id: string;
  /**
   * Absente pour un événement maintenu par PLUKA à partir de sources
   * publiques (02_DATA_MODEL §3.1). §4.1 en tire la conséquence : « un
   * événement sans organisation gestionnaire n'est administrable que par
   * `pluka_admin` ».
   */
  readonly organizationId: string | null;
  /**
   * Qui maintient l'événement — `management_status`, 0001. Aucune contrainte
   * ne le lie à `organizationId` ; la création le pose (décision du
   * 2026-10-07) : avec une organisation `organizer_managed`, sans
   * `pluka_managed`. Le badge « Partenaire » / « Communautaire » de l'admin se
   * lit sur ce champ.
   */
  readonly managementStatus: Enum<'management_status'>;
  readonly name: string;
  readonly slug: string;
  readonly status: Enum<'record_status'>;
}

export interface EditionRecord {
  readonly id: string;
  readonly eventId: string;
  readonly year: number;
  readonly slug: string;
  readonly startDate: string;
  readonly endDate: string | null;
  readonly status: Enum<'edition_status'>;
}

export interface RaceRecord {
  readonly id: string;
  readonly editionId: string;
  readonly name: string;
  readonly slug: string;
  readonly distanceKm: number;
  readonly elevationGainM: number | null;
  readonly elevationLossM: number | null;
  readonly startDatetime: string;
  readonly cutoffDatetime: string | null;
  readonly timezone: string;
  readonly startLocationName: string | null;
  readonly finishLocationName: string | null;
  readonly status: Enum<'race_status'>;
  readonly publicVisibility: Enum<'race_visibility'>;
}

/**
 * Une transition de statut journalisée (00_PRODUCT_SPEC §4.1).
 *
 * Écrite par le trigger `races_journal_status_change`, jamais par
 * l'application : un acteur déclaré par l'appelant ne serait pas une preuve.
 * `actorUserId` est absent quand la transition vient d'un traitement serveur
 * sans session utilisateur.
 */
export interface RaceStatusTransitionRecord {
  readonly id: string;
  readonly raceId: string;
  readonly fromStatus: Enum<'race_status'>;
  readonly toStatus: Enum<'race_status'>;
  readonly actorUserId: string | null;
  readonly createdAt: string;
}

/**
 * Journal de statut d'un Event et d'une Edition — migration 0022.
 *
 * Trois enregistrements plutôt qu'un seul générique : chaque niveau a son
 * enum de statut, et `record_status` n'a ni `completed` ni `cancelled`. Un
 * type commun rendrait exprimable une entrée qu'aucune table n'accepte.
 */
export interface EventStatusTransitionRecord {
  readonly id: string;
  readonly eventId: string;
  readonly fromStatus: Enum<'record_status'>;
  readonly toStatus: Enum<'record_status'>;
  readonly actorUserId: string | null;
  readonly createdAt: string;
}

export interface EditionStatusTransitionRecord {
  readonly id: string;
  readonly editionId: string;
  readonly fromStatus: Enum<'edition_status'>;
  readonly toStatus: Enum<'edition_status'>;
  readonly actorUserId: string | null;
  readonly createdAt: string;
}

/**
 * État d'un import GPX — migrations 0008, 0021 et 0023.
 *
 * Chaque bloc est nul tant que l'étape n'a pas eu lieu : pas de source avant
 * un dépôt, pas de géométrie avant que le worker n'ait traité le fichier. Un
 * écran lit donc l'avancement dans ce qui est présent, sans avoir à
 * l'inférer.
 */
export interface RaceGpxImportRecord {
  readonly raceId: string;
  /** Ce que l'épreuve déclare, face à quoi §9 compare la trace mesurée. */
  readonly officialDistanceMeters: number | null;
  readonly officialElevationGainMeters: number | null;
  readonly source: {
    readonly id: string;
    readonly title: string;
    readonly status: Enum<'source_status'>;
    readonly importedAt: string;
  } | null;
  readonly snapshot: {
    readonly id: string;
    readonly versionNumber: number;
    readonly contentHash: string;
    readonly retrievedAt: string;
  } | null;
  /** Job d'ingestion. Vit dans `private` : il ne sort que par la fonction de 0023. */
  readonly job: {
    readonly status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
    readonly attempts: number;
    readonly maxAttempts: number;
    readonly lastError: string | null;
    readonly startedAt: string | null;
    readonly completedAt: string | null;
  } | null;
  readonly geometry: {
    readonly id: string;
    readonly versionNumber: number;
    readonly pointCount: number;
    readonly lengthMeters: number | null;
    /** Dénivelé mesuré sur la trace — ce que §9 compare au déclaré (0026). */
    readonly elevationGainMeters: number | null;
    readonly elevationLossMeters: number | null;
    readonly processorVersion: string;
    readonly processedAt: string;
    /** §9.1 : l'état de qualité à résoudre, tel que 0021 le persiste. */
    readonly preprocessingStatus: Enum<'course_preprocessing_status'>;
    readonly preprocessingIssue: string | null;
    /** Contrôles qualité de §9, rendus par le moteur et persistés (0026). */
    readonly preprocessingWarnings: readonly CourseQualityWarningRecord[];
    readonly preprocessedAt: string | null;
    readonly microSegmentCount: number;
  } | null;
}

/**
 * Un constat de §9.
 *
 * Le niveau vient du moteur — `warning` pour les écarts au référentiel
 * officiel, qui laissent le calcul possible mais doivent être exposés (§48).
 */
export interface CourseQualityWarningRecord {
  readonly code: string;
  readonly level: string;
  readonly message: string;
}

/** Rôle d'un utilisateur dans une organisation, ou son absence. */
export interface MembershipRecord {
  readonly organizationId: string;
  readonly userId: string;
  readonly role: Enum<'organization_member_role'>;
}

/**
 * Rôle plateforme, lu en base et jamais accepté depuis le client
 * (03_PRIVACY_RLS §4, §178).
 */
export interface PlatformIdentityRecord {
  readonly id: string;
  readonly platformRole: Enum<'platform_role'>;
  /**
   * Rôle dans l'équipe PLUKA (0035) — nul hors équipe. `super_admin` et
   * `admin` écrivent ; `support` lit seulement.
   */
  readonly staffRole: Enum<'staff_role'> | null;
}

/**
 * Action de revue — SOURCES_EXTRACTION §31.
 *
 * « publish, edit_and_publish, reject, mark_duplicate, needs_review ». Les
 * deux premières sont décidées par la base au vu de la valeur transmise :
 * corriger avant de publier est `edit_and_publish`, et §31 veut que la
 * correction soit auditée.
 */
export type FactReviewAction =
  | 'publish'
  | 'edit_and_publish'
  | 'reject'
  | 'mark_duplicate'
  | 'needs_review'
  /** 0170 : une proposition écartée remise en revue. */
  | 'reopen';

/**
 * Une proposition écartée — supprimée ou doublon —, telle que la revue la
 * montre pour la remettre en revue (0170).
 */
export interface DiscardedFactCandidateRecord {
  readonly candidateId: string;
  readonly category: Enum<'fact_category'>;
  readonly factKey: string;
  readonly valueText: string | null;
  readonly valueNumber: number | null;
  readonly unit: string | null;
  readonly valueJson: Readonly<Record<string, unknown>> | null;
  readonly status: 'rejected' | 'duplicate';
  readonly origin: string | null;
  readonly discardedAt: string | null;
  readonly discardNote: string | null;
  readonly excerpt: string | null;
  readonly pageNumber: number | null;
  readonly sourceTitle: string | null;
  readonly sourceUrl: string | null;
}

/** États d'un candidat au moment de la revue. Aucun n'est un état publié (§25). */
export type FactCandidateStatus =
  'detected' | 'needs_review' | 'conflict' | 'accepted' | 'rejected' | 'duplicate';

/**
 * Portée d'un candidat, lue en base à partir de son seul identifiant.
 *
 * Le use case ne reçoit jamais de `raceId` de l'appelant : le déduire du
 * candidat évite qu'une commande désigne une course sur laquelle son auteur a
 * des droits, pour agir sur un candidat qui appartient à une autre.
 */
export interface FactCandidateScopeRecord {
  readonly candidateId: string;
  readonly raceId: string;
  readonly organizationId: string | null;
  readonly category: Enum<'fact_category'>;
  readonly factKey: string;
  readonly status: FactCandidateStatus;
  readonly origin: string | null;
  readonly matchedFactId: string | null;
  readonly valueText: string | null;
  readonly valueNumber: number | null;
  readonly unit: string | null;
  /** §20 et §34 : sans preuve, il n'y a rien à publier. */
  readonly evidenceCount: number;
  readonly conflictStatus: string | null;
}

/**
 * Une ligne de l'écran de revue — SOURCES_EXTRACTION §30.
 *
 * « La revue doit afficher : valeur proposée ; type ; source ; extrait ;
 * page / section ; anciennes valeurs ; contradictions ; action proposée. »
 * Les huit y sont, plus la provenance d'extraction : un relecteur qui voit
 * qu'une valeur vient d'un modèle ne la lit pas comme une lecture de tableau.
 */
/**
 * La source principale d'un fact publié — 03_PRIVACY_RLS §20, §25.
 *
 * §20 énumère les métadonnées de source publiques ; le chemin de stockage et la
 * métadonnée technique n'en font pas partie et ne figurent pas ici. L'extrait
 * est un extrait, pas le document (06_DESIGN_SYSTEM §86).
 */
export interface PublishedFactSource {
  readonly sourceId: string;
  readonly sourceType: Enum<'source_type'>;
  readonly title: string | null;
  readonly url: string | null;
  readonly declaredPublishedAt: string | null;
  readonly pageStart: number | null;
  readonly pageEnd: number | null;
  readonly sectionLabel: string | null;
  readonly articleLabel: string | null;
  readonly excerpt: string | null;
}

/**
 * Un fact publié, tel qu'un coureur le lit — 03_PRIVACY_RLS §22.
 *
 * Ce DTO ne porte aucun état de travail : ni `workflow_status`, ni le brouillon,
 * ni qui a validé. §22 réserve les états de travail à l'organisation, et un
 * coureur n'a besoin que de la valeur, de son niveau de confiance et de sa
 * provenance.
 *
 * `source` est nulle quand le fact publié n'a pas de source principale — cela
 * existe pour une saisie organisateur directe, et l'écran doit pouvoir le dire.
 */
export interface PublishedRaceFactRecord {
  readonly factId: string;
  readonly raceId: string;
  readonly category: Enum<'fact_category'>;
  readonly factKey: string;
  readonly versionId: string;
  readonly versionNumber: number;
  readonly valueText: string | null;
  readonly valueNumber: number | null;
  readonly unit: string | null;
  readonly valueJson: Readonly<Record<string, unknown>> | null;
  readonly trustLevel: Enum<'trust_level'>;
  readonly publishedAt: string | null;
  readonly source: PublishedFactSource | null;
}

export interface FactCandidateReviewRecord {
  readonly candidateId: string;
  readonly raceId: string;
  readonly category: Enum<'fact_category'>;
  readonly factKey: string;
  readonly valueText: string | null;
  readonly valueNumber: number | null;
  readonly unit: string | null;
  readonly valueJson: Readonly<Record<string, unknown>> | null;
  readonly confidenceLabel: 'high' | 'medium' | 'low' | null;
  readonly status: FactCandidateStatus;
  readonly origin: string | null;
  readonly notes: string | null;
  readonly matchedFactId: string | null;
  /** Ancienne valeur, telle qu'elle est publiée aujourd'hui (§30, §40). */
  readonly publishedValueText: string | null;
  readonly publishedVersionId: string | null;
  readonly publishedTrustLevel: Enum<'trust_level'> | null;
  /** 0046 : la structure publiée — l'exigence d'un matériel, pour lire une contradiction. */
  readonly publishedValueJson: Readonly<Record<string, unknown>> | null;
  /** 0148 : la valeur publiée d'un fait chiffré, qui n'a pas de texte (distance, dénivelé). */
  readonly publishedValueNumber: number | null;
  readonly publishedUnit: string | null;
  readonly conflictType: string | null;
  readonly conflictStatus: string | null;
  readonly excerpt: string | null;
  readonly pageNumber: number | null;
  readonly sectionPath: readonly string[];
  readonly locator: Readonly<Record<string, unknown>>;
  /**
   * Adresse de la preuve — §20 : « snapshot_id, block_id ou chunk_id ».
   *
   * Sans elle, une citation ne se vérifie pas : un extrait sans adresse ne se
   * remonte pas jusqu'au document d'origine.
   */
  readonly snapshotId: string | null;
  readonly snapshotContentHash: string | null;
  readonly blockIndex: number | null;
  readonly chunkIndex: number | null;
  /** Texte complet du block cité, pour relire l'extrait dans son contexte. */
  readonly blockContent: string | null;
  readonly sourceTitle: string | null;
  readonly sourceUrl: string | null;
  readonly sourceType: Enum<'source_type'> | null;
  readonly organizationName: string | null;
  readonly snapshotRetrievedAt: string | null;
  readonly provider: string | null;
  readonly model: string | null;
  readonly extractedAt: string | null;
}

/** Résultat d'une publication — les identifiants que §33 fait naître. */
export interface PublishedFactRecord {
  readonly factId: string;
  readonly factVersionId: string;
  readonly versionNumber: number;
  readonly action: 'publish' | 'edit_and_publish';
  /** Version que celle-ci remplace, nulle à la première publication (§35). */
  readonly supersededVersionId: string | null;
  readonly trustLevel: Enum<'trust_level'>;
}

/**
 * Une décision de revue, telle que le journal la conserve — §30, §31.
 *
 * `actorUserId` n'est jamais nul : la colonne SQL l'interdit. Une décision
 * sans auteur n'est pas une décision.
 */
export interface FactPublicationActRecord {
  readonly actId: string;
  readonly candidateId: string | null;
  readonly factId: string | null;
  readonly factVersionId: string | null;
  readonly action: FactReviewAction;
  readonly actorUserId: string;
  readonly authority: 'platform_admin' | 'organization_member';
  readonly actorRole: Enum<'organization_member_role'> | null;
  readonly trustLevel: Enum<'trust_level'> | null;
  /** Valeur du candidat quand l'humain l'a corrigée avant de publier (§31). */
  readonly originalValue: Readonly<Record<string, unknown>> | null;
  readonly publishedValue: Readonly<Record<string, unknown>> | null;
  readonly note: string | null;
  readonly createdAt: string;
}

/**
 * Rattachement d'un coureur à une course — 02_DATA_MODEL §9.1.
 *
 * « Il contient uniquement la couche d'inscription / rattachement. » Ni Plan,
 * ni Nutrition, ni Assistance : c'est cette séparation qui permet à une
 * organisation de gérer une liste d'inscrits sans toucher à la préparation
 * privée.
 *
 * `inviteEmail` n'y figure pas. 03_PRIVACY_RLS §28 minimise l'email
 * participant, et le seul workflow qui en a besoin — la réclamation d'une
 * participation importée — le compare en base sans le faire remonter
 * (voir `ParticipantRaceRepository.claimForUser`).
 */
export interface ParticipantRaceRecord {
  readonly id: string;
  readonly raceId: string;
  /** Nul tant que la participation importée n'a pas été réclamée (§10.2). */
  readonly userId: string | null;
  readonly firstNameSnapshot: string | null;
  readonly lastNameSnapshot: string | null;
  readonly registrationSource: Enum<'registration_source'>;
  readonly externalRegistrationId: string | null;
  readonly bibNumber: string | null;
  readonly startWaveId: string | null;
  readonly personalStartDatetime: string | null;
  readonly status: Enum<'participant_race_status'>;
  readonly preparationState: Enum<'preparation_state'>;
  readonly joinedAt: string | null;
}

/**
 * Préférences personnelles propres à une course — §9.2.
 *
 * `targetDurationSeconds` est l'objectif du coureur. Il ne sort jamais vers
 * une organisation : aucune lecture B2B de ce paquet ne le projette
 * (03_PRIVACY_RLS §29).
 */
export interface ParticipantRaceSettingsRecord {
  readonly participantRaceId: string;
  readonly targetDurationSeconds: number | null;
  readonly assistanceStatus: Enum<'assistance_status'>;
  readonly nutritionEnabled: boolean;
  readonly nutritionWaypointsVisible: boolean;
  readonly repereVisible: boolean;
  readonly notificationsEnabled: boolean;
}

/**
 * Une ligne de la liste des inscrits vue par l'organisation —
 * 03_PRIVACY_RLS §27.
 *
 * « Ne pas donner au BO un `SELECT *` arbitraire. » Le champ retenu est donc
 * la liste de §27, moins l'email que §28 réserve au workflow d'invitation.
 *
 * Ce qui en est volontairement absent : l'objectif, l'état de préparation, le
 * `user_id` du coureur. §26 accorde un accès *opérationnel* — inscrits,
 * dossard, vague, activation — et §29 refuse les préférences de préparation.
 * `activated` répond à la seule question opérationnelle légitime : ce
 * participant a-t-il rejoint PLUKA.
 */
export interface ParticipantRosterEntry {
  readonly participantRaceId: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly bibNumber: string | null;
  readonly startWaveId: string | null;
  readonly registrationSource: Enum<'registration_source'>;
  readonly externalRegistrationId: string | null;
  readonly activated: boolean;
}

/**
 * Une participation vue par son propriétaire, réduite à ce qu'un sélecteur
 * affiche — 03_PRIVACY_RLS §26.
 *
 * Trois champs, et pas un de plus. Ni objectif, ni état de préparation, ni
 * dossard : ce DTO sert à choisir une course dans une liste, et une liste de
 * choix n'a aucune raison de transporter la préparation du coureur.
 */
export interface ParticipantRaceEntry {
  readonly participantRaceId: string;
  readonly raceId: string;
  readonly status: Enum<'participant_race_status'>;
}

/**
 * Profil trailer — 02_DATA_MODEL §4.2, 00_PRODUCT_SPEC §8.
 *
 * « Un seul Profil trailer persistant par utilisateur », porté par `user_id`
 * en clé primaire. Il est indépendant d'une course (§38, critère 3) : aucun
 * champ n'y référence une participation.
 *
 * Tous les champs sont facultatifs en base. Le profil se remplit en deux
 * écrans, et §7.2 veut qu'on puisse le reprendre sans reposer toutes les
 * questions : un profil partiel est un état normal, pas une anomalie.
 *
 * Ce que ce DTO ne porte pas est aussi important que ce qu'il porte. §8.2
 * exclut du cœur V1 : VO2max, VMA, zones cardiaques, historique détaillé
 * d'entraînement, puissance, charge d'entraînement. Aucun de ces signaux n'a
 * de colonne, donc aucun ne peut arriver ici par élargissement de projection.
 */
export interface TrailProfileRecord {
  readonly userId: string;
  /** Libellé libre de l'effort de référence — « course ou sortie longue » (§8.1). */
  readonly representativeEffortLabel: string | null;
  /** §8.1 : « date facultative ». */
  readonly representativeEffortDate: string | null;
  readonly representativeDistanceKm: number | null;
  readonly representativeElevationGainM: number | null;
  readonly representativeDurationSeconds: number | null;
  /** §8.1 : « à défaut, repère d'allure trail ». */
  readonly fallbackTrailPaceSecondsPerKm: number | null;
  readonly weeklyDistanceKm: number | null;
  readonly weeklyElevationGainM: number | null;
  readonly climbComfort: Enum<'profile_comfort'> | null;
  readonly descentComfort: Enum<'profile_comfort'> | null;
  readonly longDistanceExperience: Enum<'long_distance_experience'> | null;
  /**
   * Date à laquelle le profil a porté pour la première fois un signal
   * d'allure exploitable. Nulle tant que l'onboarding n'a pas abouti (§7.2).
   */
  readonly profileCompletedAt: string | null;
}

/**
 * Droit commercial — 02_DATA_MODEL §10.1, 04_ENTITLEMENTS §68.
 *
 * La ligne est rendue telle qu'elle est en base : ni filtrée sur son statut,
 * ni comparée à l'horloge. Décider si elle donne accès est le travail du
 * resolver (§16), et lui seul distingue « expiré » de « révoqué » de
 * « mauvais scope » — trois refus que §18 veut différenciés, et qu'une
 * projection filtrée rendrait indiscernables.
 *
 * Free n'a pas de ligne : §8, « Free est implicite ».
 */
export interface EntitlementRecord {
  readonly id: string;
  readonly kind: Enum<'entitlement_kind'>;
  readonly source: Enum<'entitlement_source'>;
  readonly status: Enum<'entitlement_status'>;
  readonly scopeType: Enum<'entitlement_scope_type'>;
  readonly userId: string | null;
  readonly participantRaceId: string | null;
  readonly organizationId: string | null;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly revokedAt: string | null;
}

/**
 * Accès testeur — 02_DATA_MODEL §10.2, 04_ENTITLEMENTS §14.
 *
 * Volontairement séparé des trois produits commerciaux : « cette séparation
 * évite de modifier artificiellement Free ou de créer un faux produit
 * commercial `beta` ».
 */
export interface BetaAccessGrantRecord {
  readonly id: string;
  readonly userId: string;
  readonly scopeType: Enum<'entitlement_scope_type'>;
  readonly participantRaceId: string | null;
  readonly status: Enum<'entitlement_status'>;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly revokedAt: string | null;
}

/*
 * Console d'administration — migration 0028, 03_PRIVACY_RLS §104.
 *
 * Ces DTO sont volontairement plus étroits que leurs tables. §104 : « le simple
 * statut `pluka_admin` ne doit pas transformer toutes les données en contenu
 * courant de l'admin UI » — ce que ces types ne portent pas est la moitié de
 * leur raison d'être.
 */

/** Cardinalités de la vue d'ensemble. Aucune donnée personnelle. */
/** Étapes de la mesure d'usage (0163), dans l'ordre du parcours. */
export const BETA_USAGE_STEPS = [
  'account_created',
  'race_added',
  'plan_generated',
  'nutrition_started',
  'bag_created',
  'assistant_added',
  'outing_created',
  'question_asked',
  'post_race_review_written',
] as const;

export type BetaUsageStep = (typeof BETA_USAGE_STEPS)[number];

/** Mesure d'usage de la bêta (0163) : les agrégats de l'onglet. */
export interface AdminBetaUsageRecord {
  /** Testeurs bêta : un accès ouvert, en cours ou terminé. */
  readonly totalTesters: number;
  readonly steps: readonly { readonly step: BetaUsageStep; readonly testers: number }[];
  /** Semaines du lundi, de la plus ancienne à la courante. */
  readonly weeks: readonly { readonly weekStart: string; readonly activeTesters: number }[];
}

/** Un testeur bêta dans la liste (0163) : lecture nominative, auditée. */
export interface AdminBetaTesterRecord {
  readonly userId: string;
  readonly email: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
  /** Étapes distinctes franchies, sur `BETA_USAGE_STEPS.length`. */
  readonly stepsReached: number;
  readonly lastStep: BetaUsageStep | null;
  readonly lastActivityAt: string | null;
}

/** Une étape du parcours d'un testeur (0163) : jamais franchie → `times` 0, dates nulles. */
export interface AdminUserBetaUsageStepRecord {
  readonly step: BetaUsageStep;
  readonly times: number;
  readonly firstAt: string | null;
  readonly lastAt: string | null;
}

/** Tableau de bord (0164) : une semaine, du lundi, heure de Paris. Des totaux. */
export interface AdminPlatformWeekRecord {
  readonly weekStart: string;
  readonly newAccounts: number;
  readonly racesAdded: number;
  readonly plansGenerated: number;
  readonly questionsAsked: number;
  readonly activeUsers: number;
  readonly racePasses: number;
  readonly plusStarted: number;
}

/** Tableau de bord (0164) : comptes, bêta, droits en cours. */
export interface AdminPlatformAudienceRecord {
  readonly accountsTotal: number;
  readonly accountsLast7Days: number;
  readonly betaTesters: number;
  readonly betaReservations: number;
  readonly racePassActive: number;
  readonly plusActive: number;
  readonly organizerIncludedActive: number;
}

/** Tableau de bord (0164) : une édition qui part bientôt. */
export interface AdminUpcomingEditionRecord {
  readonly editionId: string;
  readonly eventId: string;
  readonly eventName: string;
  readonly year: number;
  readonly startDate: string;
  readonly endDate: string | null;
  readonly status: Enum<'edition_status'>;
  readonly racesCount: number;
  /** Lignes de participation, importées comprises. */
  readonly participations: number;
  /** Lignes rattachées à un compte. */
  readonly activated: number;
  /** Participations avec au moins un Plan calculé. */
  readonly withPlan: number;
}

export interface AdminPlatformCountersRecord {
  readonly eventsTotal: number;
  readonly eventsPublished: number;
  readonly editionsTotal: number;
  readonly racesTotal: number;
  readonly racesPublished: number;
  readonly organizationsTotal: number;
  readonly organizationsActive: number;
  readonly participationsActive: number;
  readonly candidatesPending: number;
  readonly jobsFailed: number;
  readonly reportsOpen: number;
  readonly productsDraft: number;
  readonly sourcesFailed: number;
}

export interface AdminOrganizationRecord {
  readonly organizationId: string;
  readonly name: string;
  readonly slug: string;
  readonly status: Enum<'organization_status'>;
  /** Adresse d'organisation, pas de personne : §28 minimise l'email participant. */
  readonly contactEmail: string | null;
  readonly eventsCount: number;
  readonly racesCount: number;
  readonly membersCount: number;
  readonly createdAt: string;
}

/** Fiche éditable — migration 0031. `websiteUrl` n'est pas dans la liste de 0028. */
export interface AdminOrganizationDetailRecord {
  readonly organizationId: string;
  readonly name: string;
  readonly slug: string;
  readonly status: Enum<'organization_status'>;
  readonly contactEmail: string | null;
  readonly websiteUrl: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/**
 * Une famille de données qui retient une organisation — migration 0037. La
 * suppression (0032) est refusée tant qu'il en reste une.
 */
export interface OrganizationDependencyRecord {
  readonly kind:
    | 'members'
    | 'events'
    | 'sources'
    | 'published_facts'
    | 'notices'
    | 'change_events'
    | 'entitlements'
    | 'participant_imports'
    | 'enrichment_imports';
  readonly total: number;
}

export interface AdminSourceRecord {
  readonly sourceId: string;
  readonly title: string;
  readonly sourceType: Enum<'source_type'>;
  readonly status: Enum<'source_status'>;
  readonly url: string | null;
  readonly eventName: string;
  readonly editionYear: number;
  readonly snapshotRetrievedAt: string | null;
  readonly chunksCount: number;
  readonly importedAt: string;
}

export interface AdminNutritionProductRecord {
  readonly productId: string;
  readonly brand: string | null;
  readonly name: string;
  readonly variant: string | null;
  readonly category: Enum<'nutrition_product_category'>;
  readonly status: Enum<'nutrition_product_status'>;
  readonly carbsG: number;
  readonly sodiumMg: number;
  readonly caffeineMg: number;
  readonly hydrationMl: number;
  readonly sourceUrl: string | null;
  readonly verifiedAt: string | null;
  readonly updatedAt: string;
}

/**
 * Une ligne de la file de triage.
 *
 * Ni contenu signalé, ni déclarant : un signalement met en cause deux
 * personnes, et la file n'a besoin d'aucune des deux pour être triée. Le
 * contenu vit dans `AdminReportDetailRecord`, dont la lecture est auditée.
 */
export interface AdminReportRecord {
  readonly reportId: string;
  readonly reason: Enum<'report_reason'>;
  readonly status: Enum<'report_status'>;
  readonly targetKind: 'post' | 'thread';
  readonly createdAt: string;
  readonly resolvedAt: string | null;
}

export interface AdminReportDetailRecord extends AdminReportRecord {
  readonly details: string | null;
  readonly reporterEmail: string | null;
  readonly targetContent: string | null;
  readonly targetAuthorEmail: string | null;
}

/**
 * Un utilisateur vu par l'administration.
 *
 * Identité, niveau de droit, nombre de courses. Aucun Plan, aucune Nutrition,
 * aucune Assistance, aucune sortie, aucun profil trailer : la suite pgTAP 07
 * l'affirme pour les tables, et 17 le rejoue pour ces fonctions.
 *
 * `racesCount` est un compteur, jamais la liste : savoir combien de courses une
 * personne prépare est une information de support ; savoir lesquelles n'en est
 * pas une.
 */
export interface AdminUserRecord {
  readonly userId: string;
  readonly email: string;
  readonly firstName: string | null;
  readonly lastName: string | null;
  readonly platformRole: Enum<'platform_role'>;
  /** Résolu par priorité — 04_ENTITLEMENTS §21, « le droit le plus large gagne ». */
  readonly entitlementLevel: 'free' | 'race_pass' | 'organizer_included' | 'plus';
  readonly racesCount: number;
  readonly createdAt: string;
}

/**
 * Un droit d'un compte, vu par l'équipe PLUKA (0028, complété par 0161).
 *
 * `status` est l'état effectif : un droit échu est rendu `expired` même si la
 * base le garde `active` jusqu'à ce qu'un autre prenne sa place.
 */
export interface AdminUserEntitlement {
  /** Nul seulement pour une ligne lue avant 0161. */
  readonly id: string | null;
  readonly kind: string;
  readonly source: string;
  readonly status: string;
  readonly startsAt: string | null;
  readonly endsAt: string | null;
  readonly participantRaceId: string | null;
  /** « Événement 2026 · Course » pour un droit lié à une course. */
  readonly raceLabel: string | null;
  readonly organizationName: string | null;
  /** Raison interne d'un droit accordé par PLUKA (§96). */
  readonly grantReason: string | null;
  readonly revokedAt: string | null;
  readonly revokeReason: string | null;
}

export interface AdminUserDetailRecord extends AdminUserRecord {
  readonly locale: string;
  readonly timezone: string;
  readonly entitlements: readonly AdminUserEntitlement[];
}

/**
 * Une course d'un coureur, vue par le support (0084) : où, quand, et la date
 * d'inscription qui fonde son tarif. Rien de sa préparation (§104).
 */
export interface AdminUserParticipationRecord {
  readonly participantRaceId: string;
  readonly eventName: string;
  readonly editionYear: number;
  readonly raceName: string;
  readonly raceStart: string;
  readonly raceTimeZone: string;
  readonly registration: { readonly day: string; readonly origin: 'verified' | 'declared' };
  readonly registrationSource: string;
  readonly status: string;
}

/**
 * Un traitement de la file d'ingestion.
 *
 * `idempotencyKey` est rendue : c'est une clé technique, et c'est elle qui
 * permet de rapprocher un job d'un autre essai sans ouvrir psql.
 */
export interface AdminJobRecord {
  readonly jobId: string;
  readonly jobType: string;
  readonly status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  readonly idempotencyKey: string;
  readonly attempts: number;
  readonly maxAttempts: number;
  readonly lastError: string | null;
  readonly availableAt: string | null;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
  readonly createdAt: string;
  readonly sourceTitle: string | null;
  readonly eventName: string | null;
}

/** Une entrée du journal. `before_data` n'est pas rendu — aucun écran ne le demande. */
export interface AdminAuditEntryRecord {
  readonly entryId: number;
  readonly action: string;
  readonly entityTable: string;
  readonly entityId: string | null;
  readonly afterData: Readonly<Record<string, unknown>> | null;
  readonly actorEmail: string | null;
  /** Prénom et nom de l'auteur (0162) ; nul s'il n'en a pas. */
  readonly actorName: string | null;
  readonly organizationName: string | null;
  readonly requestId: string | null;
  readonly createdAt: string;
}

/** Une ligne de la file de validation, toutes courses confondues. */
export interface AdminFactCandidateRecord {
  readonly candidateId: string;
  readonly raceId: string;
  readonly raceName: string;
  readonly eventName: string;
  readonly category: string;
  readonly factKey: string;
  readonly valueText: string | null;
  readonly status: string;
  readonly conflictStatus: string | null;
  readonly confidenceLabel: string | null;
  readonly extractedAt: string | null;
}
