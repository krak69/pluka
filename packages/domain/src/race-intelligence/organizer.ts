import { DbError, type RaceIntelligenceRepositories } from '@pluka/db';
import { z } from 'zod';

import type { Actor } from '../authorization/organization-role.js';
import { forbiddenError, notFoundError, parseCommand } from '../errors.js';

/**
 * Race Intelligence côté organisation — RACE_INTELLIGENCE §187 à §190 ;
 * 03_PRIVACY_RLS §74 ; migration 0132 ; décisions du 2026-12-05.
 *
 * Lecture seule d'un payload déjà agrégé et masqué par le worker : la base
 * vérifie l'appartenance à l'organisation et le statut pilote, ce module
 * valide la forme. Aucun identifiant de participant n'existe dans ce payload.
 * L'activation d'un pilote appartient à l'équipe PLUKA.
 */

export interface RaceIntelligenceContext {
  readonly repositories: RaceIntelligenceRepositories;
  readonly actor: Actor;
}

const count = z.number().int().nonnegative();
const percent = z.coerce.number().min(0).max(100);
const coverageLabel = z.enum(['limited', 'partial', 'good']).nullable();
const dispersionLabel = z.enum(['low', 'medium', 'high']).nullable();

const observationSchema = z.object({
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
});

const marginBucket = z.object({ expectedCount: count, expectedPct: percent });

const measure = z.coerce.number().nullable();

/** RI15 (0133) : une nuit à un point, la part attendue du peloton, les faits. */
const weatherSchema = z.object({
  raceWaypointId: z.string(),
  name: z.string(),
  distanceKm: z.coerce.number().nullable(),
  conditionType: z.enum(['night']),
  startDatetime: z.string(),
  endDatetime: z.string(),
  expectedExposedPct: percent,
  lowerExposedCount: count.nullable(),
  upperExposedCount: count.nullable(),
  modeledParticipantCount: count,
  coveragePct: percent.nullable(),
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
  waves: z.array(
    z.object({ startWaveId: z.string(), name: z.string(), expectedExposedPct: percent }),
  ),
});

/** §87, §88 (0135) : la nuit sur un tronçon, nommé par ses deux points. */
const weatherSegmentSchema = weatherSchema
  .omit({ raceWaypointId: true, name: true, distanceKm: true })
  .extend({
    raceSegmentId: z.string(),
    fromName: z.string(),
    toName: z.string(),
    fromDistanceKm: z.coerce.number().nullable(),
    toDistanceKm: z.coerce.number().nullable(),
  });

const readySchema = z.object({
  state: z.literal('ready'),
  failedAt: z.string().nullable(),
  run: z.object({
    completedAt: z.string(),
    mode: z.enum(['beta', 'production']),
    algorithmVersion: z.string(),
    configVersion: z.string(),
    calibrationVersion: z.string().nullable(),
    coveragePct: percent.nullable(),
    coverageLabel: coverageLabel,
    participantCount: count.nullable(),
    usableSignalCount: count.nullable(),
    planCount: count.nullable(),
    genericCount: count.nullable(),
    readiness: z.object({
      peloton: z.boolean(),
      flows: z.boolean(),
      cutoffs: z.boolean(),
      weatherExposure: z.boolean(),
    }),
    inputSnapshot: z.object({
      performanceProviderCounts: z.object({ itra: count, utmb: count }),
      primaryProvider: z.enum(['itra', 'utmb']).nullable(),
      bucketMinutes: count,
    }),
    peloton: z
      .object({
        basis: z.enum(['itra', 'utmb', 'plan']).nullable(),
        usableCount: count,
        coveragePct: percent.nullable(),
        dispersionLabel: dispersionLabel,
      })
      .nullable(),
    observations: z.array(observationSchema),
  }),
  waves: z.array(
    z.object({
      startWaveId: z.string(),
      name: z.string(),
      startDatetime: z.string(),
      participantCount: count,
      coveragePct: percent.nullable(),
      dispersionLabel: dispersionLabel,
      basis: z.enum(['itra', 'utmb', 'plan']).nullable(),
    }),
  ),
  flows: z.array(
    z.object({
      raceWaypointId: z.string(),
      name: z.string(),
      type: z.string(),
      distanceKm: z.coerce.number().nullable(),
      modeledCount: count,
      coveragePct: percent,
      bucketMinutes: count,
      // 00_PRODUCT_SPEC §31.2 : la vue synthétique ; nulle pour un run sans elle.
      summary: z
        .object({
          firstFlowAt: z.string(),
          coreStartAt: z.string(),
          coreEndAt: z.string(),
          mainEndAt: z.string(),
          peakStart: z.string(),
          peakEnd: z.string(),
          peakExpectedCount: count,
          peakLower: count,
          peakUpper: count,
        })
        .nullable()
        .catch(null),
      buckets: z.array(
        z.object({
          start: z.string(),
          expectedCount: count,
          lowerEstimate: count,
          upperEstimate: count,
        }),
      ),
    }),
  ),
  cutoffs: z.array(
    z.object({
      raceCutoffId: z.string(),
      raceWaypointId: z.string(),
      waypointName: z.string(),
      cutoffDatetime: z.string(),
      basis: z.enum(['arrival', 'departure']),
      sensitivity: z.enum(['normal', 'watch', 'high']),
      participantCount: count,
      marginBuckets: z.object({
        comfortable: marginBucket,
        watch: marginBucket,
        critical: marginBucket,
        beyond: marginBucket,
      }),
      waves: z.array(
        z.object({
          startWaveId: z.string(),
          name: z.string(),
          lowMarginPct: percent,
          sensitivity: z.enum(['normal', 'watch', 'high']),
        }),
      ),
    }),
  ),
  weather: z.array(weatherSchema).default([]),
  weatherSegments: z.array(weatherSegmentSchema).default([]),
});

const viewSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('not_pilot') }),
  z.object({ state: z.literal('pending'), failedAt: z.string().nullable() }),
  readySchema,
]);

export type RaceIntelligenceView = z.infer<typeof viewSchema>;
export type ReadyRaceIntelligence = z.infer<typeof readySchema>;
export type RaceIntelligenceObservationView = z.infer<typeof observationSchema>;

function translate(error: unknown, useCase: string, entity: string): unknown {
  if (!(error instanceof DbError)) return error;
  if (error.code === 'permission_denied') return forbiddenError(useCase);
  if (error.code === 'not_found') return notFoundError(useCase, entity);
  return error;
}

const raceCommand = z.object({ raceId: z.string().uuid() });
const organizationCommand = z.object({ organizationId: z.string().uuid() });

/** La dernière analyse d'une course, pour son organisation pilote. */
export async function getOrganizerRaceIntelligence(
  context: RaceIntelligenceContext,
  command: { readonly raceId: string },
): Promise<RaceIntelligenceView> {
  const { raceId } = parseCommand(raceCommand, command, 'getOrganizerRaceIntelligence');
  const raw = await context.repositories.raceIntelligence
    .readForOrganizer(raceId)
    .catch((error: unknown) => {
      throw translate(error, 'getOrganizerRaceIntelligence', 'course');
    });
  const parsed = viewSchema.safeParse(raw);
  // Un payload d'une autre forme n'est pas affiché à moitié : l'analyse attend.
  return parsed.success ? parsed.data : { state: 'pending', failedAt: null };
}

/** L'organisation est-elle pilote ? Nul sinon. Équipe PLUKA ou membre. */
export async function getRaceIntelligencePilot(
  context: RaceIntelligenceContext,
  command: { readonly organizationId: string },
): Promise<{ readonly enabledAt: string } | null> {
  const { organizationId } = parseCommand(organizationCommand, command, 'getRaceIntelligencePilot');
  return context.repositories.raceIntelligence.pilot(organizationId).catch((error: unknown) => {
    throw translate(error, 'getRaceIntelligencePilot', 'organisation');
  });
}

/** Activer ou retirer un pilote. La base n'accepte qu'un pluka_admin ; journalisé. */
export async function setRaceIntelligencePilot(
  context: RaceIntelligenceContext,
  command: { readonly organizationId: string; readonly enabled: boolean },
): Promise<void> {
  const { organizationId, enabled } = parseCommand(
    organizationCommand.extend({ enabled: z.boolean() }),
    command,
    'setRaceIntelligencePilot',
  );
  await context.repositories.raceIntelligence
    .setPilot(organizationId, enabled)
    .catch((error: unknown) => {
      throw translate(error, 'setRaceIntelligencePilot', 'organisation');
    });
}
