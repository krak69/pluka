import type {
  ParticipantInput,
  RaceIntelligenceConfig,
  RaceIntelligenceInput,
  RaceIntelligenceMode,
} from '@pluka/race-intelligence';
import { z } from 'zod';

/**
 * Le snapshot d'entrée de Race Intelligence — RACE_INTELLIGENCE §12 à §17 ;
 * migration 0132 (`worker_race_intelligence_input`).
 *
 * Le domaine décide ici (§14, §15) :
 * - qui compte comme départ attendu : une participation active, rejointe ou
 *   seulement importée ; terminée ou abandonnée reste éligible (course
 *   passée) ; DNS et archivée sont exclues — Race Intelligence n'invente pas
 *   de DNS ;
 * - l'heure de départ effective : départ personnel, sinon vague, sinon course.
 */

const iso = z.string().min(1);
const nullableId = z.string().uuid().nullable();

const snapshotSchema = z.object({
  raceId: z.string().uuid(),
  timezone: z.string().min(1),
  startDatetime: iso,
  status: z.string(),
  pilot: z.boolean(),
  waves: z.array(z.object({ id: z.string().uuid(), sortOrder: z.number(), startDatetime: iso })),
  waypoints: z.array(
    z.object({
      id: z.string().uuid(),
      sortOrder: z.number(),
      label: z.string(),
      distanceKm: z.coerce.number(),
      type: z.enum([
        'start',
        'aid_station',
        'water',
        'checkpoint',
        'cutoff',
        'assistance',
        'summit',
        'pass',
        'finish',
        'other',
      ]),
    }),
  ),
  cutoffs: z.array(
    z.object({
      id: z.string().uuid(),
      raceWaypointId: z.string().uuid(),
      cutoffDatetime: iso,
      basis: z.enum(['arrival', 'departure']),
    }),
  ),
  participants: z.array(
    z.object({
      participantRaceId: z.string().uuid(),
      status: z.enum(['active', 'finished', 'dns', 'dnf', 'archived']),
      joined: z.boolean(),
      startWaveId: nullableId,
      personalStartDatetime: iso.nullable(),
    }),
  ),
  planAnchors: z.array(
    z.object({
      participantRaceId: z.string().uuid(),
      racePlanId: z.string().uuid(),
      planVersion: z.number().int(),
      waypoints: z.array(
        z.object({
          raceWaypointId: z.string().uuid(),
          arrivalElapsedSeconds: z.number(),
          departureElapsedSeconds: z.number(),
        }),
      ),
    }),
  ),
  performanceSignals: z.array(
    z.object({
      signalId: z.string().uuid(),
      participantRaceId: z.string().uuid(),
      provider: z.enum(['itra', 'utmb']),
      value: z.coerce.number(),
      category: z.string().nullable(),
    }),
  ),
});

export type RaceIntelligenceSnapshot = z.infer<typeof snapshotSchema>;

export type RaceIntelligenceInputResolution =
  | { readonly kind: 'ready'; readonly input: RaceIntelligenceInput }
  | { readonly kind: 'skipped'; readonly reason: 'not_pilot' | 'race_closed' | 'invalid_snapshot' };

/** §14 : le statut, traduit pour le moteur ; nul = pas un départ attendu. */
export function participantStatusOf(
  status: RaceIntelligenceSnapshot['participants'][number]['status'],
  joined: boolean,
): ParticipantInput['status'] | null {
  switch (status) {
    case 'active':
      return joined ? 'active' : 'invited';
    case 'finished':
    case 'dnf':
      return 'other_eligible';
    case 'dns':
    case 'archived':
      return null;
  }
}

export function raceIntelligenceInputOf(
  raw: unknown,
  mode: RaceIntelligenceMode,
  config: RaceIntelligenceConfig,
  calibrationVersion: string | null,
): RaceIntelligenceInputResolution {
  const parsed = snapshotSchema.safeParse(raw);
  if (!parsed.success) return { kind: 'skipped', reason: 'invalid_snapshot' };
  const snapshot = parsed.data;
  if (!snapshot.pilot) return { kind: 'skipped', reason: 'not_pilot' };
  if (snapshot.status === 'cancelled' || snapshot.status === 'archived') {
    return { kind: 'skipped', reason: 'race_closed' };
  }

  const waveStarts = new Map(snapshot.waves.map((wave) => [wave.id, wave.startDatetime]));
  const participants: ParticipantInput[] = [];
  for (const participant of snapshot.participants) {
    const status = participantStatusOf(participant.status, participant.joined);
    if (status === null) continue;
    // §15 : départ personnel, sinon vague, sinon course.
    const waveStart =
      participant.startWaveId === null ? undefined : waveStarts.get(participant.startWaveId);
    participants.push({
      participantRaceId: participant.participantRaceId,
      startWaveId: waveStart === undefined ? null : participant.startWaveId,
      effectiveStartDatetime:
        participant.personalStartDatetime ?? waveStart ?? snapshot.startDatetime,
      status,
    });
  }

  return {
    kind: 'ready',
    input: {
      race: {
        raceId: snapshot.raceId,
        timezone: snapshot.timezone,
        startDatetime: snapshot.startDatetime,
        waves: snapshot.waves,
        waypoints: snapshot.waypoints,
        cutoffs: snapshot.cutoffs,
      },
      participants,
      planAnchors: snapshot.planAnchors,
      performanceSignals: snapshot.performanceSignals,
      mode,
      config,
      calibrationVersion,
    },
  };
}
