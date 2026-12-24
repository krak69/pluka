/**
 * `@pluka/db` — accès aux données PLUKA.
 *
 * Ce point d'entrée est neutre : types générés, erreurs, helpers de lecture et
 * structure des repositories. Il ne construit aucun client, et n'est donc ni
 * serveur ni navigateur. La création d'un client passe par `@pluka/db/server`
 * ou `@pluka/db/browser`.
 *
 * Ce paquet ne porte aucun comportement produit : il ne décide ni d'un
 * entitlement, ni d'un quota, ni d'une règle de publication
 * (01_ARCHITECTURE §4.5, §5 règle 5).
 */

export { selectColumns, type JoinColumns } from './columns.js';
export {
  DB_ERROR_CODES,
  DbError,
  mapPostgrestError,
  type DbErrorCode,
  type DbErrorParams,
  type PostgrestLikeError,
} from './errors.js';
export { classifySupabaseKey, type SupabaseKeyKind } from './keys.js';
export {
  createCourseRepositories,
  editionRepository,
  editionStatusTransitionRepository,
  eventRepository,
  eventStatusTransitionRepository,
  identityRepository,
  raceRepository,
  raceStatusTransitionRepository,
  type CourseRepositories,
  type EditionRepository,
  type EditionStatusTransitionRepository,
  type EventRepository,
  type EventStatusTransitionRepository,
  type IdentityRepository,
  type RaceRepository,
  type RaceStatusTransitionRepository,
} from './repositories/course.js';
export {
  raceWaypointRepository,
  type CourseWaypointRecord,
  type RaceWaypointInput,
  type RaceWaypointRepository,
  type PreviousRaceCourse,
  type SetRaceWaypointsResult,
} from './repositories/waypoints.js';
export {
  createGpxRepositories,
  RACE_SOURCES_BUCKET,
  raceGpxRepository,
  raceGpxStoragePath,
  type EnqueueRaceGpxInput,
  type GpxRepositories,
  type RaceGpxRepository,
  type UploadRaceGpxInput,
} from './repositories/gpx.js';
export {
  createFactRepositories,
  factReviewRepository,
  type FactRepositories,
  type FactReviewRepository,
  type PublishFactInput,
} from './repositories/facts.js';
export {
  createEntitlementRepositories,
  entitlementRepository,
  type EntitlementRepositories,
  type EntitlementRepository,
  type RecordUsageInput,
} from './repositories/entitlements.js';
export {
  accountRepository,
  createParticipationRepositories,
  participantRaceRepository,
  participantRaceSettingsRepository,
  type AccountRepository,
  type ParticipantRaceRepository,
  type ParticipantRaceSettingsRepository,
  type ParticipationRepositories,
} from './repositories/participation.js';
export {
  createPlanRepositories,
  planCourseRepository,
  racePlanRepository,
  type CourseMicroSegmentRecord,
  type PersistedPlan,
  type PersistPlanInput,
  type PlanCourseRepository,
  type PlanCutoffStatusRecord,
  type PlanFactDependency,
  type PlanRepositories,
  type PlanSegmentRecord,
  type PlanWaypointRecord,
  type RaceCutoffRecord,
  type PlanCourseReference,
  type RacePlanRecord,
  type RacePlanRepository,
  type RaceSegmentRecord,
  type RaceWaypointRecord,
} from './repositories/plan.js';
export {
  createProfileRepositories,
  trailProfileRepository,
  type ProfileRepositories,
  type TrailProfileRepository,
} from './repositories/profile.js';
export type {
  BetaAccessGrantRecord,
  CourseQualityWarningRecord,
  EditionRecord,
  EditionStatusTransitionRecord,
  EventRecord,
  EventStatusTransitionRecord,
  DiscardedFactCandidateRecord,
  FactCandidateReviewRecord,
  FactCandidateScopeRecord,
  FactCandidateStatus,
  FactPublicationActRecord,
  EntitlementRecord,
  FactReviewAction,
  MembershipRecord,
  ParticipantRaceRecord,
  ParticipantRaceSettingsRecord,
  AdminAuditEntryRecord,
  AdminFactCandidateRecord,
  AdminJobRecord,
  AdminNutritionProductRecord,
  AdminOrganizationDetailRecord,
  AdminOrganizationRecord,
  OrganizationDependencyRecord,
  AdminPlatformCountersRecord,
  AdminBetaUsageRecord,
  AdminPlatformAudienceRecord,
  AdminPlatformWeekRecord,
  AdminUpcomingEditionRecord,
  AdminBetaTesterRecord,
  AdminUserBetaUsageStepRecord,
  BetaUsageStep,
  AdminReportDetailRecord,
  AdminReportRecord,
  AdminSourceRecord,
  AdminUserDetailRecord,
  AdminUserEntitlement,
  AdminUserParticipationRecord,
  AdminUserRecord,
  ParticipantRaceEntry,
  PublishedFactSource,
  PublishedRaceFactRecord,
  ParticipantRosterEntry,
  PlatformIdentityRecord,
  PublishedFactRecord,
  RaceGpxImportRecord,
  RaceRecord,
  RaceStatusTransitionRecord,
  TrailProfileRecord,
} from './repositories/records.js';
export { BETA_USAGE_STEPS } from './repositories/records.js';
export {
  adminConsoleRepository,
  createAdminConsoleRepositories,
  type AdminConsoleRepositories,
  type AdminConsoleRepository,
} from './repositories/admin-console.js';
export {
  adminActionsRepository,
  createAdminActionsRepositories,
  type AdminActionsRepositories,
  type AdminActionsRepository,
  type CreateOrganizationInput,
  type DeletedDraftEventRecord,
  type UpdateOrganizationInput,
} from './repositories/admin-actions.js';
export {
  createNutritionCatalogueRepositories,
  nutritionCatalogueRepository,
  type NutritionCatalogueQuery,
  type NutritionCatalogueRepositories,
  type NutritionCatalogueRepository,
  type NutritionCatalogueRow,
  type NutritionCategory,
  type NutritionProductDetail,
  type NutritionProductInput,
  type NutritionStatus,
  type NutritionTexture,
} from './repositories/nutrition-catalogue.js';
export {
  createEventDiscoveryRepositories,
  editionDocumentStoragePath,
  eventDiscoveryRepository,
  type CreateEventInput,
  type EditionDocument,
  type EditionDocumentInput,
  type EditionDocumentState,
  type EditionDocumentsRecord,
  type EditionFileInput,
  type EventDiscoveryRecord,
  type EventDiscoveryRepositories,
  type EventDiscoveryRepository,
  type EventDiscoveryStatus,
} from './repositories/event-discovery.js';
export {
  createStaffTeamRepositories,
  staffTeamRepository,
  type StaffInvitationPreviewRecord,
  type StaffInvitationPreviewState,
  type StaffInvitationRecord,
  type StaffMemberRecord,
  type StaffRole,
  type StaffTeamRepositories,
  type StaffTeamRepository,
} from './repositories/staff-team.js';
export {
  createOrganizationTeamRepositories,
  organizationTeamRepository,
  type InvitationPreviewRecord,
  type InvitationPreviewState,
  type InviteMemberInput,
  type OrganizationInvitationRecord,
  type OrganizationMemberRecord,
  type OrganizationRole,
  type OrganizationTeamRepositories,
  type OrganizationTeamRepository,
  type OwnMembershipRecord,
} from './repositories/organization-team.js';
export {
  eventSiteRepository,
  type EventSiteRepository,
  type SubmitEventSiteContactInput,
} from './repositories/event-site.js';
export {
  presentationRequestRepository,
  type PresentationRequestRepository,
  type SubmitPresentationRequestInput,
} from './repositories/presentation-request.js';
export {
  contactMessageRepository,
  type ContactMessageRepository,
  type SubmitContactMessageInput,
} from './repositories/contact-message.js';
export {
  appFeedbackRepository,
  type AppFeedbackKind,
  type AppFeedbackRepository,
  type SubmitAppFeedbackInput,
} from './repositories/app-feedback.js';
export {
  adminRaceCatalogueRepository,
  raceCatalogueRepository,
  type AdminRaceCatalogueRecord,
  type AdminEventRaceDiscoveryRecord,
  type AdminRaceDiscoveryRecord,
  type AdminRaceRequestGroupRecord,
  type AdminRaceCatalogueRepository,
  type RaceCatalogueImportRow,
  type RaceCatalogueRepository,
  type RaceCatalogueSearchRecord,
  type RaceRequestOutcome,
  type RaceRequestRecord,
  type RaceRequestStatus,
  type UnlistedRaceRequestInput,
} from './repositories/race-catalogue.js';
export {
  adminGuidesRepository,
  publishedGuidesRepository,
  type AdminGuideRecord,
  type AdminGuideSummaryRecord,
  type AdminGuidesRepository,
  type GuideSource,
  type GuideStatus,
  type PublishedGuideRecord,
  type PublishedGuideSummaryRecord,
  type PublishedGuidesRepository,
  type SaveGuideInput,
} from './repositories/guides.js';
export {
  EVENT_SITE_ASSETS_BUCKET,
  eventSiteAssetStore,
  eventSiteEditingRepository,
  type EventSiteAssetStore,
  type EventSiteDocumentRecord,
  type EventSiteEditingRepository,
  type EventSiteEditionRecord,
  type EventSiteEventRecord,
  type EventSiteRaceRecord,
  type EventSiteRecord,
  type EventSiteFigureRecord,
  type EventSiteGalleryPhotoRecord,
  type EventSiteVideo,
  type EventSiteVolunteers,
  type EventSiteProgramItemInput,
  type EventSiteProgramItemRecord,
  type EventSiteLinks,
  type EventSiteSectionRecord,
  type SaveEventSiteInput,
} from './repositories/event-site-editing.js';
export {
  createRaceInformationRepositories,
  publishedFactRepository,
  type PublishedFactRepository,
  type RaceInformationRepositories,
} from './repositories/race-information.js';
export { defineRepository, type RepositoryContext, type RepositoryFactory } from './repository.js';
export {
  unwrap,
  unwrapMaybe,
  type PostgrestLikeFailure,
  type PostgrestLikeResult,
  type PostgrestLikeSuccess,
  type SuccessData,
} from './results.js';
export type {
  ColumnName,
  Database,
  Enum,
  EnumName,
  InsertRow,
  Json,
  PlukaClient,
  PublicSchema,
  Row,
  TableName,
  Tables,
  UpdateRow,
} from './types.js';
export { assertSupabaseUrl } from './url.js';
export {
  createFactEditingRepositories,
  factEditingRepository,
  type EditableFactRecord,
  type FactEditingRepositories,
  type FactEditingRepository,
  type FactHistoryAction,
  type FactHistoryEntry,
  type AddEquipmentInput,
  type EquipmentRequirement,
  type ReviseEquipmentInput,
  type EditionEquipmentLine,
  type SaveEditionEquipmentInput,
  type ReviseFactInput,
} from './repositories/fact-editing.js';
export {
  participantImportRepository,
  type EditionParticipantRecord,
  type PartnerSaleStatus,
  type RegistrationDayRecord,
  type EditionParticipants,
  type ParticipantImportRepository,
  type ParticipantExportRow,
  type ParticipantExportStatus,
  type ParticipantImportResult,
  type ParticipantImportView,
  type ParticipantWaveOption,
  type StartWaveRecord,
} from './repositories/participant-import.js';
export {
  referralCodeRepository,
  type EditionReferralCodeRecord,
  type ReferralCodeRepository,
  type ReferralRaceRecord,
  type ResolvedReferralCodeRecord,
} from './repositories/referral-codes.js';
export {
  createParticipantInvitationRepositories,
  participantInvitationRepository,
  type ParticipantInvitationPreviewRecord,
  type ParticipantInvitationPreviewState,
  type ParticipantInvitationRecord,
  type RaceAdoptionRecord,
  type ParticipantInvitationRepositories,
  type ParticipantInvitationRepository,
  type ParticipantInvitationStatus,
} from './repositories/participant-invitations.js';
export {
  createRepereRepositories,
  repereEstimateRepository,
  type RepereEstimateInput,
  type RepereEstimateRepository,
  type RepereOutcome,
  type RepereRepositories,
} from './repositories/repere.js';
export {
  createLibraryRepositories,
  libraryRepository,
  type GearCategoryValue,
  type NewEquipmentItem,
  type UserEquipmentItemRecord,
  type LibraryRepositories,
  type LibraryRepository,
} from './repositories/library.js';
export {
  createOutingRepositories,
  outingRepository,
  type NewOutingInput,
  type OutingFields,
  type OutingManualConditions,
  type OutingPointInput,
  type OutingPointRecord,
  type OutingPointType,
  type OutingRecord,
  type OutingRepositories,
  type OutingRepository,
  type OutingStatus,
  type OutingTrackCoordinate,
} from './repositories/outings.js';
export {
  outingNutritionRepository,
  type OutingNutritionRecord,
  type OutingNutritionRepository,
  type SaveOutingNutrition,
} from './repositories/outing-nutrition.js';
export {
  outingEquipmentRepository,
  type OutingEquipmentReadiness,
  type OutingEquipmentRecord,
  type OutingEquipmentRepository,
} from './repositories/outing-equipment.js';
export {
  outingFeedbackRepository,
  type AteEnough,
  type Digestion,
  type DrankEnough,
  type OutingFeedbackAnswers,
  type OutingFeedbackRecord,
  type OutingFeedbackRepository,
  type StrategyEase,
} from './repositories/outing-feedback.js';
export {
  postRaceReviewRepository,
  HELPED_MOST_VALUES,
  PLUKA_IMPROVE_AREAS,
  type FeedbackRating,
  type HelpedMost,
  type NutritionFeedback,
  type OverallFeeling,
  type PlanAccuracy,
  type PlukaFeedbackInput,
  type PlukaFeedbackRecord,
  type PlukaHelpLevel,
  type PlukaImproveArea,
  type PostRaceAdvancedAnswers,
  type PostRacePublicationRecord,
  type PostRaceReviewRecord,
  type PublishPostRaceReviewInput,
  type PostRaceReviewRepository,
  type ResultStatus,
  type SavePostRaceReviewInput,
} from './repositories/post-race.js';
export {
  createRunnerFeedbackRepositories,
  runnerFeedbackRepository,
  type RunnerFeedbackRecord,
  type RunnerFeedbackRepositories,
  type RunnerFeedbackRepository,
} from './repositories/runner-feedback.js';
export {
  createOrganizerBriefRepositories,
  organizerBriefRepository,
  type OrganizerBriefRecord,
  type OrganizerBriefRepositories,
  type OrganizerBriefRepository,
  type OrganizerBriefShareRecord,
  type SharedOrganizerBriefRecord,
} from './repositories/organizer-briefs.js';
export {
  createRaceIntelligenceRepositories,
  raceIntelligenceRepository,
  raceIntelligenceWorkerRepository,
  type RaceIntelligenceBacktestRecord,
  type RaceIntelligencePilotRecord,
  type RaceIntelligenceRepositories,
  type RaceIntelligenceRepository,
  type RaceIntelligenceWorkerRepository,
} from './repositories/race-intelligence.js';
export { seasonRepository, type SeasonRepository } from './repositories/season.js';
export {
  bagTemplateRepository,
  createBagTemplateRepositories,
  type BagTemplateRecord,
  type BagTemplateRepositories,
  type BagTemplateRepository,
} from './repositories/bag-templates.js';
export {
  strategyTemplateRepository,
  type StrategyTemplateRecord,
  type StrategyTemplateRepository,
} from './repositories/strategy-templates.js';
export {
  nutritionLibraryRepository,
  type NutritionLibraryRepository,
  type NutritionProductUsageRecord,
} from './repositories/nutrition-library.js';
export {
  bagRepository,
  createBagRepositories,
  type BagItemRecord,
  type BagRecord,
  type BagRepositories,
  type BagRepository,
  type BagType,
  type NewBag,
  type NewBagItem,
} from './repositories/bags.js';
export {
  createTaskRepositories,
  taskRepository,
  type NewTask,
  type SuggestionMark,
  type TaskOrigin,
  type TaskRecord,
  type TaskRepositories,
  type TaskRepository,
} from './repositories/tasks.js';
export {
  assistanceRepository,
  createAssistanceRepositories,
  type AssistanceAssignmentRecord,
  type AssistanceItemRecord,
  type AssistanceRepositories,
  type AssistanceRepository,
  assistantLinkViewRepository,
  type AssistantLinkRecord,
  type AssistantLinkViewRecord,
  type AssistantLinkViewRepository,
  type AssistantInput,
  type AssistantRecord,
} from './repositories/assistance.js';
export {
  createPreparationRepositories,
  preparationRepository,
  type EquipmentReadiness,
  type ParticipantEquipmentRecord,
  type PreparationRepositories,
  type PreparationRepository,
} from './repositories/preparation.js';
export {
  createRepereCalibrationRepositories,
  repereCalibrationRepository,
  type RepereCalibrationPairInput,
  type RepereCalibrationPairRecord,
  type RepereCalibrationRepositories,
  type RepereCalibrationRepository,
  type RepereCalibrationSampleRecord,
} from './repositories/repere-calibration.js';
export {
  accountClosureRepository,
  createAccountClosureRepositories,
  type AccountClosureRepositories,
  type AccountClosureRepository,
  type AccountDeletionBlocker,
  type AccountDeletionOutcome,
} from './repositories/account-closure.js';
export {
  createOfficialChangeRepositories,
  officialChangeRepository,
  type OfficialChangeRecord,
  type OfficialChangeRepositories,
  type OfficialChangeRepository,
  type OfficialFactValue,
} from './repositories/official-changes.js';
export {
  createStartChangeRepositories,
  startChangeRepository,
  type StartChangeRecord,
  type StartChangeRepositories,
  type StartChangeRepository,
} from './repositories/start-changes.js';
export {
  betaAccessRepository,
  createBetaAccessRepositories,
  type BetaAccessGrantOutcome,
  type BetaAccessRecord,
  type BetaAccessRepositories,
  type BetaAccessRepository,
  type BetaAccessStatus,
} from './repositories/beta-access.js';
export {
  createSupportEntitlementRepositories,
  supportEntitlementRepository,
  type SupportEntitlementGrant,
  type SupportEntitlementKind,
  type SupportEntitlementRepositories,
  type SupportEntitlementRepository,
} from './repositories/support-entitlements.js';
export {
  billingRepository,
  billingWebhookRepository,
  billingInboxRepository,
  type BillingInboxRepository,
  type BillingRepository,
  type BillingWebhookRepository,
  type CheckoutEventInput,
  type CheckoutEventResult,
  type PurchaseStatusRecord,
  type RacePassCoverage,
  type PlusOfferRecord,
  type RacePassOfferRecord,
  type StartedPurchaseRecord,
} from './repositories/billing.js';
export {
  emergencyContactRepository,
  organizerEmergencyContactRepository,
  type EmergencyContactInput,
  type EmergencyContactRecord,
  type EmergencyContactRepository,
  type OrganizerEmergencyContactRepository,
  type SharedEmergencyContactRecord,
} from './repositories/emergency-contacts.js';
export {
  conditionsRepository,
  outingConditionsRepository,
  type ConditionsNightRecord,
  type ConditionsPointRecord,
  type ConditionsRefreshRequest,
  type ConditionsRepository,
  type ConditionsRunRecord,
  type OutingConditionsRepository,
} from './repositories/conditions.js';
export {
  communityRepository,
  toCommunityAvatar,
  toCommunityReviewSnapshot,
  type CommunityAvatar,
  type CommunityReviewSnapshot,
  type CommunityCategory,
  type CommunityContentStatus,
  type CommunityReportReason,
  type CommunityRepository,
  type CommunityTarget,
  type CommunityThreadSummaryRecord,
  type CreateCommunityThreadInput,
} from './repositories/community.js';
export {
  AVATARS_BUCKET,
  accountIdentityRepository,
  avatarStore,
  createAccountIdentityRepositories,
  type AccountIdentityRecord,
  type AccountIdentityRepositories,
  type AccountIdentityRepository,
  type AvatarIllustration,
  type AvatarStore,
  type ProfileSex,
  type UpdateAccountIdentityInput,
} from './repositories/identity.js';
export {
  createNutritionRepositories,
  nutritionRepository,
  type NutritionDensityValue,
  type NutritionRepositories,
  type NutritionRepository,
  type NutritionSettingsRecord,
  type ContainersInput,
  type SupplyChoice,
  type ApplyNutritionInput,
  type CaffeineSpreadValue,
  type ConditionTypeValue,
  type NutritionConditionRecord,
  type CustomMilestoneInput,
  type CustomMilestoneItemRecord,
  type CustomMilestoneRecord,
  type SaveNutritionSettings,
  myProductsRepository,
  CATALOGUE_FILTERS,
  CATALOGUE_SEARCH_LIMIT,
  type CatalogueFilter,
  type CatalogueProductRecord,
  type CustomProductInput,
  type MyProductRecord,
  type MyProductsRepository,
  type NutritionProductCategory,
} from './repositories/nutrition.js';
export {
  AID_ITEM_KINDS,
  aidNoteRepository,
  aidStationRepository,
  type AidItemKind,
  type AidNoteRecord,
  type AidNoteRepository,
  type AidStationItemInput,
  type AidStationItemRecord,
  type AidStationRepository,
} from './repositories/aid-stations.js';

export {
  askRepository,
  createAskRepositories,
  type AskRepositories,
  type AskRepository,
} from './repositories/ask.js';

export {
  createQuestionInsightsRepositories,
  questionInsightsRepository,
  type PublishRaceAnswerInput,
  type QuestionInsightsRepository,
} from './repositories/question-insights.js';
