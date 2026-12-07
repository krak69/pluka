import { createHash, randomBytes } from 'node:crypto';

import { DbError, type Json, type OrganizerBriefRepositories } from '@pluka/db';
import { z } from 'zod';

import {
  hasOrganizationRole,
  type Actor,
  type AuthorizationRepositories,
} from '../authorization/organization-role.js';
import { forbiddenError, invalidStateError, notFoundError, parseCommand } from '../errors.js';

/**
 * Brief organisateur — 00_PRODUCT_SPEC §27 ; 01_ARCHITECTURE §21.2 ;
 * 03_PRIVACY_RLS §75 à §78 ; ACCEPTANCE §36 ; migration 0131 ; décisions du
 * 2026-12-05.
 *
 * Le contenu se construit en base, agrégé : ce module le valide, dit qui peut
 * partager, et fabrique le jeton du lien. Tout membre de l'organisation lit
 * le Brief ; owner et admin créent et révoquent le lien. Le jeton ne vit en
 * clair que dans l'URL rendue une fois au créateur.
 */

export interface OrganizerBriefContext {
  readonly repositories: OrganizerBriefRepositories & AuthorizationRepositories;
  readonly actor: Actor;
}

export interface SharedOrganizerBriefContext {
  readonly repositories: OrganizerBriefRepositories;
}

const count = z.number().int().nonnegative();
const percent = z.coerce.number().min(0).max(100);
const measure = z.coerce.number().nullable();

/**
 * RI16 (0134) : les conclusions de la dernière analyse d'une épreuve pilote,
 * masquées comme l'Analyse — aucun groupe sous 10, aucun bucket.
 */
/** Une nuit croisée avec le peloton (RI15), au point ou sur un tronçon. */
const nightSchema = z.object({
  conditionType: z.enum(['night']),
  startDatetime: z.string(),
  endDatetime: z.string(),
  expectedExposedPct: percent,
  lowerExposedCount: count.nullable(),
  upperExposedCount: count.nullable(),
  modeledParticipantCount: count,
  summary: z.object({
    temperatureMinC: measure,
    temperatureMaxC: measure,
    apparentTemperatureMinC: measure,
    windMaxKmh: measure,
    gustMaxKmh: measure,
    precipitationMm: measure,
    precipitationProbabilityMaxPct: measure,
    hours: count,
  }),
  providerUpdatedAt: z.string().nullable(),
});

const intelligenceSchema = z.object({
  completedAt: z.string(),
  mode: z.enum(['beta', 'production']),
  coveragePct: percent.nullable(),
  coverageLabel: z.enum(['limited', 'partial', 'good']).nullable(),
  participantCount: count.nullable(),
  planCount: count.nullable(),
  peloton: z
    .object({
      basis: z.enum(['itra', 'utmb', 'plan']).nullable(),
      usableCount: count,
      dispersionLabel: z.enum(['low', 'medium', 'high']).nullable(),
    })
    .nullable(),
  observations: z.array(
    z.object({
      code: z.enum([
        'flows_unavailable',
        'cutoff_high',
        'cutoff_watch',
        'wave_dispersion_high',
        'waypoint_peak',
        'weather_exposure',
        'coverage_limited',
      ]),
      attention: z.enum(['know', 'verify']),
      entityType: z.enum(['race', 'wave', 'waypoint', 'cutoff', 'weather']),
      entityId: z.string().nullable(),
      metrics: z.record(z.string(), z.union([z.number(), z.string(), z.null()])),
    }),
  ),
  waves: z.array(
    z.object({
      startWaveId: z.string(),
      name: z.string(),
      dispersionLabel: z.enum(['low', 'medium', 'high']).nullable(),
    }),
  ),
  flows: z.array(
    z.object({
      raceWaypointId: z.string(),
      name: z.string(),
      summary: z.object({
        firstFlowAt: z.string(),
        coreStartAt: z.string(),
        coreEndAt: z.string(),
        mainEndAt: z.string(),
        peakStart: z.string(),
        peakEnd: z.string(),
        peakExpectedCount: count,
        peakLower: count,
        peakUpper: count,
      }),
    }),
  ),
  cutoffs: z.array(
    z.object({
      raceCutoffId: z.string(),
      waypointName: z.string(),
      cutoffDatetime: z.string(),
      sensitivity: z.enum(['normal', 'watch', 'high']),
    }),
  ),
  weather: z.array(
    nightSchema.extend({
      raceWaypointId: z.string(),
      name: z.string(),
    }),
  ),
  // §87, §88 (0136) : absent des Briefs générés avant.
  weatherSegments: z
    .array(
      nightSchema.extend({
        raceSegmentId: z.string(),
        fromName: z.string(),
        toName: z.string(),
      }),
    )
    .default([]),
});

export type OrganizerBriefIntelligence = z.infer<typeof intelligenceSchema>;

const questionCount = z.object({ theme: z.string(), participantCount: z.number().int().min(10) });

/** Sujets participants d'une épreuve (0141) : agrégats d'au moins 10, aucun texte. */
const questionsSchema = z.object({
  themes: z.array(questionCount),
  missing: z.array(questionCount),
});

export type OrganizerBriefQuestions = z.infer<typeof questionsSchema>;

/** Le contenu v1, tel que `private.organizer_brief_content` le construit. */
const contentV1 = z.object({
  version: z.literal(1),
  eventName: z.string(),
  editionYear: z.number().int(),
  timezone: z.string(),
  firstStartAt: z.string().nullable(),
  lastStartAt: z.string().nullable(),
  races: z.array(
    z.object({
      name: z.string(),
      startAt: z.string(),
      info: z.object({ cutoffs: z.boolean(), aidStations: z.boolean(), equipment: z.boolean() }),
      conflicts: count,
      toCheck: count,
      registered: count,
      activated: count,
      waves: count,
      activeNotices: count,
      // Absent des snapshots d'avant 0134 ; nul hors pilote ou sans analyse.
      // Une forme inattendue ne rend pas le Brief illisible : elle s'efface.
      intelligence: intelligenceSchema.nullable().optional().catch(null),
      // Absent avant 0141 ; nul sans agrégat d'au moins 10 participants.
      questions: questionsSchema.nullable().optional().catch(null),
    }),
  ),
  changes: z.array(
    z.discriminatedUnion('kind', [
      z.object({
        kind: z.literal('fact'),
        raceName: z.string(),
        category: z.string(),
        at: z.string(),
      }),
      z.object({
        kind: z.literal('notice'),
        raceName: z.string(),
        noticeType: z.string(),
        severity: z.enum(['info', 'important', 'critical']),
        title: z.string(),
        at: z.string(),
      }),
    ]),
  ),
  community: z
    .object({ topics: count, topicsThisWeek: count, topCategory: z.string().nullable() })
    .nullable(),
});

export type OrganizerBriefContent = z.infer<typeof contentV1>;

export interface OrganizerBriefShare {
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly expired: boolean;
  readonly openCount: number;
  readonly lastOpenedOn: string | null;
}

export interface OrganizerBriefView {
  readonly generatedAt: string;
  /** Nul : un contenu qui ne se lit plus. L'écran le dit, sans rien inventer. */
  readonly content: OrganizerBriefContent | null;
  readonly share: OrganizerBriefShare | null;
  /** Owner ou admin : créer, remplacer, révoquer le lien. */
  readonly canShare: boolean;
}

export type SharedOrganizerBrief =
  | { readonly state: 'unknown' | 'expired' }
  | {
      readonly state: 'valid';
      readonly generatedAt: string;
      readonly content: OrganizerBriefContent;
    };

function contentOf(raw: Json): OrganizerBriefContent | null {
  const parsed = contentV1.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** SHA-256 hexadécimal : la seule forme du jeton qui entre en base (§76). */
export function hashBriefToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** 192 bits aléatoires, en base64url : 32 caractères. */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32}$/u;

const editionQuery = z.object({ organizationId: z.uuid(), editionId: z.uuid() }).strict();

function translate(error: unknown, useCase: string): unknown {
  if (!(error instanceof DbError)) return error;
  if (error.code === 'permission_denied') return forbiddenError(useCase);
  if (error.code === 'not_found') return notFoundError(useCase, 'édition');
  if (error.message.includes('RACE_OVER')) {
    return invalidStateError(useCase, 'course passée', { reason: 'race_over' });
  }
  return error;
}

/**
 * Owner ou admin de l'organisation, comme la base l'exige : l'autorité de
 * plateforme ne suffit pas (un admin PLUKA lit le Brief, il ne le partage pas
 * au nom de l'organisation).
 */
async function canShare(context: OrganizerBriefContext, organizationId: string): Promise<boolean> {
  const membership = await context.repositories.identity.findMembership(
    context.actor.userId,
    organizationId,
  );
  return membership !== null && hasOrganizationRole(membership.role, 'admin');
}

/** Le Brief de l'édition, pour un membre de l'organisation. */
export async function getOrganizerBrief(
  context: OrganizerBriefContext,
  input: unknown,
): Promise<OrganizerBriefView> {
  const useCase = 'getOrganizerBrief';
  const query = parseCommand(editionQuery, input, useCase);
  try {
    const [record, sharer] = await Promise.all([
      context.repositories.organizerBriefs.read(query.editionId),
      canShare(context, query.organizationId),
    ]);
    return {
      generatedAt: record.generatedAt,
      content: contentOf(record.content),
      share: record.share,
      canShare: sharer,
    };
  } catch (error) {
    throw translate(error, useCase);
  }
}

/**
 * Crée le lien de partage, en remplaçant le précédent. Rend le jeton en
 * clair — la seule fois où il existe hors de l'URL — et l'expiration.
 */
export async function shareOrganizerBrief(
  context: OrganizerBriefContext,
  input: unknown,
): Promise<{ readonly token: string; readonly expiresAt: string }> {
  const useCase = 'shareOrganizerBrief';
  const command = parseCommand(editionQuery, input, useCase);
  if (!(await canShare(context, command.organizationId))) throw forbiddenError(useCase);

  const token = randomBytes(24).toString('base64url');
  try {
    const expiresAt = await context.repositories.organizerBriefs.share(
      command.editionId,
      hashBriefToken(token),
    );
    return { token, expiresAt };
  } catch (error) {
    throw translate(error, useCase);
  }
}

export async function revokeOrganizerBriefShare(
  context: OrganizerBriefContext,
  input: unknown,
): Promise<void> {
  const useCase = 'revokeOrganizerBriefShare';
  const command = parseCommand(editionQuery, input, useCase);
  if (!(await canShare(context, command.organizationId))) throw forbiddenError(useCase);
  try {
    await context.repositories.organizerBriefs.revokeShare(command.editionId);
  } catch (error) {
    throw translate(error, useCase);
  }
}

/** La page partagée, sans session. Un jeton mal formé n'interroge pas la base. */
export async function getSharedOrganizerBrief(
  context: SharedOrganizerBriefContext,
  token: string,
): Promise<SharedOrganizerBrief> {
  if (!TOKEN_PATTERN.test(token)) return { state: 'unknown' };
  const record = await context.repositories.organizerBriefs.byToken(hashBriefToken(token));
  if (record.state !== 'valid') return { state: record.state };
  const content = contentOf(record.content);
  // Un contenu illisible ne s'affiche pas à moitié : le lien ne sert plus.
  if (content === null) return { state: 'unknown' };
  return { state: 'valid', generatedAt: record.generatedAt, content };
}
