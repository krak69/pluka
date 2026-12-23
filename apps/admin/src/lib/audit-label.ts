/**
 * Une ligne du journal se lit comme une phrase — `adminAuditRows` du
 * prototype : « Jean Dupont a publié la barrière d'Iffigenalp ».
 *
 * Les codes viennent des fonctions SQL qui écrivent `private.audit_logs` :
 * `user.read`, `user.search`, `report.read` (0028), les cinq gestes de 0029,
 * `organization.create` (0030), `organization.update` (0031),
 * `organization.delete` (0032), `organization_member.<geste>` (0033) et
 * `fact.<action>` de 0012, puis les gestes des organisations, des sites, des
 * accès et de l'équipe ajoutés depuis. Un code absent d'ici s'affiche tel
 * quel : une action nouvelle doit se voir, pas se taire.
 */
const ACTIONS: Readonly<Record<string, string>> = {
  'user.read': 'a consulté une fiche utilisateur',
  'user.search': 'a recherché des utilisateurs',
  'user.beta_usage_read': 'a consulté le parcours bêta d’un utilisateur',
  'beta_usage.testers_read': 'a consulté la liste des testeurs bêta',
  'report.read': 'a ouvert un signalement',
  'report.hide_content': 'a masqué un contenu signalé',
  'report.dismiss': 'a classé un signalement sans suite',
  'job.retry': 'a relancé un traitement',
  'nutrition_product.validate': 'a validé une fiche nutrition',
  'nutrition_product.archive': 'a archivé une fiche nutrition',
  'organization.create': 'a créé une organisation',
  'organization.update': 'a modifié une organisation',
  'organization.delete': 'a supprimé une organisation',
  'organization_member.invite': 'a invité un membre dans une organisation',
  'organization_member.revoke_invitation': 'a révoqué une invitation d’équipe',
  'organization_member.change_role': 'a changé le rôle d’un membre',
  'organization_member.remove': 'a retiré un membre d’une organisation',
  'organization_member.join': 'a rejoint une organisation',
  'fact.publish': 'a publié une information de course',
  'fact.edit_and_publish': 'a corrigé puis publié une information de course',
  'fact.reject': 'a écarté une information extraite',
  'fact.mark_duplicate': 'a marqué une information extraite comme doublon',
  'fact.needs_review': 'a renvoyé une information extraite en revue',
  'fact.reopen': 'a remis en revue une information écartée',
  'fact.revise': 'a corrigé une information publiée',
  'fact.retire': 'a retiré une information publiée',
  'fact.restore': 'a restauré une information retirée',
  'event.create': 'a créé un événement',
  'event_discovery.refresh': 'a relancé la lecture d’un site officiel',
  'edition.add_documents': 'a ajouté des documents à analyser',
  'edition.add_file': 'a déposé un document',
  'edition.duplicate': 'a dupliqué une édition',
  'edition.participants_included': 'a changé l’accès inclus des participants',
  'edition.partner_sales': 'a changé la vente de l’option PLUKA',
  'edition_participants.read': 'a consulté les participants d’une édition',
  'edition_participants.export': 'a exporté les participants d’une édition',
  'event.create_from_discovery': 'a créé un événement depuis son site officiel',
  'event.change_organization': 'a changé l’organisation d’un événement',
  'event_discovery.start': 'a lancé la lecture d’un site officiel',
  'event_site.save': 'a enregistré le site d’un événement',
  'event_site.status': 'a changé le statut du site d’un événement',
  'event_site.image': 'a changé une image du site d’un événement',
  'event_site.gallery_add': 'a ajouté une photo au site d’un événement',
  'event_site.gallery_remove': 'a retiré une photo du site d’un événement',
  'race.updated': 'a modifié une épreuve',
  'race.course_copy': 'a repris le parcours de l’édition précédente',
  'source.public_download': 'a téléchargé un document public',
  'nutrition_product.create': 'a créé une fiche nutrition',
  'nutrition_product.update': 'a modifié une fiche nutrition',
  'nutrition_product.delete': 'a supprimé une fiche nutrition',
  'nutrition_product.import': 'a importé des fiches nutrition',
  'user_participations.read': 'a consulté les courses d’un utilisateur',
  'account.deletion_requested': 'a demandé la suppression de son compte',
  'account.deletion_cancelled': 'a annulé la suppression de son compte',
  'account.deleted': 'compte supprimé',
  'emergency_contact.viewed': 'a consulté un contact d’urgence',
  'community.hide': 'a masqué un message de la communauté',
  'community.keep': 'a conservé un message signalé',
  'community.restore': 'a rétabli un message de la communauté',
  'community.recategorize': 'a reclassé un message de la communauté',
  'participant_import.create': 'a déposé un fichier de participants',
  'participant_import.commit': 'a importé des participants',
  'participant_import.discard': 'a abandonné un import de participants',
  'participant.correct': 'a corrigé un participant',
  'participant.updated': 'a modifié un participant',
  'participant.imported': 'a ajouté un participant par import',
  'participant.withdraw': 'a retiré un participant',
  'participant.restore': 'a rétabli un participant',
  'participant_invitation.send': 'a invité des participants',
  'participant_invitation.remind': 'a relancé des participants',
  'participant_invitation.accept': 'a accepté une invitation de participant',
  'participant_invitation.decline': 'a décliné une invitation de participant',
  'wave.declare': 'a déclaré une vague de départ',
  'wave.update': 'a modifié une vague de départ',
  'wave.delete': 'a supprimé une vague de départ',
  'organizer_brief.share': 'a partagé le Brief organisateur',
  'organizer_brief.revoke': 'a révoqué un lien du Brief organisateur',
  'staff.invite': 'a invité un membre de l’équipe PLUKA',
  'staff.join': 'a rejoint l’équipe PLUKA',
  'staff.change_role': 'a changé le rôle d’un membre de l’équipe PLUKA',
  'staff.remove': 'a retiré un membre de l’équipe PLUKA',
  'staff.revoke_invitation': 'a révoqué une invitation à l’équipe PLUKA',
  'beta_access.grant': 'a ouvert un accès bêta',
  'entitlement.support_grant': 'a accordé un droit (Race Pass ou Pass Saison)',
  'entitlement.support_end': 'a changé la fin d’un droit accordé par PLUKA',
  'entitlement.support_revoke': 'a révoqué un droit accordé par PLUKA',
  'beta_access.revoke': 'a retiré un accès bêta',
  'beta_access.cancel_reservation': 'a annulé une réservation bêta',
  'partner_sale.imported': 'a importé des ventes de l’option PLUKA',
  'partner_sale.granted': 'a attribué un accès vendu par l’organisation',
  'partner_sale.conflict': 'vente de l’option PLUKA en conflit',
  'purchase.paid': 'achat payé',
  'purchase.conflict': 'achat en conflit',
  'referral_code.active': 'a activé ou coupé le lien d’une organisation',
  'race_intelligence.pilot_enable': 'a ouvert Race Intelligence en pilote',
  'race_intelligence.pilot_disable': 'a fermé le pilote Race Intelligence',
  'race_intelligence.backtest_record': 'a enregistré un backtest Race Intelligence',
  'race_intelligence.backtest_delete': 'a supprimé un backtest Race Intelligence',
};

export function auditActionLabel(action: string): string {
  return ACTIONS[action] ?? action;
}

/**
 * L'auteur : son nom, sinon son adresse. Une action sans session est le fait
 * du système (worker, tâche planifiée).
 */
export function auditActor(entry: {
  readonly actorName: string | null;
  readonly actorEmail: string | null;
}): string {
  return entry.actorName ?? entry.actorEmail ?? 'PLUKA';
}

/** Les fiches de l'admin, par table journalisée. Une table absente n'a pas de lien. */
const ENTITY_PAGES: Readonly<Record<string, string>> = {
  nutrition_products: '/produits',
  organizations: '/organisations',
  events: '/evenements',
  users: '/utilisateurs',
};

/** La fiche de l'objet d'une ligne du journal, quand l'admin en a une. */
export function auditEntityHref(entityTable: string, entityId: string | null): string | null {
  const page = ENTITY_PAGES[entityTable];
  return page === undefined || entityId === null ? null : `${page}/${entityId}`;
}

/**
 * Familles du filtre du journal : chacune regroupe des préfixes de code
 * (avant le point). Une famille sert à trier une enquête, rien d'autre.
 */
export const AUDIT_FAMILIES = [
  {
    key: 'donnees',
    label: 'Données personnelles',
    prefixes: [
      'user',
      'user_participations',
      'beta_usage',
      'report',
      'emergency_contact',
      'edition_participants',
      'account',
    ],
  },
  {
    key: 'courses',
    label: 'Informations de course',
    prefixes: ['fact', 'event', 'edition', 'race', 'event_discovery', 'event_site', 'source'],
  },
  {
    key: 'organisations',
    label: 'Organisations et participants',
    prefixes: [
      'organization',
      'organization_member',
      'participant',
      'participant_import',
      'participant_invitation',
      'wave',
      'organizer_brief',
    ],
  },
  {
    key: 'acces',
    label: 'Accès et ventes',
    prefixes: ['beta_access', 'entitlement', 'partner_sale', 'purchase', 'referral_code'],
  },
  { key: 'nutrition', label: 'Banque Nutrition', prefixes: ['nutrition_product'] },
  { key: 'communaute', label: 'Communauté', prefixes: ['community'] },
  {
    key: 'equipe',
    label: 'Équipe et traitements',
    prefixes: ['staff', 'job', 'race_intelligence'],
  },
] as const;

export type AuditFamilyKey = (typeof AUDIT_FAMILIES)[number]['key'];

export function auditFamily(key: string | undefined): (typeof AUDIT_FAMILIES)[number] | null {
  return AUDIT_FAMILIES.find((family) => family.key === key) ?? null;
}
