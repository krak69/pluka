'use server';

import {
  changeEditionStatus,
  changeEventStatus,
  changeRaceStatus,
  createEdition,
  importRaceGpx,
  setRaceWaypoints,
  setAidStationItems,
  createRace,
  getRaceAdministration,
  decideFactCandidate,
  DomainError,
  equipmentStructureIssue,
  listCandidatesForReview,
  reopenFactCandidate,
  publishFactCandidate,
  setEditionParticipantsIncluded,
  setEditionPartnerSales,
  setEditionReferralCodeActive,
  setRaceVisibility,
  updateRace,
  remindParticipantInvitations,
  liftEventSiteSuspension,
  suspendEventSite,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import {
  actionFailure,
  aidStationContext,
  courseContext,
  eventSiteAdministrationContext,
  factReviewContext,
  gpxImportContext,
  participantInvitationContext,
  referralCodeContext,
} from '@/lib/admin';
import { publicEnv } from '@/lib/env';
import {
  candidateCorrection,
  equipmentCandidateCorrection,
  createRaceCommand,
  file,
  localInstant,
  optionalNumber,
  raceWaypointsCommand,
  text,
} from '@/lib/form';
import { safeReturnTo } from '@/lib/return-to';
import { requireSession } from '@/lib/session';
import { createAuthClient } from '@/lib/supabase/auth';

/**
 * Mutations de l'administration.
 *
 * Toutes passent par un use case de `@pluka/domain`. Aucune ne construit de
 * requête : cette application ne connaît ni table, ni colonne, ni statut
 * autorisé — elle transmet une intention et un acteur.
 *
 * Conséquence directe : les autorisations de §4.1 ne sont pas réimplémentées
 * ici. `changeRaceStatus` sait seul qu'une annulation demande le rang `admin`
 * et qu'un `completed` est réservé à `pluka_admin`. Un écran qui se
 * tromperait de bouton obtiendrait un refus, pas un contournement.
 */

/**
 * Réponse d'une Server Action de formulaire.
 *
 * `fieldErrors` est indexé par le `name` de l'`Input` — c'est-à-dire par le
 * champ de la commande, puisque les deux portent le même nom. Un refus de
 * validation se lit donc contre le champ fautif, et non en une phrase unique
 * au bas de l'écran (06_DESIGN_SYSTEM §35).
 */
export interface ActionState {
  readonly error?: string;
  readonly fieldErrors?: Readonly<Record<string, string>>;
  /**
   * Compte rendu d'un enregistrement réussi qui reste sur l'écran. Sans lui,
   * un formulaire que React remet à zéro après l'action laisse croire que
   * rien n'est parti.
   */
  readonly done?: string;
}

export async function createEditionAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = courseContext(await requireSession('/'));
  const eventId = text(form, 'eventId');

  try {
    await createEdition(context, {
      eventId,
      year: optionalNumber(form, 'year'),
      slug: text(form, 'slug'),
      startDate: text(form, 'startDate'),
      endDate: text(form, 'endDate') ?? null,
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/evenements/${eventId}`);
  redirect(`/evenements/${eventId}`);
}

export async function createRaceAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = courseContext(await requireSession('/'));
  const eventId = text(form, 'eventId');

  try {
    await createRace(context, createRaceCommand(form));
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/evenements/${eventId}`);
  redirect(`/evenements/${eventId}`);
}

export async function updateRaceAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = courseContext(await requireSession('/'));
  const raceId = text(form, 'raceId');

  try {
    await updateRace(context, {
      raceId,
      name: text(form, 'name'),
      distanceKm: optionalNumber(form, 'distanceKm'),
      elevationGainM: optionalNumber(form, 'elevationGainM'),
      elevationLossM: optionalNumber(form, 'elevationLossM'),
      // Saisis en date et heure locales, dans le fuseau du formulaire.
      startDatetime: localInstant(form, 'start'),
      cutoffDatetime: localInstant(form, 'cutoff') ?? null,
      timezone: text(form, 'timezone'),
      startLocationName: text(form, 'startLocationName') ?? null,
      finishLocationName: text(form, 'finishLocationName') ?? null,
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/courses/${raceId}`);
  return {};
}

/**
 * Transition de statut — §4.1.
 *
 * L'action ne vérifie rien elle-même : elle nomme la cible et laisse
 * `changeRaceStatus` refuser une transition illégale (`invalid_state`) ou une
 * autorité insuffisante (`forbidden`).
 */
export async function changeRaceStatusAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = courseContext(await requireSession('/'));
  const raceId = text(form, 'raceId');

  try {
    await changeRaceStatus(context, { raceId, status: text(form, 'status') });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/courses/${raceId}`);
  // La fiche événement dit ce qui est visible : elle suit.
  revalidatePath('/evenements/[eventId]', 'page');
  return {};
}

/**
 * Visibilité d'une épreuve — 03_PRIVACY_RLS §17. `setRaceVisibility` relit
 * l'autorité (éditeur de l'organisation, ou `pluka_admin`) ; la policy
 * UPDATE de `races` la revérifie.
 */
export async function setRaceVisibilityAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = courseContext(await requireSession('/'));
  const raceId = text(form, 'raceId');

  try {
    await setRaceVisibility(context, { raceId, visibility: text(form, 'visibility') });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/courses/${raceId}`);
  revalidatePath('/evenements/[eventId]', 'page');
  return {};
}

/**
 * Transitions d'un Event et d'une Edition — §4.1.
 *
 * Mêmes principes que `changeRaceStatusAction` : l'action nomme la cible et
 * laisse le use case refuser une transition illégale (`invalid_state`) ou une
 * autorité insuffisante (`forbidden`). Elle ne relit aucun rôle et ne connaît
 * aucune table de transitions.
 *
 * `revalidatePath` vise l'écran de l'événement dans les deux cas : c'est là
 * que le statut de l'un et de l'autre s'affiche. Le chemin est construit à
 * partir de l'objet rendu par le use case, jamais d'un champ du formulaire —
 * l'édition connaît son événement, et le demander au navigateur ferait
 * dépendre le rafraîchissement d'une valeur qu'il peut réécrire.
 */
export async function changeEventStatusAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = courseContext(await requireSession('/'));

  try {
    const event = await changeEventStatus(context, {
      eventId: text(form, 'eventId'),
      status: text(form, 'status'),
    });

    revalidatePath(`/evenements/${event.id}`);
  } catch (error) {
    return actionFailure(error);
  }

  // La liste des événements affiche aussi leur statut.
  revalidatePath('/evenements');
  return {};
}

/** L'accès inclus des participants d'une édition — contractuel, réservé à PLUKA (0069). */
export async function setEditionParticipantsIncludedAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const session = await requireSession('/');

  try {
    await setEditionParticipantsIncluded(participantInvitationContext(session), {
      editionId: text(form, 'editionId'),
      included: text(form, 'included') === 'true',
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/evenements/${text(form, 'eventId')}`);
  return {};
}

/**
 * Relancer les invités sans réponse d'une édition (0156) — l'organisation le
 * peut, l'équipe PLUKA aussi. La base choisit qui et l'inscrit au journal.
 */
export async function remindParticipantInvitationsAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const session = await requireSession('/');

  try {
    await remindParticipantInvitations(participantInvitationContext(session), {
      editionId: text(form, 'editionId'),
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/evenements/${text(form, 'eventId')}/participants`);
  return {};
}

/** Canal A (0087) : couper ou rouvrir le lien d'une édition. */
export async function setEditionReferralCodeActiveAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const session = await requireSession('/');

  try {
    await setEditionReferralCodeActive(referralCodeContext(session), {
      editionId: text(form, 'editionId'),
      active: text(form, 'active') === 'true',
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath('/evenements/' + text(form, 'eventId'));
  return {};
}

/** Canal B (0086) : la base refuse l'ouverture si l'accès est inclus sur l'édition. */
export async function setEditionPartnerSalesAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const session = await requireSession('/');

  try {
    await setEditionPartnerSales(participantInvitationContext(session), {
      editionId: text(form, 'editionId'),
      enabled: text(form, 'enabled') === 'true',
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/evenements/${text(form, 'eventId')}`);
  return {};
}

export async function changeEditionStatusAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = courseContext(await requireSession('/'));

  try {
    const edition = await changeEditionStatus(context, {
      editionId: text(form, 'editionId'),
      status: text(form, 'status'),
    });

    revalidatePath(`/evenements/${edition.eventId}`);
  } catch (error) {
    return actionFailure(error);
  }

  return {};
}

/**
 * Import d'un GPX — 01_ARCHITECTURE §15, PLAN_ENGINE §8.
 *
 * L'action ne fait que trois choses : lire le fichier, en calculer
 * l'empreinte, et passer l'intention au use case. Elle ne dépose rien
 * elle-même, n'enfile aucun job et ne teste aucun rôle — `importRaceGpx`
 * relit l'autorité en base, et la policy du bucket la revérifie.
 *
 * L'empreinte est calculée ici parce qu'elle porte sur le contenu transmis :
 * c'est elle qui rend le dépôt idempotent (§22.1), et la faire déclarer par le
 * navigateur reviendrait à croire ce qu'il annonce du fichier qu'il envoie.
 */
export async function importRaceGpxAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = gpxImportContext(await requireSession('/'));
  const raceId = text(form, 'raceId');
  const upload = file(form, 'gpx');

  try {
    const content = upload === undefined ? undefined : await upload.text();

    await importRaceGpx(context, {
      raceId,
      fileName: upload?.name,
      content,
      contentHash: content === undefined ? undefined : await sha256Hex(content),
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/courses/${raceId}`);
  return {};
}

/**
 * Réécriture du référentiel de parcours — PLAN_ENGINE §7, §8.1.
 *
 * L'action ne fait que lire les champs répétés et transmettre. Elle ne teste
 * ni l'ordre, ni la croissance des kilomètres, ni la présence d'un départ :
 * `setRaceWaypoints` les vérifie, et la base réécrit la chaîne et enfile la
 * relance du prétraitement dans la même transaction.
 */
export async function setRaceWaypointsAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = courseContext(await requireSession('/'));
  const raceId = text(form, 'raceId');

  try {
    // Le fuseau qui fait foi est celui de l'épreuve en base, pas une valeur
    // postée : les barrières se saisissent à l'heure de sa ligne de départ.
    const { race } = await getRaceAdministration(context, { raceId });
    await setRaceWaypoints(context, raceWaypointsCommand(form, race.timezone));
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/courses/${raceId}`);
  return { done: 'Parcours enregistré. Le prétraitement est relancé avec ces points.' };
}

/** Empreinte SHA-256 du contenu, en hexadécimal minuscule — la forme qu'attend le schéma. */
async function sha256Hex(content: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(content));

  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function signOutAction(): Promise<void> {
  const auth = await createAuthClient();
  await auth.auth.signOut();

  redirect('/connexion?etat=deconnecte');
}

/** Demande de lien de connexion. Même formulation que l'adresse existe ou non. */
export async function requestSignInLinkAction(form: FormData): Promise<void> {
  const email = text(form, 'email');
  if (email === undefined) redirect('/connexion?etat=email-invalide');

  const returnTo = safeReturnTo(text(form, 'returnTo'));
  const auth = await createAuthClient();

  const { error } = await auth.auth.signInWithOtp({
    email,
    options: {
      emailRedirectTo: `${publicEnv().NEXT_PUBLIC_ADMIN_URL}/auth/callback?returnTo=${encodeURIComponent(returnTo)}`,
    },
  });

  if (error !== null) {
    console.error('auth.signInWithOtp a échoué', { code: error.code, status: error.status });
    redirect('/connexion?etat=envoi-impossible');
  }

  redirect(`/connexion?etat=lien-envoye&returnTo=${encodeURIComponent(returnTo)}`);
}

/**
 * Décisions de revue — SOURCES_EXTRACTION §31.
 *
 * Les trois actions passent par un use case de publication. Aucune ne teste
 * un rôle : §32 — « seule une organisation autorisée peut conférer le niveau
 * Officielle » — est appliqué par `publishFactCandidate` et réappliqué par la
 * base. Un écran qui proposerait le mauvais bouton obtient un refus lisible,
 * jamais un contournement.
 *
 * Le niveau de confiance vient du formulaire parce que c'est une décision du
 * réviseur, pas une déduction de l'écran. Ce qu'il a le droit de conférer,
 * c'est le domaine qui le sait.
 */
function trustLevel(form: FormData): 'official' | 'pluka_validated' | undefined {
  const value = text(form, 'trustLevel');

  // Le champ n'est pas validé ici : `publishFactCandidate` a un schéma strict,
  // et lui laisser refuser évite une seconde liste de valeurs autorisées qui
  // divergerait de la première.
  return value as 'official' | 'pluka_validated' | undefined;
}

export async function publishCandidateAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = factReviewContext(await requireSession('/'));
  const raceId = text(form, 'raceId') ?? '';

  try {
    await publishFactCandidate(context, {
      candidateId: text(form, 'candidateId') ?? '',
      trustLevel: trustLevel(form),
      // Corriger avant de publier reste une correction : §31 la fait auditer,
      // et c'est la base qui en tire `edit_and_publish`. Elle n'est transmise
      // que si quelque chose a changé, et alors en entier — la base remet à
      // vide ce qu'une correction ne nomme pas.
      ...(form.get('kind') === 'equipment'
        ? equipmentCandidateCorrection(form)
        : candidateCorrection(form)),
      note: text(form, 'note') ?? null,
      // §38 : publier par-dessus une valeur contradictoire demande de le dire.
      // La case est décochée par défaut ; sans elle, le domaine refuse.
      resolveConflict: form.get('resolveConflict') === 'on',
    });
  } catch (error) {
    // §32 : le refus d'un niveau « Officielle » se dit tel quel — c'est une
    // règle du métier, pas un droit manquant sur la console. Le message
    // générique « action non autorisée » laissait croire l'inverse.
    if (
      error instanceof DomainError &&
      error.code === 'forbidden' &&
      error.details['reason'] === 'OFFICIAL_AUTHORIZATION_REQUIRED'
    ) {
      return {
        error:
          'Le niveau « Officielle » est réservé à un éditeur de l’organisation de cette course. En tant qu’admin PLUKA, publie en « Validée PLUKA ».',
      };
    }
    return actionFailure(error);
  }

  revalidatePath(`/courses/${raceId}/revue`);
  return {};
}

/** Ce qu'une décision groupée a fait, proposition par proposition. */
export interface BulkReviewState {
  readonly error?: string;
  readonly done?: string;
  readonly failures?: readonly { readonly candidateId: string; readonly message: string }[];
}

const BULK_OPERATIONS = ['publish', 'publish_replace', 'reject', 'mark_duplicate'] as const;
type BulkOperation = (typeof BULK_OPERATIONS)[number];

function bulkFailureMessage(error: unknown): string {
  if (error instanceof DomainError) {
    if (
      error.code === 'forbidden' &&
      error.details['reason'] === 'OFFICIAL_AUTHORIZATION_REQUIRED'
    ) {
      return '« Officielle » est réservé à un éditeur de l’organisation : publie en « Validée PLUKA ».';
    }
    // §38 : une contradiction ne se publie que si le remplacement est confirmé.
    if (error.code === 'conflict') {
      return 'Contredit la valeur publiée : non publiée, confirme le remplacement pour la publier.';
    }
  }
  return actionFailure(error).error ?? 'Action impossible.';
}

/**
 * Décisions groupées de la revue — §31, appliquées proposition par
 * proposition.
 *
 * Chaque proposition passe par le même use case qu'à l'unité : même autorité
 * relue, même journal, une version par publication. Une proposition refusée
 * n'empêche pas les autres ; le compte rendu dit lesquelles et pourquoi.
 * Publier sans confirmation laisse les contradictions de côté (§38) :
 * `publish_replace` est la confirmation explicite.
 */
export async function bulkReviewAction(
  _previous: BulkReviewState,
  form: FormData,
): Promise<BulkReviewState> {
  const context = factReviewContext(await requireSession('/'));
  const raceId = text(form, 'raceId') ?? '';
  const operation = text(form, 'operation') as BulkOperation | undefined;
  const candidateIds = [
    ...new Set(
      form.getAll('candidateId').filter((value): value is string => typeof value === 'string'),
    ),
  ].slice(0, 100);

  if (candidateIds.length === 0) return { error: 'Coche au moins une proposition.' };
  if (operation === undefined || !BULK_OPERATIONS.includes(operation)) {
    return { error: 'Action inconnue.' };
  }

  const note = text(form, 'note') ?? null;
  const failures: { candidateId: string; message: string }[] = [];
  const publishing = operation === 'publish' || operation === 'publish_replace';

  // §82 : un matériel ne se publie qu'avec son exigence, et la publication
  // groupée ne la choisit pas. La base le refuserait (0046) ; on le dit avant,
  // avec le geste qui débloque, plutôt qu'une erreur inattendue.
  const incompleteEquipment = new Map<string, string>();
  if (publishing) {
    try {
      const queue = await listCandidatesForReview(context, { raceId, limit: 100 });
      for (const candidate of queue) {
        if (candidate.category !== 'equipment') continue;
        const issue = equipmentStructureIssue(candidate.valueJson ?? {});
        if (issue === null) continue;
        incompleteEquipment.set(
          candidate.candidateId,
          issue['requirement'] === 'choisis une exigence'
            ? 'Matériel sans exigence : ouvre la ligne, choisis Obligatoire, Conditionnel ou Recommandé, puis publie-la seule.'
            : `Matériel incomplet : ouvre la ligne et corrige-le avant de le publier (${Object.values(issue).join(', ')}).`,
        );
      }
    } catch {
      // Sans la file, chaque publication garde sa propre garde : la base refusera.
    }
  }

  for (const candidateId of candidateIds) {
    const incomplete = incompleteEquipment.get(candidateId);
    if (incomplete !== undefined) {
      failures.push({ candidateId, message: incomplete });
      continue;
    }
    try {
      if (publishing) {
        await publishFactCandidate(context, {
          candidateId,
          trustLevel: trustLevel(form),
          note,
          resolveConflict: operation === 'publish_replace',
        });
      } else {
        await decideFactCandidate(context, { candidateId, decision: operation, note });
      }
    } catch (error) {
      failures.push({ candidateId, message: bulkFailureMessage(error) });
    }
  }

  revalidatePath(`/courses/${raceId}/revue`);

  const succeeded = candidateIds.length - failures.length;
  const verb =
    operation === 'reject'
      ? ['supprimée', 'supprimées']
      : operation === 'mark_duplicate'
        ? ['marquée doublon', 'marquées doublon']
        : ['publiée', 'publiées'];

  return {
    done:
      succeeded === 0
        ? 'Aucune proposition traitée.'
        : `${succeeded} proposition${succeeded > 1 ? 's' : ''} ${verb[succeeded > 1 ? 1 : 0]}.`,
    failures,
  };
}

/**
 * Remettre en revue une proposition écartée par erreur — 0170. Rien n'est
 * publié : elle revient dans la liste, en contradiction si elle contredit la
 * valeur publiée du moment.
 */
export async function reopenCandidateAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = factReviewContext(await requireSession('/'));
  const raceId = text(form, 'raceId') ?? '';

  let status: string;
  try {
    status = await reopenFactCandidate(context, {
      candidateId: text(form, 'candidateId') ?? '',
      note: text(form, 'note') ?? null,
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/courses/${raceId}/revue`);
  return {
    done:
      status === 'conflict'
        ? 'Remise en revue : elle contredit la valeur publiée, confirme le remplacement pour la publier.'
        : 'Remise en revue : elle est de retour dans la liste.',
  };
}

export async function decideCandidateAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = factReviewContext(await requireSession('/'));
  const raceId = text(form, 'raceId') ?? '';

  try {
    await decideFactCandidate(context, {
      candidateId: text(form, 'candidateId') ?? '',
      decision: text(form, 'decision'),
      note: text(form, 'note') ?? null,
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/courses/${raceId}/revue`);
  return {};
}

/**
 * Ce que propose un ravitaillement, d'après les sources officielles —
 * NUTRITION_ENGINE §32, 0110. Les genres cochés, et le reste en clair.
 */
export async function saveAidStationAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const raceId = text(form, 'raceId');
  try {
    await setAidStationItems(aidStationContext(await requireSession(`/courses/${raceId}`)), {
      raceId,
      waypointId: text(form, 'waypointId'),
      kinds: form.getAll('kind').filter((value): value is string => typeof value === 'string'),
      others: (text(form, 'others') ?? '')
        .split(/[,\n]/u)
        .map((label) => label.trim())
        .filter((label) => label !== ''),
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/courses/${raceId}`);
  return { done: 'Ravitaillement enregistré.' };
}

/** Suspendre le site d'un événement : admin PLUKA seul (0049). */
export async function suspendEventSiteAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const session = await requireSession('/');
  const eventId = text(form, 'eventId');

  try {
    await suspendEventSite(eventSiteAdministrationContext(session), { eventId });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath('/evenements/' + eventId);
  return {};
}

/** Lever la suspension : le site revient en brouillon, l'organisation le remet en ligne. */
export async function liftEventSiteSuspensionAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const session = await requireSession('/');
  const eventId = text(form, 'eventId');

  try {
    await liftEventSiteSuspension(eventSiteAdministrationContext(session), { eventId });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath('/evenements/' + eventId);
  return {};
}
