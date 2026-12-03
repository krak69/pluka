import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { TargetInput } from '@/components/target-input';
import { averagePace, clockInputSeconds, paceFigures, paceNote } from '@/lib/pace';

/**
 * Lecture d'allure d'une durée saisie — 00_PRODUCT_SPEC §9.1 (objectif d'une
 * course) et §19.1 (durée visée d'une sortie).
 *
 * Une division et le km-effort de REPERE_PLUKA §3.1 : rien n'est deviné quand
 * la distance, la durée ou le D+ manquent, et rien de plus n'est envoyé.
 */

function fieldNames(markup: string): readonly string[] {
  return [
    ...new Set(
      [...markup.matchAll(/<(?:input|select|textarea)\b[^>]*\bname="([^"]+)"/g)].map(
        (match) => match[1] as string,
      ),
    ),
  ].sort();
}

describe('averagePace', () => {
  it('dit l’allure, la vitesse et l’allure à l’effort qu’une durée demande', () => {
    // 26,4 km et 1 150 m D+ en 4 h 40 : 37,9 km-effort (REPERE_PLUKA §3.1).
    const pace = averagePace(26.4, 1150, 4 * 3600 + 40 * 60);

    expect(pace).not.toBeNull();
    expect(pace?.effortKm).toBeCloseTo(37.9, 6);
    expect(paceFigures(pace!)).toEqual([
      { key: 'Allure moyenne', value: '10:36', unit: '/km' },
      { key: 'Vitesse moyenne', value: '5,7', unit: 'km/h' },
      { key: 'Distance à l’effort', value: '37,9', unit: 'km-effort' },
      { key: 'Allure à l’effort', value: '7:23', unit: '/km-effort' },
    ]);
    // À plat, l'allure à l'effort est l'allure tout court.
    const flat = averagePace(10, 0, 3600);
    expect(flat?.secondsPerKm).toBe(360);
    expect(flat?.secondsPerEffortKm).toBe(360);
  });

  it('ne devine ni allure sans distance ou sans durée, ni effort sans D+', () => {
    expect(averagePace(null, 1150, 16800)).toBeNull();
    expect(averagePace(0, 0, 16800)).toBeNull();
    expect(averagePace(26.4, 1150, null)).toBeNull();
    expect(averagePace(26.4, 1150, 0)).toBeNull();

    const noGain = averagePace(26.4, null, 16800);
    expect(noGain?.effortKm).toBeNull();
    expect(paceFigures(noGain!).map((figure) => figure.key)).toEqual([
      'Allure moyenne',
      'Vitesse moyenne',
    ]);
    expect(paceNote(noGain!, 'l’objectif')).toBe('Moyennes sur l’objectif, arrêts compris.');
  });
});

describe('clockInputSeconds', () => {
  it('relit un objectif HH:MM comme le serveur l’accepte, sans le valider à sa place', () => {
    expect(clockInputSeconds('13:30')).toBe(48600);
    expect(clockInputSeconds('03:30')).toBe(12600);
    expect(clockInputSeconds(' 12:30 ')).toBe(45000);
    // Un ultra de plusieurs jours : trois chiffres d'heures.
    expect(clockInputSeconds('100:05')).toBe(360300);
    expect(clockInputSeconds('13h30')).toBeNull();
    expect(clockInputSeconds('13:75')).toBeNull();
    expect(clockInputSeconds('13:3')).toBeNull();
    expect(clockInputSeconds('0:00')).toBeNull();
    expect(clockInputSeconds('')).toBeNull();
  });
});

describe('TargetInput', () => {
  const race = { distanceKm: 42.2, elevationGainM: 2400 };

  it('relit l’objectif saisi sur la distance et le D+ officiels', () => {
    const markup = renderToStaticMarkup(
      <TargetInput
        id="objective-target"
        label="Objectif"
        hint="HH:MM"
        defaultValue="13:30"
        race={race}
      />,
    );

    // 42,2 km et 2 400 m D+ en 13 h 30 : 66,2 km-effort.
    expect(markup).toContain(
      '<dt>Allure moyenne</dt><dd>19:12 <span class="pace-readout-unit">/km</span>',
    );
    expect(markup).toContain(
      '<dt>Vitesse moyenne</dt><dd>3,1 <span class="pace-readout-unit">km/h</span>',
    );
    expect(markup).toContain(
      '<dt>Distance à l’effort</dt><dd>66,2 <span class="pace-readout-unit">km-effort</span>',
    );
    expect(markup).toContain(
      '<dt>Allure à l’effort</dt><dd>12:14 <span class="pace-readout-unit">/km-effort</span>',
    );
    expect(markup).toContain('Moyennes sur l’objectif, arrêts compris.');
    // Une lecture, pas un champ : seul l'objectif part.
    expect(fieldNames(markup)).toEqual(['target']);
    expect(markup).toContain('value="13:30"');
  });

  it('se tait tant que la saisie n’est pas un objectif, ou sans l’épreuve', () => {
    const empty = renderToStaticMarkup(
      <TargetInput id="t" label="Objectif" hint="HH:MM" race={race} />,
    );
    const partial = renderToStaticMarkup(
      <TargetInput id="t" label="Objectif" hint="HH:MM" defaultValue="13:" race={race} />,
    );
    const unknownRace = renderToStaticMarkup(
      <TargetInput id="t" label="Objectif" hint="HH:MM" defaultValue="13:30" race={null} />,
    );

    for (const markup of [empty, partial, unknownRace]) {
      expect(markup).not.toContain('pace-readout');
      expect(fieldNames(markup)).toEqual(['target']);
    }
  });

  it('sans D+ officiel, l’allure et la vitesse seulement', () => {
    const markup = renderToStaticMarkup(
      <TargetInput
        id="t"
        label="Objectif"
        hint="HH:MM"
        defaultValue="04:00"
        race={{ distanceKm: 30, elevationGainM: null }}
      />,
    );

    expect(markup).toContain('<dt>Allure moyenne</dt><dd>8:00');
    expect(markup).not.toContain('km-effort');
  });
});
