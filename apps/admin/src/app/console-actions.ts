'use server';

import {
  archiveNutritionProduct,
  changeEventOrganization,
  createOrganization,
  deleteDraftEvent,
  deleteOrganization,
  dismissReport,
  getAdminOrganization,
  hideReportedContent,
  updateOrganization,
  retryAdminJob,
  deleteRaceIntelligenceBacktest,
  runRaceIntelligenceBacktest,
  setRaceIntelligencePilot,
  validateNutritionProduct,
} from '@pluka/domain';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import type { ActionState } from '@/app/actions';
import {
  actionFailure,
  adminActionsContext,
  adminConsoleContext,
  raceIntelligenceContext,
} from '@/lib/admin';
import {
  checked,
  createOrganizationCommand,
  file,
  text,
  updateOrganizationCommand,
} from '@/lib/form';
import { requireSession } from '@/lib/session';

/**
 * Écritures de la console d'administration — migration 0029.
 *
 * Même contrat que `actions.ts` : chaque action transmet une intention et un
 * acteur à un use case de `@pluka/domain`, et ne décide rien. La garde
 * `pluka_admin`, la transition autorisée et la ligne de journal sont dans la
 * fonction SQL ; la confirmation des gestes destructeurs est revérifiée par le
 * schéma du domaine.
 *
 * Un refus revient en `ActionState.error`, que le formulaire affiche à côté de
 * son bouton. Aucun bouton n'est masqué selon le rôle : c'est la base qui
 * répond, et l'écran qui le dit.
 *
 * Un succès redirige vers l'écran, avec `?fait=` : le geste change le statut
 * de la ligne, donc la fait sortir de la file ou perdre son bouton — un
 * compte rendu porté par le formulaire disparaîtrait avec elle. L'écran
 * l'annonce en tête (`lib/console-notice.ts`).
 */

/**
 * Masquer le contenu signalé.
 *
 * Le succès quitte le détail pour la file : recharger le détail relirait le
 * contenu et l'identité des personnes, donc écrirait une seconde lecture
 * auditée que personne n'a demandée.
 */
export async function hideReportedContentAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const reportId = text(form, 'reportId') ?? '';
  const context = adminActionsContext(await requireSession(`/signalements/${reportId}`));

  let closed: number;

  try {
    ({ closedReports: closed } = await hideReportedContent(context, {
      reportId,
      confirmed: checked(form, 'confirmed'),
    }));
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath('/signalements');
  revalidatePath('/');
  redirect(`/signalements?fait=masque&n=${closed}`);
}

/** Classer sans suite — même retour vers la file, pour la même raison. */
export async function dismissReportAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const reportId = text(form, 'reportId') ?? '';
  const context = adminActionsContext(await requireSession(`/signalements/${reportId}`));

  try {
    await dismissReport(context, { reportId });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath('/signalements');
  revalidatePath('/');
  redirect('/signalements?fait=classe');
}

export async function retryJobAction(_previous: ActionState, form: FormData): Promise<ActionState> {
  const context = adminActionsContext(await requireSession('/traitements'));

  let retry: number;

  try {
    ({ retry } = await retryAdminJob(context, { jobId: text(form, 'jobId') ?? '' }));
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath('/traitements');
  revalidatePath('/');
  redirect(`/traitements?fait=relance&n=${retry}`);
}

/**
 * Les deux onglets de la Banque portent des gestes : le retour se fait sur
 * celui d'où le geste est parti. Une liste fermée, pas une URL libre.
 */
const PRODUCT_TABS = {
  catalogue: '/produits/catalogue',
  'a-verifier': '/produits/a-verifier',
  archives: '/produits/archives',
  tous: '/produits/tous',
} as const;

function productTab(form: FormData): string {
  const from = text(form, 'from');
  return from !== undefined && from in PRODUCT_TABS
    ? PRODUCT_TABS[from as keyof typeof PRODUCT_TABS]
    : PRODUCT_TABS.catalogue;
}

export async function validateNutritionProductAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const tab = productTab(form);
  const context = adminActionsContext(await requireSession(tab));

  try {
    await validateNutritionProduct(context, { productId: text(form, 'productId') ?? '' });
  } catch (error) {
    return actionFailure(error);
  }

  revalidateProducts();
  redirect(`${tab}?fait=valide`);
}

/** Refuser une proposition ou retirer une fiche du catalogue : les deux archivent. */
export async function archiveNutritionProductAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const tab = productTab(form);
  const context = adminActionsContext(await requireSession(tab));

  try {
    await archiveNutritionProduct(context, {
      productId: text(form, 'productId') ?? '',
      confirmed: checked(form, 'confirmed'),
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidateProducts();
  redirect(`${tab}?fait=archive`);
}

function revalidateProducts(): void {
  for (const tab of Object.values(PRODUCT_TABS)) revalidatePath(tab);
  revalidatePath('/');
}

/**
 * Créer une organisation — migration 0030.
 *
 * Le succès revient à la liste, où la nouvelle organisation apparaît : le
 * formulaire n'a plus rien à afficher une fois la ligne créée.
 */
export async function createOrganizationAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const context = adminActionsContext(await requireSession('/organisations/nouvelle'));

  try {
    await createOrganization(context, createOrganizationCommand(form));
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath('/organisations');
  revalidatePath('/evenements/nouveau');
  revalidatePath('/');
  redirect('/organisations?fait=organisation');
}

/**
 * Éditer une organisation — migration 0031.
 *
 * Retour à la liste, qui porte les champs modifiés. Une saisie identique n'est
 * pas une erreur : la base n'écrit rien, et l'écran le dit.
 */
export async function updateOrganizationAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const organizationId = text(form, 'organizationId') ?? '';
  const context = adminActionsContext(await requireSession(`/organisations/${organizationId}`));

  let changedFields: number;

  try {
    ({ changedFields } = await updateOrganization(context, updateOrganizationCommand(form)));
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath('/organisations');
  revalidatePath(`/organisations/${organizationId}`);
  revalidatePath('/evenements/nouveau');
  revalidatePath('/evenements');
  revalidatePath('/');
  redirect(
    changedFields === 0
      ? '/organisations?fait=organisation-inchangee'
      : '/organisations?fait=organisation-modifiee',
  );
}

/**
 * Suspendre ou réactiver une organisation depuis sa fiche — 0143 ; décision
 * du 2026-12-08 (le statut ne se trouvait que replié sous « Modifier »).
 *
 * La fiche est relue au moment du geste, et seul le statut change : un nom ou
 * un contact modifié entre-temps par un autre administrateur n'est pas écrasé.
 * Le domaine et la base revérifient le rôle (0031).
 */
export async function setOrganizationSuspendedAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const organizationId = text(form, 'organizationId') ?? '';
  const suspended = text(form, 'suspended') === 'true';
  const session = await requireSession(`/organisations/${organizationId}`);

  try {
    const current = await getAdminOrganization(adminConsoleContext(session), { organizationId });
    await updateOrganization(adminActionsContext(session), {
      organizationId,
      name: current.name,
      contactEmail: current.contactEmail,
      websiteUrl: current.websiteUrl,
      status: suspended ? 'suspended' : 'active',
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath('/organisations');
  revalidatePath(`/organisations/${organizationId}`);
  redirect(
    `/organisations/${organizationId}?fait=${suspended ? 'organisation-suspendue' : 'organisation-reactivee'}`,
  );
}

/**
 * Activer ou retirer une organisation pilote de Race Intelligence bêta — 0132.
 * L'activation demande le calcul des courses à venir.
 */
export async function setRaceIntelligencePilotAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const organizationId = text(form, 'organizationId') ?? '';
  const enabled = text(form, 'enabled') === 'true';
  const context = raceIntelligenceContext(await requireSession(`/organisations/${organizationId}`));

  try {
    await setRaceIntelligencePilot(context, { organizationId, enabled });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/organisations/${organizationId}`);
  redirect(`/organisations/${organizationId}?fait=${enabled ? 'pilote-active' : 'pilote-retire'}`);
}

/**
 * Backtest pilote de Race Intelligence — RI17, migration 0137.
 *
 * Le fichier est lu ici, transmis en texte, puis oublié : le domaine n'en
 * garde que les passages agrégés et les mesures. La confirmation des droits
 * d'usage est revérifiée par le domaine et par la base.
 */
export async function runRaceIntelligenceBacktestAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const raceId = text(form, 'raceId') ?? '';
  const context = raceIntelligenceContext(await requireSession(`/courses/${raceId}/backtest`));
  const upload = file(form, 'passages');

  try {
    await runRaceIntelligenceBacktest(context, {
      raceId,
      csv: upload === undefined ? '' : await upload.text(),
      sourceLabel: text(form, 'sourceLabel') ?? '',
      rightsConfirmed: checked(form, 'rightsConfirmed'),
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/courses/${raceId}/backtest`);
  redirect(`/courses/${raceId}/backtest?fait=backtest-enregistre`);
}

export async function deleteRaceIntelligenceBacktestAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const raceId = text(form, 'raceId') ?? '';
  const context = raceIntelligenceContext(await requireSession(`/courses/${raceId}/backtest`));

  try {
    await deleteRaceIntelligenceBacktest(context, {
      backtestId: text(form, 'backtestId') ?? '',
      confirmed: checked(form, 'confirmed'),
    });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/courses/${raceId}/backtest`);
  redirect(`/courses/${raceId}/backtest?fait=backtest-retire`);
}

/**
 * Supprimer une organisation vide — migration 0032.
 *
 * Le succès quitte la fiche, qui n'existe plus, pour la liste.
 */
export async function deleteOrganizationAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const organizationId = text(form, 'organizationId') ?? '';
  const context = adminActionsContext(await requireSession(`/organisations/${organizationId}`));

  try {
    await deleteOrganization(context, { organizationId, confirmed: checked(form, 'confirmed') });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath('/organisations');
  revalidatePath('/evenements/nouveau');
  revalidatePath('/');
  redirect('/organisations?fait=organisation-supprimee');
}

/**
 * Efface un événement en brouillon — migration 0173. La fonction SQL refuse
 * tout ce qui n'est pas un brouillon jamais publié, maintenu par PLUKA et sans
 * donnée de coureur ni d'organisateur.
 */
export async function deleteDraftEventAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const eventId = text(form, 'eventId') ?? '';
  const context = adminActionsContext(await requireSession(`/evenements/${eventId}`));

  try {
    await deleteDraftEvent(context, { eventId, confirmed: checked(form, 'confirmed') });
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath('/evenements');
  revalidatePath('/evenements/demandes');
  revalidatePath('/');
  redirect('/evenements?fait=brouillon-supprime');
}

/**
 * Change l'organisation qui gère un événement — migration 0044, super-admin
 * seul. Le menu poste une chaîne vide pour « aucune organisation » : elle
 * devient `null`, et l'événement est détaché.
 */
export async function changeEventOrganizationAction(
  _previous: ActionState,
  form: FormData,
): Promise<ActionState> {
  const eventId = text(form, 'eventId') ?? '';
  const context = adminActionsContext(await requireSession(`/evenements/${eventId}`));

  let changed: boolean;
  try {
    ({ changed } = await changeEventOrganization(context, {
      eventId,
      organizationId: text(form, 'organizationId') ?? null,
      confirmed: checked(form, 'confirmed'),
    }));
  } catch (error) {
    return actionFailure(error);
  }

  revalidatePath(`/evenements/${eventId}`);
  revalidatePath('/evenements');
  revalidatePath('/organisations');
  redirect(
    `/evenements/${eventId}?fait=${changed ? 'organisation-evenement' : 'organisation-evenement-inchangee'}`,
  );
}
