import { createHash, randomUUID } from 'node:crypto';

import { createCourseRepositories, createGpxRepositories } from '@pluka/db';
import { createServerClient, createServiceRoleClient } from '@pluka/db/server';
import { importRaceGpx, setRaceWaypoints } from '@pluka/domain';

import type { StackEnv } from './env';

/**
 * Le monde commun des parcours : une organisation, son organisateur, et une
 * épreuve publiée de 30 km avec sa trace et ses points de passage.
 *
 * La clé de service ne fait que poser le décor (organisation, événement,
 * édition, épreuve). La trace et les points passent par les vrais cas
 * d'usage, sous la session de l'organisateur, et c'est le worker qui calcule
 * la géométrie et les sections : l'épreuve est celle qu'un organisateur
 * aurait réellement produite.
 */

export const PASSWORD = 'pluka-e2e-2026!';

export interface World {
  readonly organizationId: string;
  readonly organizerEmail: string;
  readonly raceId: string;
  readonly raceName: string;
  readonly racePath: string;
}

type ServiceClient = ReturnType<typeof createServiceRoleClient>;

export async function createUser(service: ServiceClient, email: string): Promise<string> {
  const { data, error } = await service.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
  });
  if (error !== null || data.user === null) {
    throw new Error(`création du compte ${email} impossible : ${error?.message ?? 'inconnu'}`);
  }
  return data.user.id;
}

/** Une trace de 30 km, montée puis descente, un point tous les 100 m. */
export function syntheticGpx(): string {
  const points: string[] = [];
  const steps = 300;
  for (let index = 0; index <= steps; index += 1) {
    const lat = 45.9 + index * 0.0009;
    const lon = 6.8 + Math.sin(index / 40) * 0.01;
    const ele = 900 + 700 * Math.sin((Math.PI * index) / steps);
    points.push(
      `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${ele.toFixed(1)}</ele></trkpt>`,
    );
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="PLUKA e2e" xmlns="http://www.topografix.com/GPX/1/1">',
    '<trk><name>Trail e2e</name><trkseg>',
    ...points,
    '</trkseg></trk></gpx>',
  ].join('\n');
}

async function waitFor<T>(label: string, probe: () => Promise<T | null>, seconds = 90): Promise<T> {
  for (let elapsed = 0; elapsed < seconds * 2; elapsed += 1) {
    const value = await probe();
    if (value !== null) return value;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`le worker n’a pas produit ${label} en ${seconds} s`);
}

/**
 * Quelques fiches validées du catalogue : la Nutrition choisit ses produits
 * dedans. Fictives (marque « E2E ») ; reprises telles quelles si elles existent.
 */
export async function ensureCatalogue(stack: StackEnv): Promise<void> {
  const service = createServiceRoleClient({ url: stack.apiUrl, secretKey: stack.serviceRoleKey });
  const { error } = await service.from('nutrition_products').upsert(
    [
      {
        brand: 'E2E',
        name: 'Gel Endurance',
        variant: 'Citron',
        category: 'gel',
        carbs_g: 25,
        sodium_mg: 50,
        caffeine_mg: 0,
        hydration_ml: 0,
        serving_quantity: 40,
        serving_unit: 'g',
        status: 'validated',
      },
      {
        brand: 'E2E',
        name: 'Boisson Effort',
        variant: 'Orange',
        category: 'drink',
        carbs_g: 40,
        sodium_mg: 400,
        caffeine_mg: 0,
        hydration_ml: 500,
        serving_quantity: 50,
        serving_unit: 'g',
        status: 'validated',
      },
    ],
    { onConflict: 'id', ignoreDuplicates: false },
  );
  // Le doublon de clé naturelle dit que le catalogue est déjà là.
  if (error !== null && error.code !== '23505') throw new Error(`catalogue : ${error.message}`);
}

export interface RaceSpec {
  readonly eventName: string;
  readonly eventSlug: string;
  readonly year: number;
  /** Le jour du départ, « 2027-06-20 ». */
  readonly startDate: string;
  /** L'instant du départ, en ISO. */
  readonly startAt: string;
  readonly raceName: string;
  readonly raceSlug: string;
}

export interface BuiltRace {
  readonly raceId: string;
  readonly racePath: string;
}

function check(table: string, error: { message: string } | null): void {
  if (error !== null) throw new Error(`${table} : ${error.message}`);
}

/**
 * Une épreuve publiée de 30 km de l'organisation du monde, à la date voulue :
 * Départ, Col des Fées (km 10, ravitaillement, sac, assistance), Refuge du Lac
 * (km 20, barrière 6 h après le départ, assistance), Arrivée.
 */
export async function buildRace(
  stack: StackEnv,
  owner: { readonly organizationId: string; readonly organizerEmail: string },
  spec: RaceSpec,
): Promise<BuiltRace> {
  const service = createServiceRoleClient({ url: stack.apiUrl, secretKey: stack.serviceRoleKey });
  const eventId = randomUUID();
  const editionId = randomUUID();
  const raceId = randomUUID();

  check(
    'events',
    (
      await service.from('events').insert({
        id: eventId,
        organization_id: owner.organizationId,
        name: spec.eventName,
        slug: spec.eventSlug,
        status: 'published',
      })
    ).error,
  );
  check(
    'editions',
    (
      await service.from('editions').insert({
        id: editionId,
        event_id: eventId,
        year: spec.year,
        slug: String(spec.year),
        start_date: spec.startDate,
        status: 'published',
      })
    ).error,
  );
  check(
    'races',
    (
      await service.from('races').insert({
        id: raceId,
        edition_id: editionId,
        name: spec.raceName,
        slug: spec.raceSlug,
        distance_km: 30,
        start_datetime: spec.startAt,
        timezone: 'Europe/Paris',
        status: 'draft',
      })
    ).error,
  );

  const anonymous = createServerClient({ url: stack.apiUrl, publishableKey: stack.anonKey });
  const signedIn = await anonymous.auth.signInWithPassword({
    email: owner.organizerEmail,
    password: PASSWORD,
  });
  const accessToken = signedIn.data.session?.access_token;
  const organizerId = signedIn.data.user?.id;
  if (accessToken === undefined || organizerId === undefined) {
    throw new Error('connexion de l’organisateur impossible');
  }
  const client = createServerClient({
    url: stack.apiUrl,
    publishableKey: stack.anonKey,
    accessToken,
  });
  const actor = { userId: organizerId };

  const gpx = syntheticGpx();
  await importRaceGpx(
    { repositories: createGpxRepositories({ client }), actor },
    {
      raceId,
      fileName: `${spec.eventSlug}-${spec.raceSlug}.gpx`,
      content: gpx,
      contentHash: createHash('sha256').update(gpx).digest('hex'),
    },
  );
  await waitFor('la géométrie du parcours', async () => {
    const { data } = await service
      .from('races')
      .select('current_course_geometry_id')
      .eq('id', raceId)
      .single();
    return (data?.current_course_geometry_id as string | null | undefined) ?? null;
  });

  const cutoffAt = new Date(Date.parse(spec.startAt) + 6 * 3600 * 1000).toISOString();
  await setRaceWaypoints(
    { repositories: createCourseRepositories({ client }), actor },
    {
      raceId,
      waypoints: [
        { name: 'Départ', waypointType: 'start', distanceKm: 0 },
        {
          name: 'Col des Fées',
          waypointType: 'aid_station',
          distanceKm: 10,
          dropBagAllowed: true,
          assistanceAllowed: true,
        },
        {
          name: 'Refuge du Lac',
          waypointType: 'aid_station',
          distanceKm: 20,
          cutoffAt,
          assistanceAllowed: true,
        },
        { name: 'Arrivée', waypointType: 'finish', distanceKm: 30 },
      ],
    },
  );
  await waitFor('les sections du parcours', async () => {
    const { count } = await service
      .from('race_segments')
      .select('id', { count: 'exact', head: true })
      .eq('race_id', raceId);
    return (count ?? 0) >= 3 ? count : null;
  });

  const { error: publishError } = await service
    .from('races')
    .update({ status: 'published', public_visibility: 'public' })
    .eq('id', raceId);
  if (publishError !== null) throw new Error(`publication : ${publishError.message}`);

  return {
    raceId,
    racePath: `/epreuves/${spec.eventSlug}/${String(spec.year)}/${spec.raceSlug}`,
  };
}

/** Une organisation et son propriétaire, qui se connecte avec `PASSWORD`. */
export async function buildOrganization(
  stack: StackEnv,
  spec: { readonly name: string; readonly slug: string; readonly ownerEmail: string },
): Promise<{ readonly organizationId: string; readonly organizerEmail: string }> {
  const service = createServiceRoleClient({ url: stack.apiUrl, secretKey: stack.serviceRoleKey });
  const organizerId = await createUser(service, spec.ownerEmail);
  const organizationId = randomUUID();

  check(
    'organizations',
    (
      await service
        .from('organizations')
        .insert({ id: organizationId, name: spec.name, slug: spec.slug })
    ).error,
  );
  check(
    'organization_members',
    (
      await service
        .from('organization_members')
        .insert({ organization_id: organizationId, user_id: organizerId, role: 'owner' })
    ).error,
  );
  return { organizationId, organizerEmail: spec.ownerEmail };
}

export async function buildWorld(stack: StackEnv): Promise<World> {
  const owner = await buildOrganization(stack, {
    name: 'Trail des Crêtes',
    slug: 'trail-des-cretes',
    ownerEmail: 'organisateur@e2e.pluka.test',
  });

  const raceName = 'Trail des Crêtes 30K';
  const race = await buildRace(stack, owner, {
    eventName: 'Trail des Crêtes',
    eventSlug: 'trail-des-cretes',
    year: 2027,
    startDate: '2027-06-20',
    startAt: '2027-06-20T05:00:00Z',
    raceName,
    raceSlug: '30k',
  });

  return { ...owner, raceId: race.raceId, raceName, racePath: race.racePath };
}
