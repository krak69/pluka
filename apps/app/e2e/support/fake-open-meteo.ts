import { createServer, type Server } from 'node:http';

/**
 * Un faux Open-Meteo, local, pour les Conditions des tests de bout en bout.
 *
 * Le worker garde son vrai adaptateur (requête, lecture, projection sur les
 * passages) ; seule l'adresse du fournisseur change (`OPEN_METEO_BASE_URL`).
 * La réponse a la forme de l'API publique : une série horaire par lieu, entre
 * `start_hour` et `end_hour`. Les valeurs sont fixes, sauf la température qui
 * baisse avec l'altitude demandée : un point haut se lit plus froid.
 */

export const FAKE_OPEN_METEO_PORT = 3199;
export const FAKE_OPEN_METEO_URL = `http://127.0.0.1:${FAKE_OPEN_METEO_PORT}/v1/forecast`;

const HOUR = 3600;

/** « 2026-12-26T05:00 », en UTC. */
function seconds(hour: string): number {
  return Date.parse(`${hour}:00Z`) / 1000;
}

function location(latitude: number, longitude: number, elevation: number | null, times: number[]) {
  const temperature = Math.round((14 - (elevation ?? 1000) / 150) * 10) / 10;
  const constant = (value: number) => times.map(() => value);
  return {
    latitude,
    longitude,
    elevation,
    hourly: {
      time: times,
      temperature_2m: constant(temperature),
      apparent_temperature: constant(Math.round((temperature - 3) * 10) / 10),
      weather_code: constant(3),
      wind_speed_10m: constant(15),
      wind_direction_10m: constant(270),
      precipitation_probability: constant(20),
      precipitation: constant(0.2),
      wind_gusts_10m: constant(35),
    },
  };
}

export function startFakeOpenMeteo(): Promise<Server> {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', FAKE_OPEN_METEO_URL);
    const list = (name: string) => (url.searchParams.get(name) ?? '').split(',').filter(Boolean);
    const latitudes = list('latitude').map(Number);
    const longitudes = list('longitude').map(Number);
    const elevations = list('elevation').map(Number);
    const start = seconds(url.searchParams.get('start_hour') ?? '');
    const end = seconds(url.searchParams.get('end_hour') ?? '');
    if (latitudes.length === 0 || Number.isNaN(start) || Number.isNaN(end)) {
      response.writeHead(400).end();
      return;
    }

    const times: number[] = [];
    for (let time = start; time <= end; time += HOUR) times.push(time);
    const locations = latitudes.map((latitude, index) =>
      location(latitude, longitudes[index] ?? 0, elevations[index] ?? null, times),
    );
    response.writeHead(200, { 'content-type': 'application/json' });
    // Comme l'API publique : un seul lieu, un objet ; plusieurs, une liste.
    response.end(JSON.stringify(locations.length === 1 ? locations[0] : locations));
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(FAKE_OPEN_METEO_PORT, '127.0.0.1', () => {
      // Le serveur vit autant que le processus des tests, sans le retenir.
      server.unref();
      resolve(server);
    });
  });
}
