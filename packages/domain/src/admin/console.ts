import { z } from 'zod';

import type {
  AdminAuditEntryRecord,
  AdminConsoleRepositories,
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
  AdminReportDetailRecord,
  AdminReportRecord,
  AdminSourceRecord,
  AdminUserDetailRecord,
  AdminUserParticipationRecord,
  AdminUserRecord,
} from '@pluka/db';

import type { Actor } from '../authorization/organization-role.js';
import { earlyBirdWindow, isEarlyBirdEligible } from '../billing/early-bird.js';
import { notFoundError, parseCommand } from '../errors.js';

/**
 * Console d'administration — 03_PRIVACY_RLS.md §8, §104 · migration 0028.
 *
 * Onze lectures, onze écrans. Chacune passe par une fonction SQL
 * `security definer` qui contourne la RLS et **porte elle-même sa condition
 * d'accès** : ces use cases ne réappliquent donc pas `assertPlatformAdmin`.
 *
 * Ce n'est pas un relâchement, c'est le motif déjà posé par
 * `listCandidatesForReview` : quand l'autorisation vit dans la fonction, la
 * dédoubler dans le domaine ajoute un aller-retour sans ajouter de garantie —
 * et fait croire, à tort, que retirer l'une des deux serait sans effet. Un
 * non-admin reçoit `42501`, que `mapPostgrestError` traduit en refus.
 *
 * Ce que ces use cases apportent en revanche : la validation des entrées à la
 * frontière (01_ARCHITECTURE §32), et le fait que l'application ne connaisse
 * ni le nom d'une fonction SQL ni celui d'une table.
 *
 * LECTURE SEULE
 *
 * Aucune écriture ici. Les actions d'administration — relancer un traitement,
 * modérer un signalement, valider ou archiver un produit — vivent dans
 * `actions.ts` (migration 0029), branchées sur `private.record_audit`.
 */

export interface AdminConsoleContext {
  readonly repositories: AdminConsoleRepositories;
  /**
   * L'acteur n'est pas consulté par ces use cases.
   *
   * Il figure dans le contexte parce que toutes les fonctions SQL le lisent
   * elles-mêmes depuis le jeton — `auth.uid()` — et qu'un contexte
   * d'administration sans acteur laisserait croire à une lecture anonyme.
   */
  readonly actor: Actor;
}

const limit = z.number().int().min(1).max(500);
const uuid = z.string().uuid();

export const listAdminOrganizationsQuerySchema = z.object({ limit: limit.default(100) }).strict();

export const listAdminSourcesQuerySchema = z.object({ limit: limit.default(100) }).strict();

export const listAdminNutritionProductsQuerySchema = z
  .object({
    status: z.enum(['draft', 'validated', 'archived']).nullable().default(null),
    limit: limit.default(200),
  })
  .strict();

export const listAdminReportsQuerySchema = z.object({ limit: limit.default(100) }).strict();

export const getAdminReportQuerySchema = z.object({ reportId: uuid }).strict();

export const searchAdminUsersQuerySchema = z
  .object({
    /** Vide ou absent : les plus récents, sans filtre. */
    query: z.string().trim().max(200).nullable().default(null),
    limit: limit.default(50),
  })
  .strict();

export const getAdminOrganizationQuerySchema = z.object({ organizationId: uuid }).strict();

export const getAdminUserQuerySchema = z.object({ userId: uuid }).strict();

export const listAdminJobsQuerySchema = z.object({ limit: limit.default(100) }).strict();

export const listAdminAuditQuerySchema = z
  .object({
    limit: limit.default(200),
    offset: z.number().int().min(0).max(1_000_000).default(0),
    /** Préfixes de code d'action (`fact`, `user`…) ; vide ou absent : tout le journal. */
    families: z
      .array(z.string().regex(/^[a-z_]{1,40}$/))
      .max(20)
      .nullable()
      .default(null),
  })
  .strict();

export const listAdminFactCandidatesQuerySchema = z.object({ limit: limit.default(100) }).strict();

/**
 * Mesure d'usage de la bêta (0163) : combien de testeurs ont franchi chaque
 * étape, et combien sont actifs par semaine. Des agrégats, sans lecture
 * nominative (03 §104) ; la fonction SQL réserve la lecture à PLUKA admin.
 */
export async function getAdminBetaUsage(
  context: AdminConsoleContext,
  input: unknown = {},
): Promise<AdminBetaUsageRecord> {
  const query = parseCommand(
    z.object({ weeks: z.number().int().min(1).max(26).default(8) }).strict(),
    input,
    'getAdminBetaUsage',
  );
  return context.repositories.adminConsole.betaUsage(query.weeks);
}

/**
 * Testeurs bêta, un par ligne (0163) : étapes franchies et dernière activité,
 * pour suivre et aider un testeur. Lecture nominative : la fonction SQL la
 * journalise et la réserve à PLUKA admin (03 §104).
 */
export async function listAdminBetaTesters(
  context: AdminConsoleContext,
): Promise<readonly AdminBetaTesterRecord[]> {
  return context.repositories.adminConsole.listBetaTesters();
}

/**
 * Parcours d'un testeur bêta, étape par étape (0163) : dates et nombre de
 * fois, rien de la préparation. Vide pour un compte hors bêta. Auditée ;
 * PLUKA admin et support, qui aide les testeurs.
 */
export async function getAdminUserBetaUsage(
  context: AdminConsoleContext,
  input: unknown,
): Promise<readonly AdminUserBetaUsageStepRecord[]> {
  const query = parseCommand(getAdminUserQuerySchema, input, 'getAdminUserBetaUsage');
  return context.repositories.adminConsole.getUserBetaUsage(query.userId);
}

/**
 * Tableau de bord (0164) : la marche de la plateforme, semaine par semaine.
 * Des totaux, non journalisés, lus aussi par le support. `now` est passé :
 * le domaine ne lit pas l'horloge (AGENTS §35).
 */
export async function getAdminPlatformTrends(
  context: AdminConsoleContext,
  input: unknown,
  now: string,
): Promise<{
  readonly weeks: readonly AdminPlatformWeekRecord[];
  readonly audience: AdminPlatformAudienceRecord;
}> {
  const query = parseCommand(
    z.object({ weeks: z.number().int().min(1).max(26).default(12) }).strict(),
    input,
    'getAdminPlatformTrends',
  );
  const [weeks, audience] = await Promise.all([
    context.repositories.adminConsole.platformWeeks(query.weeks, now),
    context.repositories.adminConsole.platformAudience(now),
  ]);
  return { weeks, audience };
}

/** Tableau de bord (0164) : les éditions qui partent dans les `days` jours. */
export async function listAdminUpcomingEditions(
  context: AdminConsoleContext,
  input: unknown,
  today: string,
): Promise<readonly AdminUpcomingEditionRecord[]> {
  const query = parseCommand(
    z.object({ days: z.number().int().min(1).max(366).default(90) }).strict(),
    input,
    'listAdminUpcomingEditions',
  );
  return context.repositories.adminConsole.upcomingEditions(query.days, today);
}

/** Cardinalités de la vue d'ensemble — aucune donnée personnelle, aucun audit. */
export async function getAdminPlatformCounters(
  context: AdminConsoleContext,
): Promise<AdminPlatformCountersRecord> {
  return context.repositories.adminConsole.platformCounters();
}

/** Organisations, tous statuts — `organizations__select__active` n'ouvre que les actives. */
export async function listAdminOrganizations(
  context: AdminConsoleContext,
  input: unknown = {},
): Promise<readonly AdminOrganizationRecord[]> {
  const query = parseCommand(listAdminOrganizationsQuerySchema, input, 'listAdminOrganizations');

  return context.repositories.adminConsole.listOrganizations(query.limit);
}

/** Fiche d'une organisation, tous statuts — migration 0031. Non auditée. */
export async function getAdminOrganization(
  context: AdminConsoleContext,
  input: unknown,
): Promise<AdminOrganizationDetailRecord> {
  const useCase = 'getAdminOrganization';
  const query = parseCommand(getAdminOrganizationQuerySchema, input, useCase);

  const organization = await context.repositories.adminConsole.getOrganization(
    query.organizationId,
  );
  if (organization === null) throw notFoundError(useCase, 'organisation');

  return organization;
}

/**
 * Ce qui retient une organisation — migration 0037. La même définition que
 * la suppression (0032) : la fiche peut dire pourquoi avant le clic.
 */
export async function getAdminOrganizationDependencies(
  context: AdminConsoleContext,
  input: unknown,
): Promise<readonly OrganizationDependencyRecord[]> {
  const query = parseCommand(
    getAdminOrganizationQuerySchema,
    input,
    'getAdminOrganizationDependencies',
  );

  return context.repositories.adminConsole.getOrganizationDependencies(query.organizationId);
}

/**
 * Ce que la suppression d'une organisation fait de chaque famille — 0038.
 *
 * - `removed` : ce qui faisait vivre l'organisation disparaît ;
 * - `detached` : ses événements restent, « Maintenus par PLUKA » ;
 * - `kept` : la référence reste sur la pierre tombale — provenance des
 *   informations publiées, notices, droits des coureurs, sources.
 *
 * La règle est en base ; ce tableau la nomme pour l'écran, qui l'annonce
 * avant la confirmation.
 */
export const ORGANIZATION_DELETION_EFFECTS: Readonly<
  Record<OrganizationDependencyRecord['kind'], 'removed' | 'detached' | 'kept'>
> = {
  members: 'removed',
  participant_imports: 'removed',
  enrichment_imports: 'removed',
  events: 'detached',
  sources: 'kept',
  published_facts: 'kept',
  notices: 'kept',
  change_events: 'kept',
  entitlements: 'kept',
};

/** Sources, toutes éditions — y compris celles d'un événement non publié. */
export async function listAdminSources(
  context: AdminConsoleContext,
  input: unknown = {},
): Promise<readonly AdminSourceRecord[]> {
  const query = parseCommand(listAdminSourcesQuerySchema, input, 'listAdminSources');

  return context.repositories.adminConsole.listSources(query.limit);
}

/**
 * Produits nutrition, tous statuts.
 *
 * `nutrition_products__select__validated` n'ouvre que les `validated` : sans
 * cette lecture, l'onglet « À vérifier » porterait sur des lignes que personne
 * ne peut voir.
 */
export async function listAdminNutritionProducts(
  context: AdminConsoleContext,
  input: unknown = {},
): Promise<readonly AdminNutritionProductRecord[]> {
  const query = parseCommand(
    listAdminNutritionProductsQuerySchema,
    input,
    'listAdminNutritionProducts',
  );

  return context.repositories.adminConsole.listNutritionProducts(query.status, query.limit);
}

/**
 * File de triage des signalements.
 *
 * Motif, statut, dates. Ni contenu signalé, ni déclarant : un signalement met
 * en cause deux personnes, et la file n'a besoin d'aucune des deux pour être
 * triée.
 */
export async function listAdminReports(
  context: AdminConsoleContext,
  input: unknown = {},
): Promise<readonly AdminReportRecord[]> {
  const query = parseCommand(listAdminReportsQuerySchema, input, 'listAdminReports');

  return context.repositories.adminConsole.listReports(query.limit);
}

/**
 * Détail d'un signalement — lecture de données personnelles.
 *
 * La fonction SQL écrit `report.read` dans le journal d'audit avant de rendre
 * quoi que ce soit : §104 veut un accès « justifié ; audité », et la trace
 * précède la lecture plutôt que de la suivre.
 */
export async function getAdminReport(
  context: AdminConsoleContext,
  input: unknown,
): Promise<AdminReportDetailRecord> {
  const useCase = 'getAdminReport';
  const query = parseCommand(getAdminReportQuerySchema, input, useCase);

  const report = await context.repositories.adminConsole.getReport(query.reportId);
  if (report === null) throw notFoundError(useCase, 'signalement');

  return report;
}

/**
 * Recherche d'utilisateurs — lecture de données personnelles.
 *
 * Auditée comme la fiche : une liste d'identités est une donnée personnelle.
 * La trace porte le terme cherché et le nombre de correspondances, jamais les
 * personnes trouvées.
 */
export async function searchAdminUsers(
  context: AdminConsoleContext,
  input: unknown = {},
): Promise<readonly AdminUserRecord[]> {
  const query = parseCommand(searchAdminUsersQuerySchema, input, 'searchAdminUsers');

  return context.repositories.adminConsole.searchUsers(query.query, query.limit);
}

/**
 * Fiche d'un utilisateur — lecture de données personnelles.
 *
 * Identité, droits commerciaux, nombre de courses. Aucun Plan, aucune
 * Nutrition, aucune Assistance, aucune sortie : les quatre interdictions valent
 * aussi pour l'administration, et la suite pgTAP 17 le rejoue sur ces
 * fonctions.
 */
export async function getAdminUser(
  context: AdminConsoleContext,
  input: unknown,
): Promise<AdminUserDetailRecord> {
  const useCase = 'getAdminUser';
  const query = parseCommand(getAdminUserQuerySchema, input, useCase);

  const user = await context.repositories.adminConsole.getUser(query.userId);
  if (user === null) throw notFoundError(useCase, 'utilisateur');

  return user;
}

/**
 * File des traitements — statut, erreur, clé d'idempotence.
 *
 * `private.ingestion_jobs` reste `service only` (§8) : cette lecture est son
 * seul chemin, et c'est ce qui remplace l'ouverture de psql quand un import
 * échoue.
 */
export async function listAdminJobs(
  context: AdminConsoleContext,
  input: unknown = {},
): Promise<readonly AdminJobRecord[]> {
  const query = parseCommand(listAdminJobsQuerySchema, input, 'listAdminJobs');

  return context.repositories.adminConsole.listJobs(query.limit);
}

/**
 * Journal d'audit.
 *
 * Cette lecture n'est pas journalisée : chaque visite ajouterait une ligne au
 * journal qu'elle affiche, et le bruit finirait par masquer les accès aux
 * données personnelles que §104 veut rendre visibles.
 */
export async function listAdminAudit(
  context: AdminConsoleContext,
  input: unknown = {},
): Promise<readonly AdminAuditEntryRecord[]> {
  const query = parseCommand(listAdminAuditQuerySchema, input, 'listAdminAudit');

  return context.repositories.adminConsole.listAudit(query.limit, query.offset, query.families);
}

/**
 * File de validation, toutes courses confondues.
 *
 * Complète la revue par course sans la remplacer : celle-ci sert à choisir quoi
 * examiner, l'écran de `/courses/[raceId]/revue` à examiner.
 */
export async function listAdminFactCandidates(
  context: AdminConsoleContext,
  input: unknown = {},
): Promise<readonly AdminFactCandidateRecord[]> {
  const query = parseCommand(listAdminFactCandidatesQuerySchema, input, 'listAdminFactCandidates');

  return context.repositories.adminConsole.listFactCandidates(query.limit);
}

export interface AdminUserParticipation extends AdminUserParticipationRecord {
  /**
   * Le tarif early bird de cette course, tel que le serveur le calculerait à
   * `now` (§72.1). `lastDay` nul : pas de fenêtre calculable.
   */
  readonly earlyBird: { readonly lastDay: string | null; readonly openNow: boolean };
}

/**
 * Les courses d'un coureur, pour le support — 0084, lecture auditée.
 *
 * Répond à « pourquoi n'ai-je pas eu le tarif inscrit ? » : la date retenue,
 * son origine, et la fin du tarif. Rien de la préparation (§104). L'horloge
 * est passée par l'appelant (AGENTS §35).
 */
export async function listAdminUserParticipations(
  context: AdminConsoleContext,
  input: unknown,
  now: string,
): Promise<readonly AdminUserParticipation[]> {
  const useCase = 'listAdminUserParticipations';
  const query = parseCommand(getAdminUserQuerySchema, input, useCase);

  const participations = await context.repositories.adminConsole.listUserParticipations(
    query.userId,
  );

  return participations.map((participation) => {
    const window = earlyBirdWindow(
      participation.registration,
      participation.raceStart,
      participation.raceTimeZone,
    );

    return {
      ...participation,
      earlyBird: {
        lastDay: window?.lastDay ?? null,
        openNow: isEarlyBirdEligible(
          participation.registration,
          participation.raceStart,
          participation.raceTimeZone,
          now,
        ),
      },
    };
  });
}
