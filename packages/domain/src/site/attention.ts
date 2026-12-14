import type { EventSiteEditor } from './editing.js';

/**
 * L'accueil organisateur — 00_PRODUCT_SPEC §26, 06_DESIGN_SYSTEM §125.
 *
 * « Qu'est-ce qui mérite mon attention aujourd'hui ? » Trois ou quatre sujets au
 * plus, classés À faire, À vérifier, À savoir, et jamais une alerte par
 * observation : les manques du site tiennent en un seul sujet.
 *
 * Seul ce que PLUKA connaît déjà s'y trouve. Les sujets de §26.1 qui demandent
 * l'analyse du peloton ou les questions des participants arriveront avec eux.
 *
 * Les contenus signalés dans la Communauté de l'édition y entrent (0116, décision
 * du 2026-12-02) : pour l'owner et l'admin seulement, qui les modèrent ;
 * l'appelant ne passe rien aux autres rôles.
 */

export type SiteEditorTab = 'identite' | 'presentation' | 'infos' | 'galerie' | 'liens' | 'contact';

export interface EventSiteChecklistItem {
  readonly tab: SiteEditorTab;
  readonly label: string;
  readonly done: boolean;
}

/** Ce qui fait un site complet. Rien ici n'empêche de le mettre en ligne. */
export function eventSiteChecklist(editor: EventSiteEditor): readonly EventSiteChecklistItem[] {
  const { site, sections, gallery, edition } = editor;

  return [
    { tab: 'identite', label: 'Logo', done: site?.logoPath != null },
    { tab: 'identite', label: 'Couverture', done: site?.coverPath != null },
    { tab: 'presentation', label: 'Présentation', done: site?.presentation != null },
    { tab: 'infos', label: 'Infos pratiques', done: sections.length > 0 },
    { tab: 'galerie', label: 'Photos', done: gallery.length > 0 },
    { tab: 'liens', label: 'Lien d’inscription', done: edition?.registrationUrl != null },
    { tab: 'contact', label: 'Adresse de contact', done: site?.contactEmail != null },
  ];
}

export type AttentionKind = 'todo' | 'check' | 'know';

export type AttentionTarget =
  | { readonly screen: 'site'; readonly tab: SiteEditorTab }
  | { readonly screen: 'team' }
  | { readonly screen: 'live' }
  | { readonly screen: 'informations'; readonly raceSlug: string }
  | { readonly screen: 'community' }
  | { readonly screen: 'questions' }
  | { readonly screen: 'race'; readonly raceSlug: string; readonly panel: 'parcours' | 'materiel' }
  | { readonly screen: 'participants'; readonly panel: 'a-verifier' | 'echec' };

export interface AttentionItem {
  readonly key: string;
  readonly kind: AttentionKind;
  readonly title: string;
  readonly text: string;
  /** Nul : l'organisation n'a pas de geste à faire ici. */
  readonly action: { readonly label: string; readonly target: AttentionTarget } | null;
}

export interface TeamInvitationsSummary {
  readonly failed: number;
  readonly expired: number;
}

/** Ce qui attend une décision dans Informations, sur l'édition affichée. */
export interface InformationReviewSummary {
  readonly conflicts: number;
  readonly toCheck: number;
  /** L'épreuve à ouvrir d'abord : celle d'une contradiction s'il y en a une. */
  readonly raceSlug: string;
}

/** Ce qui attend la modération dans la Communauté de l'édition affichée (0116). */
export interface CommunityModerationSummary {
  /** Les contenus signalés dont les signalements sont encore ouverts. */
  readonly reported: number;
}

/**
 * Les thèmes que des participants ont demandés à PLUKA sans trouver de réponse
 * publiée, sur 7 jours, en agrégats d'au moins 10 (0139, 0140).
 */
export interface UnansweredQuestionsSummary {
  /** Le thème le plus demandé, déjà libellé par l'appelant. */
  readonly label: string;
  readonly participantCount: number;
  /** Les autres thèmes dans le même cas. */
  readonly others: number;
}

/** Ce que le coureur retrouve dans son Plan : la même règle que le Brief (0131). */
export type CourseInfoKey = 'cutoffs' | 'aidStations' | 'equipment';

export interface CourseGapsSummary {
  /** Les épreuves de l'édition affichée, dans leur ordre ; sans manque, `missing` est vide. */
  readonly races: readonly {
    readonly slug: string;
    readonly name: string;
    readonly missing: readonly CourseInfoKey[];
  }[];
}

/** Ce qui coince dans la liste des participants de l'édition affichée. */
export interface ParticipantChecksSummary {
  /** Les dossards en double, à corriger. */
  readonly bibConflicts: number;
  /** Les invitations de participants dont l'e-mail n'est pas parti. */
  readonly failedInvitations: number;
}

export const MAX_ATTENTION_ITEMS = 4;

const KIND_ORDER: readonly AttentionKind[] = ['todo', 'check', 'know'];

const BLOCKER_TEXT = {
  event_not_published: {
    title: 'L’événement n’est pas publié',
    text: 'Le site restera hors ligne tant qu’il ne l’est pas. La publication se fait avec PLUKA.',
  },
  slug_not_subdomain: {
    title: 'L’adresse du site n’est pas utilisable',
    text: 'L’adresse courte de l’événement ne peut pas servir d’adresse de site. Demandez à PLUKA de la changer.',
  },
  no_public_race: {
    title: 'Aucune épreuve publique',
    text: 'Le site ne montrera aucune épreuve tant qu’aucune n’est publiée.',
  },
} as const;

function informationItem(review: InformationReviewSummary): AttentionItem | null {
  const action = {
    label: 'Vérifier',
    target: { screen: 'informations', raceSlug: review.raceSlug },
  } as const;

  if (review.conflicts > 0) {
    return {
      key: 'information-conflicts',
      kind: 'todo',
      title:
        review.conflicts === 1
          ? 'Une contradiction dans vos informations'
          : `${String(review.conflicts)} contradictions dans vos informations`,
      text: 'Vos documents ne disent pas tous la même chose. Rien ne change sans vous.',
      action,
    };
  }

  if (review.toCheck > 0) {
    return {
      key: 'information-review',
      kind: 'check',
      title:
        review.toCheck === 1
          ? 'Une information à vérifier'
          : `${String(review.toCheck)} informations à vérifier`,
      text: 'PLUKA les a relevées dans vos documents. Rien n’est publié sans vous.',
      action,
    };
  }

  return null;
}

/** Un contenu signalé attend une décision : le masquer ou le garder en ligne. */
function communityItem(community: CommunityModerationSummary): AttentionItem | null {
  if (community.reported <= 0) return null;
  const one = community.reported === 1;

  return {
    key: 'community-reports',
    kind: 'todo',
    title: one
      ? 'Un contenu à traiter dans la Communauté'
      : `${String(community.reported)} contenus à traiter dans la Communauté`,
    text: one
      ? 'Des participants l’ont signalé. Masquez-le, ou gardez-le en ligne.'
      : 'Des participants les ont signalés. Masquez-les, ou gardez-les en ligne.',
    action: { label: 'Traiter les signalements', target: { screen: 'community' } },
  };
}

/** §34.3 : un constat sur l'information, jamais un reproche. */
function questionsItem(questions: UnansweredQuestionsSummary): AttentionItem | null {
  if (questions.participantCount < 10) return null;
  return {
    key: 'questions',
    kind: 'check',
    title: `Des participants cherchent une information : ${questions.label.toLowerCase()}`,
    text:
      `${String(questions.participantCount)} participants n’ont pas trouvé de réponse publiée ces 7 derniers jours` +
      (questions.others === 0
        ? '.'
        : questions.others === 1
          ? ', et un autre sujet est dans le même cas.'
          : `, et ${String(questions.others)} autres sujets sont dans le même cas.`),
    action: { label: 'Voir les questions', target: { screen: 'questions' } },
  };
}

const COURSE_INFO_LABELS: Readonly<Record<CourseInfoKey, string>> = {
  cutoffs: 'barrières horaires',
  aidStations: 'ravitaillements',
  equipment: 'matériel obligatoire',
};
const COURSE_INFO_KEYS = Object.keys(COURSE_INFO_LABELS) as CourseInfoKey[];

function joinList(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} et ${items[items.length - 1] ?? ''}`;
}

/**
 * Ce que le coureur ne trouvera pas dans son Plan. Un seul sujet pour toute
 * l'édition ; le geste ouvre la première épreuve concernée, là où ça se saisit.
 */
function courseItem(course: CourseGapsSummary): AttentionItem | null {
  const first = course.races.find((race) => race.missing.length > 0);
  if (first === undefined) return null;
  const several = course.races.length > 1;
  const parts = COURSE_INFO_KEYS.flatMap((key) => {
    const count = course.races.filter((race) => race.missing.includes(key)).length;
    if (count === 0) return [];
    return [
      several
        ? `${COURSE_INFO_LABELS[key]} (${String(count)} ${count > 1 ? 'épreuves' : 'épreuve'})`
        : COURSE_INFO_LABELS[key],
    ];
  });
  const text = `Il manque : ${joinList(parts)}. Vos coureurs ne les retrouvent pas dans leur Plan.`;
  const panel = first.missing.every((key) => key === 'equipment') ? 'materiel' : 'parcours';

  return {
    key: 'course',
    kind: 'todo',
    title: 'Complétez votre course',
    text,
    action: {
      label: several ? `Compléter ${first.name}` : 'Compléter la course',
      target: { screen: 'race', raceSlug: first.slug, panel },
    },
  };
}

/** Un dossard en double se corrige ; une invitation en échec se renvoie. */
function participantsItem(checks: ParticipantChecksSummary): AttentionItem | null {
  if (checks.bibConflicts > 0) {
    const one = checks.bibConflicts === 1;
    return {
      key: 'participants-check',
      kind: 'check',
      title: one
        ? 'Un participant à vérifier'
        : `${String(checks.bibConflicts)} participants à vérifier`,
      text:
        (one
          ? 'Son dossard est aussi attribué à un autre participant.'
          : 'Leur dossard est attribué deux fois.') +
        (checks.failedInvitations > 0
          ? ` Et ${checks.failedInvitations === 1 ? 'une invitation n’est pas partie' : `${String(checks.failedInvitations)} invitations ne sont pas parties`}.`
          : ''),
      action: { label: 'Vérifier', target: { screen: 'participants', panel: 'a-verifier' } },
    };
  }
  if (checks.failedInvitations > 0) {
    const one = checks.failedInvitations === 1;
    return {
      key: 'participants-check',
      kind: 'check',
      title: one
        ? 'Une invitation de participant n’est pas partie'
        : `${String(checks.failedInvitations)} invitations de participants ne sont pas parties`,
      text: 'L’adresse a pu être refusée. Corrigez-la, puis renvoyez l’invitation.',
      action: {
        label: 'Voir les participants',
        target: { screen: 'participants', panel: 'echec' },
      },
    };
  }
  return null;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

function editionItem(
  edition: NonNullable<EventSiteEditor['edition']>,
  today: string,
): AttentionItem {
  const label = `L’édition ${String(edition.year)}`;
  const days = daysBetween(today, edition.startDate);

  if (days < 0 && (edition.endDate ?? edition.startDate) < today) {
    return {
      key: 'edition',
      kind: 'know',
      title: `${label} est passée`,
      text: 'Le site continue de la montrer tant qu’aucune nouvelle édition n’est publiée.',
      action: null,
    };
  }

  const when =
    days <= 0 ? 'C’est aujourd’hui' : days === 1 ? 'C’est demain' : `Dans ${String(days)} jours`;
  return {
    key: 'edition',
    kind: 'know',
    title: `${label} approche`,
    text: `${when}.`,
    action: null,
  };
}

/** Pur : `today` est passé par l'appelant, en date civile (AGENTS §35). */
export function organizerAttention(
  editor: EventSiteEditor,
  invitations: TeamInvitationsSummary | null,
  today: string,
  review: InformationReviewSummary | null = null,
  community: CommunityModerationSummary | null = null,
  questions: UnansweredQuestionsSummary | null = null,
  course: CourseGapsSummary | null = null,
  participants: ParticipantChecksSummary | null = null,
): readonly AttentionItem[] {
  const { event, site, permissions, edition, blockers } = editor;
  if (event === null) return [];

  const items: AttentionItem[] = [];
  const isLive = site?.status === 'published' && blockers.length === 0;

  if (site?.status === 'suspended') {
    items.push({
      key: 'suspended',
      kind: 'check',
      title: 'Votre site est suspendu par PLUKA',
      text: 'Il ne répond plus. Contactez PLUKA pour en savoir plus.',
      action: null,
    });
  } else if (blockers[0] !== undefined) {
    items.push({
      key: 'blocker',
      kind: 'check',
      ...BLOCKER_TEXT[blockers[0]],
      action: null,
    });
  }

  // Ce que les coureurs liront passe avant l'habillage du site.
  const information = review === null || !permissions.canEdit ? null : informationItem(review);
  if (information !== null) items.push(information);

  // Ce que les participants écrivent entre eux : un signalement peut viser un propos
  // blessant ou une donnée personnelle, il passe aussi avant l'habillage du site.
  const reports = community === null ? null : communityItem(community);
  if (reports !== null) items.push(reports);

  // Ce que les coureurs cherchent sans le trouver : une information à publier.
  const unanswered = questions === null ? null : questionsItem(questions);
  if (unanswered !== null) items.push(unanswered);

  // Ce qui manque au Plan des coureurs passe avant l'habillage du site.
  const gaps = course === null || !permissions.canEdit ? null : courseItem(course);
  if (gaps !== null) items.push(gaps);

  const checks = participants === null ? null : participantsItem(participants);
  if (checks !== null) items.push(checks);

  const missing = eventSiteChecklist(editor).filter((item) => !item.done);
  if (permissions.canEdit && missing[0] !== undefined) {
    items.push({
      key: 'complete',
      kind: 'todo',
      title: 'Complétez votre site',
      text: `Il manque : ${missing.map((item) => item.label.toLowerCase()).join(', ')}.`,
      action: { label: 'Compléter le site', target: { screen: 'site', tab: missing[0].tab } },
    });
  }

  if (permissions.canPublish && !isLive && blockers.length === 0 && site?.status !== 'suspended') {
    items.push({
      key: 'publish',
      kind: 'todo',
      title: 'Votre site n’est pas en ligne',
      text: 'Son adresse ne répond pas encore : personne ne peut le voir.',
      action: { label: 'Ouvrir le site', target: { screen: 'site', tab: 'identite' } },
    });
  }

  if (invitations !== null && invitations.failed + invitations.expired > 0) {
    const count = invitations.failed + invitations.expired;
    items.push({
      key: 'invitations',
      kind: 'check',
      title:
        count === 1
          ? 'Une invitation n’a pas abouti'
          : `${String(count)} invitations n’ont pas abouti`,
      text: 'L’e-mail n’est pas parti, ou le lien a expiré. Renvoyez-la depuis l’équipe.',
      action: { label: 'Voir l’équipe', target: { screen: 'team' } },
    });
  }

  if (isLive) {
    items.push({
      key: 'live',
      kind: 'know',
      title: 'Votre site est en ligne',
      text: 'Coureurs et accompagnants y trouvent vos informations.',
      action: { label: 'Voir le site', target: { screen: 'live' } },
    });
  }

  if (edition !== null) items.push(editionItem(edition, today));

  return items
    .map((item, index) => ({ item, index }))
    .sort(
      (left, right) =>
        KIND_ORDER.indexOf(left.item.kind) - KIND_ORDER.indexOf(right.item.kind) ||
        left.index - right.index,
    )
    .map(({ item }) => item)
    .slice(0, MAX_ATTENTION_ITEMS);
}
