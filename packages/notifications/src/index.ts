/**
 * `@pluka/notifications` — gabarits et orchestration des notifications.
 *
 * `01_ARCHITECTURE.md` §4.5 : « templates et orchestration email /
 * notifications ». Le transport n'est pas ici : `EmailProvider` appartient à
 * `packages/contracts`, ce paquet l'importe et n'y définit aucune interface de
 * fournisseur. Il ne connaît le nom d'aucun fournisseur non plus, et l'adapter
 * concret vit hors du paquet — la même frontière que pour `AIProvider`.
 *
 * Le module ne fait aucune I/O : il reçoit de quoi écrire un message et un
 * provider injecté. C'est ce qui rend le contenu testable sans serveur de mail,
 * et vérifiable au caractère près.
 *
 * Ce que ce paquet garantit, et qui n'est pas une consigne de rédaction mais
 * une propriété de ses types : une notification ne porte que son destinataire
 * et de l'information de course. Il n'existe aucun champ par lequel la donnée
 * d'un autre coureur pourrait y entrer, ni aucune copie vers l'organisation
 * (00_PRODUCT_SPEC §37).
 */

export {
  CHANGE_SEVERITIES,
  IMPACTED_MODULES,
  changeTitleOf,
  listModules,
  renderChangeImpactNotice,
  type ChangeImpactNotice,
  type ChangeSeverity,
  type ImpactedModule,
  type RenderedNotice,
} from './templates/change-impact.js';

export {
  ORGANIZATION_ROLES,
  renderOrganizationInvitation,
  roleLabel,
  type OrganizationInvitationNotice,
  type OrganizationRole,
  type RenderedInvitation,
} from './templates/organization-invitation.js';

export {
  STAFF_ROLES,
  renderStaffInvitation,
  staffRoleLabel,
  type StaffInvitationNotice,
  type StaffRole,
} from './templates/staff-invitation.js';

export {
  renderEventSiteContact,
  type EventSiteContactNotice,
} from './templates/event-site-contact.js';
export {
  renderPresentationRequest,
  type PresentationRequestNotice,
} from './templates/presentation-request.js';
export {
  contactTopicLabel,
  renderContactMessage,
  type ContactMessageNotice,
} from './templates/contact-message.js';

export {
  renderRaceCancelledNotice,
  renderRaceReinstatedNotice,
  type RaceStatusNotice,
} from './templates/race-reinstated.js';

export { renderStartChangedNotice, type StartChangedNotice } from './templates/start-changed.js';

export {
  renderRaceRequestReadyNotice,
  type RaceRequestReadyNotice,
} from './templates/race-request-ready.js';

export {
  renderAccountInactivityNotice,
  type AccountInactivityNotice,
} from './templates/account-inactivity.js';

export {
  COMMUNITY_HIDDEN_REASONS,
  plainExcerpt,
  renderCommunityHiddenNotice,
  type CommunityHiddenNotice,
  type CommunityHiddenReason,
} from './templates/community-hidden.js';

export {
  renderParticipantInvitation,
  type ParticipantInvitationNotice,
} from './templates/participant-invitation.js';

export {
  PARTICIPANT_INVITATION_TEMPLATE_VERSION,
  sendParticipantInvitation,
  type ParticipantInvitationDelivery,
  EVENT_SITE_CONTACT_TEMPLATE_VERSION,
  PRESENTATION_REQUEST_TEMPLATE_VERSION,
  CONTACT_MESSAGE_TEMPLATE_VERSION,
  RACE_CANCELLED_TEMPLATE_VERSION,
  RACE_REINSTATED_TEMPLATE_VERSION,
  sendRaceCancelledNotice,
  sendRaceReinstatedNotice,
  type RaceStatusDelivery,
  sendEventSiteContact,
  sendPresentationRequest,
  sendContactMessage,
  type ContactMessageDelivery,
  type PresentationRequestDelivery,
  type EventSiteContactDelivery,
  ACCOUNT_INACTIVITY_TEMPLATE_VERSION,
  sendAccountInactivityNotice,
  type AccountInactivityDelivery,
  COMMUNITY_HIDDEN_TEMPLATE_VERSION,
  sendCommunityHiddenNotice,
  type CommunityHiddenDelivery,
  RACE_REQUEST_READY_TEMPLATE_VERSION,
  sendRaceRequestReadyNotice,
  type RaceRequestReadyDelivery,
  START_CHANGED_TEMPLATE_VERSION,
  sendStartChangedNotice,
  type StartChangedDelivery,
  INVITATION_TEMPLATE_VERSION,
  STAFF_INVITATION_TEMPLATE_VERSION,
  NOTIFICATION_ERROR_CODES,
  NOTIFICATION_TEMPLATE_VERSION,
  NotificationError,
  isNotificationError,
  sendChangeImpactNotice,
  sendOrganizationInvitation,
  sendStaffInvitation,
  type ChangeImpactDelivery,
  type OrganizationInvitationDelivery,
  type StaffInvitationDelivery,
  type NotificationErrorCode,
  type NotificationSent,
} from './send.js';
