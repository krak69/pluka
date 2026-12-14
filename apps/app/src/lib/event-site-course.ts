import { planCourseRepository, raceRepository } from '@pluka/db';
import { createServerClient } from '@pluka/db/server';
import {
  getRaceCourseProfile,
  type CourseProfile,
  type PublicEventSite,
  type PublicSiteRace,
} from '@pluka/domain';
import { cache } from 'react';

import { publicEnv } from '@/lib/env';

/**
 * Le parcours des épreuves d'un site — profil et temps limite.
 *
 * Lu sans session, sous la clé publiable, comme le reste du site : la RLS des
 * épreuves décide (`private.user_can_read_race`). Une épreuve dont la trace
 * n'est pas encore prétraitée a un profil vide ; la page dit « À venir ».
 */
function anonymousClient() {
  const env = publicEnv();
  return createServerClient({
    url: env.NEXT_PUBLIC_SUPABASE_URL,
    publishableKey: env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
}

export const loadRaceProfile = cache(
  async (raceId: string, maxPoints: number): Promise<CourseProfile> =>
    getRaceCourseProfile(
      { repositories: { planCourse: planCourseRepository({ client: anonymousClient() }) } },
      { raceId, maxPoints },
    ),
);

export interface SiteRaceCard {
  readonly race: PublicSiteRace;
  readonly profile: CourseProfile;
  /** L'heure limite d'arrivée de l'épreuve, quand l'organisation l'a donnée. */
  readonly cutoffDatetime: string | null;
}

/** Les cartes des épreuves de l'accueil : une petite courbe et le temps limite. */
export const loadSiteRaceCards = cache(
  async (site: PublicEventSite): Promise<readonly SiteRaceCard[]> => {
    const races = raceRepository({ client: anonymousClient() });

    return Promise.all(
      site.races.map(async (race) => {
        const [profile, record] = await Promise.all([
          loadRaceProfile(race.id, 64),
          races.findById(race.id),
        ]);
        return { race, profile, cutoffDatetime: record?.cutoffDatetime ?? null };
      }),
    );
  },
);
