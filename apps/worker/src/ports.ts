import type { AIProvider, BillingProvider, EmailProvider } from '@pluka/contracts';
import type { BillingWebhookRepository, RaceIntelligenceWorkerRepository } from '@pluka/db';
import type { ProcessedTrack } from '@pluka/gpx';
import type { DeclaredWaypoint, PlanMicroSegment, PlanRaceSegmentInput } from '@pluka/plan-engine';
import type {
  AskAssistancePoint,
  AskBag,
  AskCitation,
  AskContext,
  AskForecastPoint,
  AskNutritionPoint,
  AskPlanWaypoint,
  AskTheme,
  Capture,
  ExtractedCandidate,
  ParsedBlock,
  ParsedChunk,
} from '@pluka/sources';
import type {
  HourlySeries,
  NightPeriod,
  ProviderIdentity,
  RunCompleteness,
  RunPoint,
  TimelinePoint,
  WeatherSeriesProvider,
} from '@pluka/weather';

import type { NotificationStore } from './ports-notifications.js';

/**
 * Frontières du worker.
 *
 * Le worker fait de l'I/O — c'est sa raison d'être — mais la logique de
 * traitement d'un job ne doit pas en dépendre pour être testée. Ces interfaces
 * séparent « ce que le job décide » de « comment on parle à Postgres et au
 * stockage », ce qui permet de tester l'idempotence, le compteur de tentatives
 * et la normalisation d'erreur sans base ni réseau.
 *
 * Les adaptateurs réels vivent dans `supabase.ts`.
 */

/** Message tel que pgmq le rend. */
export interface QueueMessage {
  readonly msgId: number;
  readonly readCount: number;
  readonly payload: Record<string, unknown>;
}

export interface Queue {
  /** Lit jusqu'à `count` messages, invisibles pendant `visibilitySeconds`. */
  read(queue: string, visibilitySeconds: number, count: number): Promise<readonly QueueMessage[]>;
  /** Retire définitivement un message traité. */
  archive(queue: string, msgId: number): Promise<void>;
}

export interface JobClaim {
  readonly jobId: string;
  readonly status: string;
  readonly attempts: number;
  readonly maxAttempts: number;
}

export interface JobStore {
  /** Passe le job en `running` et incrémente les tentatives. Rend `null` si inconnu. */
  claim(idempotencyKey: string): Promise<JobClaim | null>;
  /** Enregistre l'échec ; rend le statut résultant (`queued` ou `failed`). */
  fail(idempotencyKey: string, error: string): Promise<string | null>;
}

export interface ObjectStore {
  /** Télécharge un objet sous forme de texte. */
  downloadText(bucket: string, path: string): Promise<string>;
  /**
   * Télécharge un objet tel qu'il a été capturé.
   *
   * Un PDF n'est pas du texte : le décoder en UTF-8 le détruirait. Les octets
   * sont aussi ce sur quoi l'empreinte du snapshot a été calculée à l'étape 1,
   * donc la seule forme qui permette de la revérifier.
   */
  downloadBytes(bucket: string, path: string): Promise<Uint8Array>;
  /** Écrit un objet. Le chemin dérivant de l'empreinte, réécrire écrit les mêmes octets. */
  upload(
    bucket: string,
    path: string,
    bytes: Uint8Array,
    contentType: string | null,
  ): Promise<void>;
}

/**
 * Acquisition de sources — étape 1 de SOURCES_EXTRACTION.
 *
 * `fetch` fait l'I/O réseau sous politique SSRF ; `knownHashes` alimente la
 * décision de déduplication ; `recordSnapshot` écrit le snapshot immuable.
 */
export interface SnapshotInput {
  readonly sourceId: string;
  readonly contentHash: string;
  readonly storagePath: string;
  readonly contentType: string | null;
  readonly sizeBytes: number;
  readonly finalUrl: string | null;
  readonly httpStatus: number | null;
}

export interface RecordedSnapshot {
  readonly snapshotId: string;
  /** Faux lorsque le contenu était déjà connu : aucun snapshot n'a été ajouté. */
  readonly created: boolean;
}

export interface SourceStore {
  fetch(url: string): Promise<Capture>;
  knownHashes(sourceId: string): Promise<readonly string[]>;
  recordSnapshot(input: SnapshotInput): Promise<RecordedSnapshot>;
  markFailed(sourceId: string): Promise<void>;
}

/**
 * Runs de parsing — étape 2 de SOURCES_EXTRACTION.
 *
 * Les versions de parseur et de chunker vivent dans le schéma privé, avec le
 * run : le snapshot reste immuable, et re-parser crée un run, jamais une
 * modification du contenu capturé.
 */
export interface ParseRunStart {
  readonly snapshotId: string;
  readonly parserVersion: string;
  readonly chunkerVersion: string;
  readonly inputHash: string;
}

export interface ParseRun {
  readonly runId: string;
  /** Vrai si un run identique — mêmes versions, même snapshot — existe déjà. */
  readonly alreadyCompleted: boolean;
}

export interface ParseRunResult {
  readonly runId: string;
  readonly snapshotId: string;
  readonly blocks: readonly ParsedBlock[];
  readonly chunks: readonly ParsedChunk[];
  readonly chunkerVersion: string;
}

export interface ParsingStore {
  startRun(input: ParseRunStart): Promise<ParseRun>;
  /** Rend le nombre de blocks écrits. */
  completeRun(result: ParseRunResult): Promise<number>;
  failRun(runId: string, error: string): Promise<void>;
}

/**
 * Runs d'extraction — étape 3 de SOURCES_EXTRACTION.
 *
 * L'extraction lit ce que le parsing a persisté, écrit des candidats, et ne
 * touche à aucun fact publié : §25 et §61. Les cinq éléments de traçabilité de
 * §26 — moteur, schéma, prompt, fournisseur, modèle — voyagent avec le run,
 * plus le run de parsing dont il descend.
 */
export interface ParseOutput {
  readonly blocks: readonly ParsedBlock[];
  readonly chunks: readonly ParsedChunk[];
}

export interface ExtractionRunStart {
  readonly parseRunId: string;
  readonly snapshotId: string;
  readonly engineVersion: string;
  readonly schemaVersion: string;
  readonly promptVersion: string;
  /** Nul quand aucune IA n'est configurée : l'extraction reste déterministe. */
  readonly provider: string | null;
  readonly model: string | null;
  readonly inputHash: string;
}

export interface ExtractionRun {
  readonly runId: string;
  /** Vrai si un run identique — même parsing, mêmes versions — existe déjà. */
  readonly alreadyCompleted: boolean;
}

export interface ExtractionRecord {
  readonly runId: string;
  readonly parseRunId: string;
  readonly snapshotId: string;
  readonly candidates: readonly ExtractedCandidate[];
}

export interface ExtractionUsage {
  readonly inputTokens: number | null;
  readonly outputTokens: number | null;
  readonly latencyMs: number;
}

export interface ExtractionStore {
  readParseOutput(parseRunId: string): Promise<ParseOutput>;
  /**
   * Noms des épreuves couvertes par la source du snapshot (0165), pour que le
   * modèle rattache une information à la sienne. Des noms publics, rien d'autre.
   */
  readSourceRaceNames(snapshotId: string): Promise<readonly string[]>;
  startRun(input: ExtractionRunStart): Promise<ExtractionRun>;
  /** Rend le nombre de candidats écrits, toutes courses confondues. */
  recordCandidates(input: ExtractionRecord): Promise<number>;
  completeRun(
    runId: string,
    usage: ExtractionUsage,
    summary: Readonly<Record<string, unknown>>,
  ): Promise<void>;
  failRun(runId: string, code: string, error: string): Promise<void>;
}

/**
 * Impact Analyzer — §44.
 *
 * Une seule opération, et sa signature dit l'essentiel : un identifiant
 * d'événement entre, un nombre sort. Les données de préparation qui servent à
 * déterminer l'affectation ne franchissent jamais cette frontière
 * (00_PRODUCT_SPEC §37).
 */
export interface ImpactStore {
  /** Rend le nombre d'impacts créés. Rejouer n'en crée aucun de plus. */
  analyze(changeEventId: string): Promise<number>;
}

export type {
  NotificationClaim,
  NotificationResult,
  NotificationStore,
} from './ports-notifications.js';

export interface GeometryStore {
  persist(input: {
    readonly raceId: string;
    readonly sourceSnapshotId: string;
    readonly track: ProcessedTrack;
    readonly idempotencyKey: string;
  }): Promise<string>;
  /**
   * Comble le dénivelé d'une géométrie qui n'en a pas — et rien d'autre.
   *
   * Rend `true` si la ligne a été complétée, `false` si elle était déjà
   * mesurée : la borne est dans le `where` de 0027, pas dans l'appelant. Aucune
   * version n'est créée, la trace n'a pas changé.
   */
  backfillElevation(
    courseGeometryId: string,
    elevationGainM: number,
    elevationLossM: number,
  ): Promise<boolean>;
}

/**
 * Prétraitement du parcours — PLAN_ENGINE §8.1, étapes 5 à 9.
 *
 * `readInput` rend le référentiel en une lecture : waypoints à raccorder,
 * chaîne de segments, valeurs officielles pour les contrôles qualité de §9. Les
 * séparer laisserait le prétraitement raisonner sur deux états différents.
 *
 * `persist` remplace l'ensemble des micro-segments d'une géométrie ; `block`
 * les retire et enregistre le motif. §9.1 : un écart au référentiel « produit
 * un état de qualité à résoudre », pas un silence.
 */
/** Un constat de §9, réduit à ce qui se persiste et s'affiche. */
export interface CourseQualityWarning {
  readonly code: string;
  readonly level: string;
  readonly message: string;
}

export interface CoursePreprocessingInput {
  readonly waypoints: readonly DeclaredWaypoint[];
  readonly segments: readonly PlanRaceSegmentInput[];
  readonly official: {
    readonly distanceMeters: number | null;
    readonly elevationGainMeters: number | null;
  };
}

/**
 * Géométrie courante d'une épreuve et fichier dont elle provient.
 *
 * Le prétraitement repart de la trace, que 0008 ne persiste pas point par
 * point : rejouer l'étape 9 de §8.1 — le raccordement des waypoints — suppose
 * de relire le GPX.
 */
export interface RaceCourseSource {
  readonly courseGeometryId: string;
  readonly storagePath: string;
  /**
   * Vrai pour une géométrie persistée avant 0026, dont le dénivelé n'a jamais
   * été enregistré. La relance le comble au passage : elle a déjà la trace en
   * main (0027).
   */
  readonly needsElevation: boolean;
}

export interface CoursePreprocessingStore {
  readInput(raceId: string): Promise<CoursePreprocessingInput>;
  /** Nul quand l'épreuve n'a pas encore de géométrie : rien à prétraiter. */
  findCourseSource(raceId: string): Promise<RaceCourseSource | null>;
  /** Rend le nombre de micro-segments écrits. */
  persist(
    courseGeometryId: string,
    preprocessingVersion: string,
    microSegments: readonly PlanMicroSegment[],
    /**
     * Contrôles qualité de §9, tels que le moteur les a rendus.
     *
     * Persistés avec le prétraitement plutôt que journalisés : §9.1 en fait
     * « un état de qualité à résoudre », et un écran doit pouvoir le relire.
     */
    warnings: readonly CourseQualityWarning[],
  ): Promise<number>;
  block(courseGeometryId: string, issue: string): Promise<void>;
}

export interface OutboxDispatcher {
  /** Traduit les événements en attente en messages de file. Rend le nombre traité. */
  dispatch(limit: number): Promise<number>;
}

export interface Logger {
  info(message: string, context?: Record<string, unknown>): void;
  warn(message: string, context?: Record<string, unknown>): void;
  error(message: string, context?: Record<string, unknown>): void;
}

/**
 * Fournisseur IA configuré, s'il y en a un.
 *
 * Le modèle accompagne le fournisseur parce que le worker en a besoin *avant*
 * d'appeler quoi que ce soit : §26 fait du couple fournisseur / modèle une
 * partie de l'identité d'un run, donc de sa clé d'idempotence. `AIProvider` ne
 * l'expose pas, et n'a pas à le faire — c'est une donnée de configuration, pas
 * de contrat.
 *
 * Nul quand aucune IA n'est configurée. Ce n'est pas une panne : l'extraction
 * déterministe de §29 fonctionne seule.
 */
/**
 * Demander à PLUKA — migration 0138.
 *
 * Le contexte est relu en base à chaque tentative : la question, la course et
 * ses preuves autorisées. `null` : la question n'existe plus (conversation
 * supprimée). L'écriture de la réponse est idempotente côté base.
 */
/**
 * Les données du coureur qui pose la question, telles que la base les rend
 * (0144) — avant toute décision de droit. Le job ne les passe au modèle
 * qu'après `access`.
 */
export interface AskPersonalRecord {
  readonly userId: string;
  readonly participantRaceId: string;
  readonly startDatetime: string | null;
  readonly timezone: string;
  readonly plan: {
    readonly racePlanId: string;
    readonly version: number;
    readonly targetDurationSeconds: number | null;
    readonly plannedFinishAt: string | null;
    readonly waypoints: readonly AskPlanWaypoint[];
  } | null;
  readonly nutrition: readonly AskNutritionPoint[];
  readonly bags: readonly AskBag[];
  readonly assistance: readonly AskAssistancePoint[];
  readonly conditions: {
    readonly weatherRunId: string;
    readonly fetchedAt: string;
    readonly points: readonly AskForecastPoint[];
  } | null;
}

/** Ce que les droits du coureur ouvrent, décidé dans le domaine (04 §84). */
export interface AskAccess {
  readonly personal: boolean;
  readonly conditions: boolean;
}

export interface AskStore {
  context(messageId: string): Promise<(AskContext & { readonly answerStatus: string }) | null>;
  /** 0144 : nul si la question ou sa participation n'existe plus. */
  personalContext(messageId: string): Promise<AskPersonalRecord | null>;
  record(
    messageId: string,
    answer: {
      readonly status: 'answered' | 'not_found' | 'unavailable';
      readonly text: string;
      readonly citations: readonly AskCitation[];
      readonly model: string | null;
      readonly promptVersion: string | null;
      readonly inputTokens: number | null;
      readonly outputTokens: number | null;
      /** Le thème proposé par le modèle ; le fait cité, s'il y en a un, l'emporte en base (0139). */
      readonly theme: AskTheme | null;
    },
  ): Promise<void>;
}

/** Demander à PLUKA : la base, les droits du coureur, le flag des Conditions, l'horloge. */
export interface AskPorts extends AskStore {
  access(userId: string, participantRaceId: string): Promise<AskAccess>;
  /** Flag `weather_conditions` : éteint, les Conditions n'existent pas (AGENTS §47). */
  readonly conditionsEnabled: boolean;
  now(): Date;
}

export interface ConfiguredAI {
  readonly provider: AIProvider;
  readonly model: string;
}

/**
 * Envoi d'une invitation d'équipe — migration 0033.
 *
 * Le worker tire le jeton, n'en confie que le hash à la base, et met le jeton
 * en clair dans l'email : c'est le seul endroit où il existe. La réclamation
 * relit le destinataire au moment de l'envoi ; rien n'est journalisé.
 */
export interface InvitationSendClaim {
  /** `false` : déjà envoyée, révoquée, acceptée ou expirée — rien à faire. */
  readonly sendable: boolean;
  readonly email: string | null;
  readonly role: string | null;
  readonly organizationName: string | null;
  readonly inviterName: string | null;
  readonly expiresAt: string | null;
  /** Numéro de cette tentative, à partir de 1. */
  readonly attempt: number;
}

export interface InvitationStore {
  claim(invitationId: string, tokenHash: string): Promise<InvitationSendClaim>;
  complete(invitationId: string): Promise<void>;
  /** Rend le nombre de tentatives faites. */
  fail(invitationId: string, error: string): Promise<number>;
}

/** Envoi d'une invitation de participant — migration 0069. Même contrat que `InvitationStore`. */
export interface ParticipantInvitationSendClaim {
  readonly sendable: boolean;
  readonly email: string | null;
  readonly firstName: string | null;
  readonly eventName: string | null;
  readonly raceName: string | null;
  readonly organizationName: string | null;
  readonly raceStart: string | null;
  readonly raceTimezone: string | null;
  readonly included: boolean;
  /** L'option PLUKA achetée à l'inscription (canal B, 0086). */
  readonly prepaid: boolean;
  readonly attempt: number;
  /** Une relance (0156) : l'e-mail le dit. */
  readonly reminder: boolean;
}

export interface ParticipantInvitationStore {
  claim(invitationId: string, tokenHash: string): Promise<ParticipantInvitationSendClaim>;
  complete(invitationId: string): Promise<void>;
  /** Rend le nombre de tentatives faites. */
  fail(invitationId: string, error: string): Promise<number>;
}

/** Envoi d'une invitation à l'équipe PLUKA — migration 0036. Même contrat que `InvitationStore`. */
export interface StaffInvitationSendClaim {
  readonly sendable: boolean;
  readonly email: string | null;
  readonly staffRole: string | null;
  readonly inviterName: string | null;
  readonly expiresAt: string | null;
  readonly attempt: number;
}

export interface StaffInvitationStore {
  claim(invitationId: string, tokenHash: string): Promise<StaffInvitationSendClaim>;
  complete(invitationId: string): Promise<void>;
  fail(invitationId: string, error: string): Promise<number>;
}

/**
 * Message du formulaire de contact d'un site — migration 0052.
 *
 * `claim` rend le message, ou `sendable = false` s'il n'existe plus : un
 * message pgmq rejoué après envoi s'arrête là. `complete` et un `fail`
 * abandonné en effacent le contenu.
 */
/** Un message du formulaire de pluka.run/contact à envoyer (0153). */
export interface ContactMessageClaim {
  readonly sendable: boolean;
  readonly topic: string | null;
  readonly senderName: string | null;
  readonly senderEmail: string | null;
  readonly body: string | null;
  readonly attempt: number;
}

export interface ContactMessageStore {
  claim(messageId: string): Promise<ContactMessageClaim>;
  complete(messageId: string): Promise<void>;
  /** Rend le nombre d'envois tentés. */
  fail(messageId: string, error: string, abandon: boolean): Promise<number>;
}

/** Une demande de présentation organisateur à envoyer (0152). */
export interface PresentationRequestClaim {
  readonly sendable: boolean;
  readonly eventName: string | null;
  readonly contactName: string | null;
  readonly contactEmail: string | null;
  readonly eventDate: string | null;
  readonly expectedParticipants: string | null;
  readonly body: string | null;
  readonly attempt: number;
}

export interface PresentationRequestStore {
  claim(requestId: string): Promise<PresentationRequestClaim>;
  complete(requestId: string): Promise<void>;
  /** Rend le nombre d'envois tentés. */
  fail(requestId: string, error: string, abandon: boolean): Promise<number>;
}

export interface EventSiteContactClaim {
  readonly sendable: boolean;
  readonly recipientEmail: string | null;
  readonly eventName: string | null;
  readonly raceName: string | null;
  readonly senderName: string | null;
  readonly senderEmail: string | null;
  readonly body: string | null;
  readonly attempt: number;
}

export interface EventSiteContactStore {
  claim(messageId: string): Promise<EventSiteContactClaim>;
  complete(messageId: string): Promise<void>;
  /** Rend le nombre d'envois tentés. */
  fail(messageId: string, error: string, abandon: boolean): Promise<number>;
}

/**
 * Avertissement avant la suppression d'un compte inactif — migration 0079.
 *
 * `claim` rend `sendable = false` si la demande a été annulée (le coureur
 * s'est reconnecté) ou si l'avertissement est déjà parti. `complete` fait
 * courir les 30 jours depuis l'envoi.
 */
export interface AccountNoticeClaim {
  readonly sendable: boolean;
  readonly recipientEmail: string | null;
  readonly firstName: string | null;
  readonly purgeAfter: string | null;
  readonly attempt: number;
}

/**
 * Changement d'heure de départ d'un coureur — migration 0082.
 *
 * `claim` rend `sendable = false` si l'e-mail est déjà parti ou abandonné.
 */
export interface StartChangeClaim {
  readonly sendable: boolean;
  readonly recipientEmail: string | null;
  readonly firstName: string | null;
  readonly eventName: string | null;
  readonly raceName: string | null;
  readonly timezone: string | null;
  readonly participantRaceId: string | null;
  readonly previousWaveName: string | null;
  readonly newWaveName: string | null;
  readonly previousStartAt: string | null;
  readonly newStartAt: string | null;
  readonly hasPlan: boolean;
  readonly attempt: number;
}

export interface StartChangeStore {
  claim(changeId: string): Promise<StartChangeClaim>;
  complete(changeId: string): Promise<void>;
  fail(changeId: string, error: string, abandon: boolean): Promise<void>;
}

export interface AccountNoticeStore {
  claim(userId: string): Promise<AccountNoticeClaim>;
  complete(userId: string): Promise<void>;
  fail(userId: string, error: string, abandon: boolean): Promise<void>;
}

/**
 * Avis à l'auteur d'un contenu masqué par la modération — migration 0119.
 *
 * `claim` rend `sendable = false` si l'avis est déjà parti, abandonné, ou si
 * le contenu a été rétabli ou supprimé entre-temps (l'avis s'annule). Le
 * motif et la précision sont lus au moment de la réclamation.
 */
export interface CommunityNoticeClaim {
  readonly sendable: boolean;
  readonly recipientEmail: string | null;
  readonly firstName: string | null;
  readonly kind: 'thread' | 'post' | null;
  readonly threadId: string | null;
  readonly postId: string | null;
  readonly threadTitle: string | null;
  readonly excerpt: string | null;
  readonly reason: string | null;
  readonly note: string | null;
  readonly attempt: number;
}

export interface CommunityNoticeStore {
  claim(noticeId: string): Promise<CommunityNoticeClaim>;
  complete(noticeId: string): Promise<void>;
  fail(noticeId: string, error: string, abandon: boolean): Promise<void>;
}

/**
 * Avis « ta course est sur PLUKA » — migration 0167. La course demandée et
 * le nom de la fiche se lisent à la réclamation ; une demande revenue en
 * arrière rend `sendable: false`.
 */
export interface RaceRequestNoticeClaim {
  readonly sendable: boolean;
  readonly recipientEmail: string | null;
  readonly firstName: string | null;
  readonly raceName: string | null;
  readonly eventName: string | null;
  readonly attempt: number;
}

export interface RaceRequestNoticeStore {
  claim(noticeId: string): Promise<RaceRequestNoticeClaim>;
  complete(noticeId: string): Promise<void>;
  fail(noticeId: string, error: string, abandon: boolean): Promise<void>;
}

/**
 * Inventaire d'un site officiel — migrations 0040, 0042, SOURCES_EXTRACTION §11.1.
 *
 * `begin` rend l'URL à lire, ou `null` si l'inventaire n'est plus à faire :
 * un message rejoué après succès s'arrête là.
 */
export interface DiscoveryCompletion {
  readonly discoveryId: string;
  readonly finalUrl: string;
  readonly inventory: unknown;
  readonly pagesRead: number;
  readonly discoveryVersion: string;
}

export interface DiscoveryStore {
  begin(discoveryId: string): Promise<string | null>;
  complete(input: DiscoveryCompletion): Promise<void>;
  fail(discoveryId: string, errorCode: string): Promise<void>;
}

/**
 * Découverte assistée d'une course demandée — migration 0169,
 * SOURCES_EXTRACTION §11.2. `begin` rend le site et le nom de la course — rien
 * d'autre, et jamais un coureur — ou `null` si la découverte n'est plus à faire.
 */
export interface RaceDiscoveryTarget {
  readonly siteUrl: string;
  readonly raceName: string;
}

export interface RaceDiscoveryCompletion {
  readonly discoveryId: string;
  readonly proposal: unknown;
  readonly model: string;
  readonly promptVersion: string;
  readonly inputHash: string;
  readonly pagesRead: number;
}

export interface RaceDiscoveryPorts {
  begin(discoveryId: string): Promise<RaceDiscoveryTarget | null>;
  complete(input: RaceDiscoveryCompletion): Promise<void>;
  fail(discoveryId: string, errorCode: string): Promise<void>;
  /** Jour de Paris, AAAA-MM-JJ : une date passée n'est pas celle de l'édition à venir. */
  today(): string;
}

/** Une livraison brute du webhook de paiement, déposée par l'application (0089). */
export interface BillingWebhookDeliveryRecord {
  readonly provider: string;
  readonly rawBody: string;
  readonly signature: string;
}

export interface BillingInboxStore {
  /** Nul : livraison inconnue, ou déjà traitée. */
  claim(id: string): Promise<BillingWebhookDeliveryRecord | null>;
  settle(id: string, status: 'processed' | 'rejected', result: string): Promise<void>;
}

/** Le paiement : vérifier un webhook et le confirmer en base (0088, 0089). */
export interface BillingPorts {
  /** Nul sans prestataire configuré : les livraisons attendent (§35). */
  readonly provider: BillingProvider | null;
  readonly inbox: BillingInboxStore;
  readonly webhook: BillingWebhookRepository;
}

/**
 * La timeline d'une version de Plan, telle que `worker_weather_race_plan`
 * la rend (0113) : les points y ont leur position officielle, ou celle de la
 * trace à leur distance.
 */
export interface WeatherRacePlan {
  readonly racePlanId: string;
  readonly participantRaceId: string;
  readonly userId: string | null;
  readonly status: string;
  readonly startAt: string | null;
  readonly timezone: string;
  readonly geometryKey: string | null;
  readonly points: readonly TimelinePoint[];
}

/**
 * La timeline d'une sortie, telle que `worker_weather_outing` la rend (0124) :
 * ses points géolocalisés, avec leur passage depuis le départ.
 */
export interface WeatherOuting {
  readonly outingId: string;
  readonly userId: string;
  readonly linkedParticipantRaceId: string | null;
  readonly startAt: string | null;
  readonly durationSeconds: number | null;
  readonly timezone: string;
  readonly geometryKey: string | null;
  /** Un point sans passage connu (pas de durée) en fait une timeline incomplète. */
  readonly points: readonly (Omit<TimelinePoint, 'elapsedSeconds' | 'departureElapsedSeconds'> & {
    readonly elapsedSeconds: number | null;
  })[];
}

/** Une position lue sur la trace d'une sortie, à une distance (0124). */
export interface OutingTracePosition {
  readonly distanceKm: number;
  readonly latitude: number;
  readonly longitude: number;
  readonly altitudeM: number | null;
}

/** Une série partagée d'un point de course (0113, `private.weather_series`). */
export interface StoredWeatherSeries {
  readonly raceWaypointId: string;
  readonly latitude: number;
  readonly longitude: number;
  readonly elevationM: number | null;
  readonly windowStart: string;
  readonly windowEnd: string;
  readonly fetchedAt: string;
  readonly providerModel: string | null;
  readonly series: HourlySeries;
}

/** Le run d'une sortie : celui d'une course, rattaché à la sortie et à son départ (0124). */
export interface WeatherOutingRunRecord extends Omit<WeatherRunRecord, 'racePlanId'> {
  readonly outingId: string;
  /** Le départ pour lequel le run est calculé : une sortie qui a changé d'heure le refuse. */
  readonly startAt: string;
}

export interface WeatherRunRecord {
  readonly racePlanId: string;
  readonly timezone: string;
  readonly provider: string;
  readonly providerModel: string | null;
  readonly providerConfigVersion: string;
  readonly normalizerVersion: string;
  readonly conditionsEngineVersion: string;
  readonly routePointsVersion: string;
  readonly astronomyVersion: string;
  readonly inputHash: string;
  readonly fetchedAt: string;
  readonly completeness: RunCompleteness;
  readonly failureCode: string | null;
  readonly inputSnapshot: unknown;
}

export interface WeatherStore {
  racePlan(racePlanId: string): Promise<WeatherRacePlan | null>;
  series(
    raceWaypointIds: readonly string[],
    providerConfigVersion: string,
  ): Promise<readonly StoredWeatherSeries[]>;
  saveSeries(
    rows: readonly (StoredWeatherSeries & {
      readonly provider: string;
      readonly providerConfigVersion: string;
    })[],
  ): Promise<void>;
  /** Rend l'identifiant du run, ou null si le Plan n'est plus actif. */
  recordRun(
    run: WeatherRunRecord,
    points: readonly RunPoint[],
    nights: readonly NightPeriod[],
  ): Promise<string | null>;
  /** La timeline d'une sortie ; null si elle n'existe plus. */
  outing(outingId: string): Promise<WeatherOuting | null>;
  /** Les positions sur la trace de la sortie ; vide sans trace. */
  outingTracePositions(
    outingId: string,
    distancesKm: readonly number[],
  ): Promise<readonly OutingTracePosition[]>;
  /** Rend l'identifiant du run, ou null si la sortie a disparu ou changé d'heure. */
  recordOutingRun(
    run: WeatherOutingRunRecord,
    points: readonly RunPoint[],
    nights: readonly NightPeriod[],
  ): Promise<string | null>;
}

/** Les Conditions J-14 : séries partagées, runs, et la revérification des droits (0113). */
export interface WeatherPorts {
  readonly store: WeatherStore;
  readonly provider: WeatherSeriesProvider;
  /** Qui fournit les séries, et selon quelles versions : un run tiré du cache le dit aussi. */
  readonly identity: ProviderIdentity;
  /**
   * Le coureur a-t-il droit aux Conditions de cette course ? Décidé par le
   * domaine (04_ENTITLEMENTS), jamais par le worker lui-même.
   */
  entitled(userId: string, participantRaceId: string): Promise<boolean>;
  /**
   * Et aux Conditions de cette sortie ? Le Race Pass ou le Pass Édition de sa
   * course liée sur ses deux sorties incluses, ou le Pass Saison (04 §36 à §38) —
   * décidé par le domaine.
   */
  outingEntitled(
    userId: string,
    outing: { readonly id: string; readonly linkedParticipantRaceId: string | null },
  ): Promise<boolean>;
  readonly now: () => Date;
}

/**
 * Race Intelligence — RACE_INTELLIGENCE §142, §185 ; 0132. Le snapshot se lit
 * et le run s'écrit par des fonctions `worker_*` ; le calcul est pur.
 */
export interface RaceIntelligencePorts {
  readonly store: RaceIntelligenceWorkerRepository;
  /** Flag `race_intelligence` : coupé, la fonctionnalité n'existe pas (AGENTS §47). */
  readonly enabled: boolean;
  /**
   * Flag `weather_b2b_exposure` (RI15) : la nuit et sa prévision. Les séries
   * passent par les ports météo, partagées avec les Conditions des coureurs.
   */
  readonly weatherEnabled: boolean;
  /**
   * Flag `weather_b2b_segment_exposure` (§88) : la nuit par tronçon, en plus
   * du précédent. Ajoute les séries du départ quand un tronçon en part.
   */
  readonly weatherSegmentsEnabled: boolean;
  readonly now: () => Date;
}

export interface WorkerPorts {
  readonly queue: Queue;
  readonly jobs: JobStore;
  readonly objects: ObjectStore;
  readonly geometries: GeometryStore;
  readonly coursePreprocessing: CoursePreprocessingStore;
  readonly sources: SourceStore;
  readonly parsing: ParsingStore;
  readonly extraction: ExtractionStore;
  readonly impacts: ImpactStore;
  readonly notifications: NotificationStore;
  readonly invitations: InvitationStore;
  readonly staffInvitations: StaffInvitationStore;
  readonly participantInvitations: ParticipantInvitationStore;
  readonly siteContacts: EventSiteContactStore;
  readonly presentationRequests: PresentationRequestStore;
  readonly contactMessages: ContactMessageStore;
  readonly accountNotices: AccountNoticeStore;
  readonly communityNotices: CommunityNoticeStore;
  readonly raceRequestNotices: RaceRequestNoticeStore;
  readonly startChanges: StartChangeStore;
  readonly billing: BillingPorts;
  readonly weather: WeatherPorts;
  readonly raceIntelligence: RaceIntelligencePorts;
  readonly discoveries: DiscoveryStore;
  readonly raceDiscoveries: RaceDiscoveryPorts;
  readonly ask: AskPorts;
  /**
   * Fournisseur email, ou son absence.
   *
   * Nul quand rien n'est configuré : §35 veut alors que la livraison reste
   * persistée et soit retentée, pas qu'elle disparaisse.
   */
  readonly email: EmailProvider | null;
  /** Base des liens envoyés au coureur — `APP_URL`, reçue au démarrage. */
  readonly appUrl: string;
  /** Base des liens d'invitation à l'équipe PLUKA — `ADMIN_URL` (0036). */
  readonly adminUrl: string;
  /** Site public, où vivent les pages légales — `SITE_URL` (0075). */
  readonly siteUrl: string;
  readonly ai: ConfiguredAI | null;
  readonly outbox: OutboxDispatcher;
  readonly logger: Logger;
}
