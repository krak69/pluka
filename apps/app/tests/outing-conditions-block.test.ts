import type { OutingConditionsPointView, OutingConditionsView } from '@pluka/domain';
import { describe, expect, it } from 'vitest';

import { outingConditionsBlock, type OutingConditionsScope } from '@/lib/conditions-format';

/**
 * Le bloc « Conditions » de la Vue d'ensemble d'une sortie — prototype
 * `sortieWxState` et `sortieWxSummary` ; 00_PRODUCT_SPEC §19.4 ;
 * WEATHER_CONDITIONS §7, §9, §38, §53, §103. Départ samedi 12 septembre 2026,
 * 08:00 à Paris, pour 3 h.
 */

const EDIT = '/sorties/outing-1?modifier=1#modifier-sortie';
const FREE: OutingConditionsScope = { linkedRace: null, editHref: EDIT };
const LINKED: OutingConditionsScope = {
  linkedRace: { participantRaceId: 'pr-1', name: 'Swiss Peaks 2026' },
  editHref: EDIT,
};

function point(
  key: string,
  label: string | null,
  km: number,
  at: string,
  patch: Partial<OutingConditionsPointView> = {},
): OutingConditionsPointView {
  return {
    pointKey: key,
    raceWaypointId: null,
    outingWaypointId: label === null ? null : key.slice(3),
    label,
    distanceKm: km,
    elapsedSeconds: null,
    routeAltitudeM: 900,
    plannedDatetime: at,
    temperatureC: 9,
    apparentTemperatureC: 7,
    precipitationProbabilityPct: 10,
    precipitationAmountMm: 0,
    windSpeedKmh: 12,
    windGustKmh: 25,
    windDirectionDeg: 270,
    weatherCode: 'overcast',
    fetchedAt: '2026-09-10T16:20:00.000Z',
    ...patch,
  };
}

function view(patch: Partial<OutingConditionsView> = {}): OutingConditionsView {
  return {
    status: 'eligible',
    notIncluded: false,
    daysToStart: 2,
    opensOn: '2026-08-29',
    horizon: 'near',
    timezone: 'Europe/Paris',
    startAt: '2026-09-12T06:00:00.000Z',
    forecast: {
      fetchedAt: '2026-09-10T16:20:00.000Z',
      completeness: 'complete',
      points: [
        point('wp-depart', 'Départ', 0, '2026-09-12T06:00:00.000Z', { temperatureC: 6.4 }),
        point('weather-mid-seg-01-01', null, 12.5, '2026-09-12T07:00:00.000Z', {
          routeAltitudeM: 1480,
          precipitationProbabilityPct: 60,
          windGustKmh: 48,
          weatherCode: 'rain',
        }),
        point('wp-arrivee', 'Arrivée', 25, '2026-09-12T09:00:00.000Z', { temperatureC: 13 }),
      ],
      nights: [],
    },
    outdated: false,
    lastFailureAt: null,
    refreshDue: false,
    attribution: {
      text: 'Weather data by Open-Meteo.com',
      url: 'https://open-meteo.com/',
      licence: 'CC BY 4.0',
      licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
    },
    ...patch,
  };
}

const CLOSED = { forecast: null, horizon: null } as const;

describe('le bloc Conditions d’une sortie', () => {
  it('sans droit, le dit d’abord, avec l’offre qui l’ouvre (04 §36 à §38)', () => {
    expect(outingConditionsBlock(view({ status: 'not_entitled', ...CLOSED }), LINKED)).toEqual({
      kind: 'unavailable',
      message: 'Les conditions prévues sur tes sorties font partie du Race Pass et du Pass Saison.',
      action: { label: 'Découvrir Race Pass', href: '/offre?course=pr-1' },
    });
    // Une sortie libre : seul le Pass Saison l'ouvre.
    expect(outingConditionsBlock(view({ status: 'not_entitled', ...CLOSED }), FREE)).toMatchObject({
      kind: 'unavailable',
      message: expect.stringContaining('sorties libres font partie du Pass Saison'),
      action: { label: 'Découvrir le Pass Saison', href: '/offre' },
    });
  });

  it('§36 — avec le Race Pass, une sortie hors des deux incluses renvoie vers le Pass Saison', () => {
    expect(
      outingConditionsBlock(view({ status: 'not_entitled', notIncluded: true, ...CLOSED }), LINKED),
    ).toEqual({
      kind: 'unavailable',
      message:
        'Les conditions sont incluses sur les deux sorties rattachées à ta course. Le Pass Saison les ouvre sur toutes tes sorties.',
      action: { label: 'Découvrir le Pass Saison', href: '/offre' },
    });
  });

  it('jour, heure ou durée manquants : la phrase et le chemin pour les ajouter', () => {
    expect(outingConditionsBlock(view({ status: 'missing_date', ...CLOSED }), FREE)).toEqual({
      kind: 'unavailable',
      message: 'Ajoute une date pour voir les conditions prévues.',
      action: { label: 'Ajouter une date', href: EDIT },
    });
    expect(outingConditionsBlock(view({ status: 'missing_time', ...CLOSED }), FREE)).toEqual({
      kind: 'unavailable',
      message: 'Ajoute ton heure de départ pour voir les conditions le long de ta sortie.',
      action: { label: 'Ajouter mon heure de départ', href: EDIT },
    });
    expect(outingConditionsBlock(view({ status: 'missing_duration', ...CLOSED }), FREE)).toEqual({
      kind: 'unavailable',
      message: 'Ajoute ta durée visée pour voir les conditions le long de ta sortie.',
      action: { label: 'Ajouter ma durée visée', href: EDIT },
    });
    // Une sortie qui ne se modifie pas n'envoie nulle part.
    expect(
      outingConditionsBlock(view({ status: 'missing_date', ...CLOSED }), {
        ...FREE,
        editHref: null,
      }),
    ).toMatchObject({ action: null });
  });

  it('§7 — avant J-14, le jour d’ouverture, sans aucune tendance ; passée, rien de rétroactif', () => {
    expect(outingConditionsBlock(view({ status: 'too_early', ...CLOSED }), FREE)).toEqual({
      kind: 'unavailable',
      message:
        'Conditions disponibles à partir du samedi 29 août, à J-14. PLUKA n’affiche aucune tendance avant cette échéance.',
      action: null,
    });
    expect(outingConditionsBlock(view({ status: 'past', ...CLOSED }), FREE)).toEqual({
      kind: 'unavailable',
      message: 'Cette sortie est passée : PLUKA n’affiche pas de prévision rétroactive.',
      action: null,
    });
  });

  it('en tête : horaires, température mini → maxi, pluie, rafales', () => {
    const block = outingConditionsBlock(view(), FREE);

    expect(block).toMatchObject({
      kind: 'forecast',
      when: 'sam. 12 sept. · 08:00 → 11:00',
      horizon: 'Prévision rapprochée',
      updated: 'jeu. 10 sept. à 18:20',
      notices: [],
      range: '6 → 13 °C',
      // Une probabilité, sans seuil de « pluie probable » (§38).
      rain: 'Pluie jusqu’à 60 %',
      gust: 'Rafales jusqu’à 48 km/h',
      nights: [],
    });
  });

  it('« Voir sur le parcours » : chaque point, et ceux posés sur la trace, sans nom inventé', () => {
    const block = outingConditionsBlock(view(), FREE);
    if (block.kind !== 'forecast') throw new Error('prévision attendue');

    expect(block.rows.map((row) => [row.eta, row.name, row.meta])).toEqual([
      ['08:00', 'Départ', 'km 0 · 900 m'],
      // Intl sépare les milliers d'une espace fine insécable.
      ['09:00', 'Sur le parcours', 'km 12,5 · 1 480 m'],
      ['11:00', 'Arrivée', 'km 25 · 900 m'],
    ]);
    expect(block.rows[1]).toMatchObject({
      icon: 'CloudRain',
      temperature: '9 °C',
      detail: 'Pluie · ressenti 7 °C · pluie 60 % · vent 12 km/h O',
    });
  });

  it('§54 — une mesure absente reste absente', () => {
    const block = outingConditionsBlock(
      view({
        forecast: {
          fetchedAt: '2026-09-10T16:20:00.000Z',
          completeness: 'partial',
          points: [
            point('wp-depart', 'Départ', 0, '2026-09-12T06:00:00.000Z', {
              temperatureC: null,
              apparentTemperatureC: null,
              windGustKmh: null,
              weatherCode: null,
              windDirectionDeg: null,
            }),
          ],
          nights: [],
        },
      }),
      FREE,
    );

    expect(block).toMatchObject({
      kind: 'forecast',
      range: null,
      notices: [expect.stringContaining('Certains points n’ont pas encore de prévision')],
    });
    if (block.kind !== 'forecast') throw new Error('prévision attendue');
    expect(block.rows[0]).toMatchObject({
      icon: null,
      temperature: '—',
      detail: 'ressenti — · pluie 10 % · vent 12 km/h',
    });
  });

  it('§103 — une sortie modifiée attend sa nouvelle prévision ; un échec ne cache pas la précédente', () => {
    expect(outingConditionsBlock(view({ forecast: null, outdated: true }), FREE)).toEqual({
      kind: 'waiting',
      message: 'Ta sortie a changé : PLUKA recalcule les conditions sur tes nouveaux horaires.',
    });
    expect(outingConditionsBlock(view({ forecast: null }), FREE)).toMatchObject({
      kind: 'waiting',
      message: expect.stringContaining('PLUKA prépare la prévision'),
    });
    expect(
      outingConditionsBlock(view({ lastFailureAt: '2026-09-10T17:00:00.000Z' }), FREE),
    ).toMatchObject({
      kind: 'forecast',
      notices: [
        'La dernière mise à jour a échoué à 19:00 : la prévision affichée reste la précédente.',
      ],
    });
  });
});
