import type { PaceNote, PlanOverview } from '@pluka/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { PaceNotesCard, PaceNotesCourseChanged } from '@/components/pace-notes';
import { formatChrono, paceNotesView, paceStrips, racePaceNotesMeta } from '@/lib/pace-notes';

/**
 * PaceNotes — 00_PRODUCT_SPEC §19.2 ; 04_ENTITLEMENTS §42.2 ; PLAN_ENGINE §64.1.
 *
 * La carte et le bracelet, partagés par le Plan d'une sortie et celui d'une
 * course : rien n'y est recalculé, l'aperçu Free n'imprime rien.
 */

function fieldNames(markup: string): readonly string[] {
  return [
    ...new Set(
      [...markup.matchAll(/<(?:input|select|textarea)[^>]*name="([^"]+)"/g)].map(
        (match) => match[1] as string,
      ),
    ),
  ].sort();
}

describe('PaceNotes', () => {
  /** 2,4 km : un km plat, un km qui monte, 400 m de descente. */
  const notes: readonly PaceNote[] = [
    {
      index: 1,
      startMeters: 0,
      endMeters: 1000,
      distanceMeters: 1000,
      elevationGainMeters: 0,
      elevationLossMeters: 0,
      movingSeconds: 360,
      stopSeconds: 0,
      elapsedAtEndSeconds: 360,
      paceSecondsPerKm: 360,
    },
    {
      index: 2,
      startMeters: 1000,
      endMeters: 2000,
      distanceMeters: 1000,
      elevationGainMeters: 120,
      elevationLossMeters: 5,
      movingSeconds: 720,
      stopSeconds: 0,
      elapsedAtEndSeconds: 1080,
      paceSecondsPerKm: 720,
    },
    {
      index: 3,
      startMeters: 2000,
      endMeters: 2400,
      distanceMeters: 400,
      elevationGainMeters: 0,
      elevationLossMeters: 60,
      movingSeconds: 120,
      stopSeconds: 0,
      elapsedAtEndSeconds: 1200,
      paceSecondsPerKm: 300,
    },
  ];
  const points = [
    { name: 'Fontaine', distanceKm: 1 },
    { name: 'Col', distanceKm: 2.2 },
  ];

  it('met en mots ce que le moteur a calculé, sans rien recalculer', () => {
    const view = paceNotesView(notes, {
      points,
      startAt: '2027-05-08T05:30:00.000Z',
      timezone: 'Europe/Paris',
    });

    expect(
      view?.rows.map((row) => [row.km, row.partial, row.pace, row.elapsed, row.clock]),
    ).toEqual([
      ['1', null, '6:00', '0:06:00', '07:36'],
      ['2', null, '12:00', '0:18:00', '07:48'],
      ['3', '0,4 km', '5:00', '0:20:00', '07:50'],
    ]);
    expect(view?.rows.map((row) => row.relief)).toEqual(['—', '+120/−5 m', '−60 m']);
    // Un point au km 1 pile tombe à la fin du km 1, pas au début du 2.
    expect(view?.rows.map((row) => row.points)).toEqual([['Fontaine'], [], ['Col']]);
    expect(view?.rows.map((row) => row.share)).toEqual([0.5, 1, 300 / 720]);
    expect(view?.fastest.km).toBe('3');
    expect(view?.slowest.km).toBe('2');
  });

  it('sans départ fixé, des temps depuis le départ et pas d’heure', () => {
    const view = paceNotesView(notes, { points: [], startAt: null, timezone: 'Europe/Paris' });

    expect(view?.timed).toBe(false);
    expect(view?.rows.every((row) => row.clock === null)).toBe(true);
    expect(paceNotesView([], { points: [], startAt: null, timezone: 'Europe/Paris' })).toBeNull();
    // Le bracelet se découpe en bandes de vingt kilomètres, la dernière plus courte.
    expect(paceStrips([...Array(45).keys()]).map((strip) => strip.length)).toEqual([20, 20, 5]);
    // Un ultra ne repasse pas à zéro après 24 h.
    expect(formatChrono(30 * 3600 + 12 * 60 + 5)).toBe('30:12:05');
  });

  it('se lit en tableau, et propose le bracelet à imprimer', () => {
    const view = paceNotesView(notes, {
      points,
      startAt: '2027-05-08T05:30:00.000Z',
      timezone: 'Europe/Paris',
    });
    const markup = renderToStaticMarkup(
      <PaceNotesCard
        view={view!}
        title="Reco du col"
        meta="2,4 km · 120 m D+"
        basis="ta durée visée"
      />,
    );

    expect(markup).toContain('<h2 id="pn-title" class="pn-title">PaceNotes</h2>');
    expect(markup).toContain('<th scope="col">Allure /km</th>');
    expect(markup).toContain('<th scope="col">Heure</th>');
    expect(markup.match(/<th scope="row"/g)).toHaveLength(3);
    expect(markup).toContain('Imprimer le bracelet');
    // La barre est un repère visuel : le chiffre reste dans le texte.
    expect(markup).toContain('<span class="pn-bar" aria-hidden="true">');
    expect(fieldNames(markup)).toEqual([]);
  });

  it('dit l’arrêt du kilomètre sous son temps, et sur le bracelet', () => {
    const withStop: readonly PaceNote[] = notes.map((note) =>
      note.index === 2 ? { ...note, stopSeconds: 600, elapsedAtEndSeconds: 1680 } : note,
    );
    const view = paceNotesView(withStop, { points, startAt: null, timezone: 'Europe/Paris' });

    expect(view?.rows.map((row) => row.stop)).toEqual([null, '10 min d’arrêt', null]);
    // L'allure reste celle du mouvement : l'arrêt ne la touche pas.
    expect(view?.rows[1]?.pace).toBe('12:00');
    expect(view?.rows[1]?.elapsed).toBe('0:28:00');

    const markup = renderToStaticMarkup(
      <PaceNotesCard view={view!} title="Les 9 clochers" meta="" basis="ton Plan" />,
    );
    expect(markup).toContain('<span class="pn-stop">dont 10 min d’arrêt</span>');
  });

  it('en aperçu, un kilomètre, ce qui suit et où le débloquer — ni bracelet ni résumé', () => {
    const view = paceNotesView(notes.slice(0, 1), {
      points,
      startAt: '2027-05-08T05:30:00.000Z',
      timezone: 'Europe/Paris',
    });
    const markup = renderToStaticMarkup(
      <PaceNotesCard
        view={view!}
        title="Les 9 clochers"
        meta=""
        basis="ton Plan"
        locked={{ remainingKm: 41, href: '/offre?course=abc' }}
      />,
    );

    expect(markup.match(/<th scope="row"/g)).toHaveLength(1);
    expect(markup).toContain(
      'Les 41 kilomètres suivants, et le bracelet à imprimer, sont inclus dans le Race Pass.',
    );
    expect(markup).toContain('href="/offre?course=abc"');
    expect(markup).not.toContain('Imprimer le bracelet');
    expect(markup).not.toContain('pn-summary');
    expect(markup).not.toContain('pn-bar');
  });

  it('parcours modifié : ni tableau ni bracelet, la mise à jour du Plan d’abord', () => {
    const markup = renderToStaticMarkup(<PaceNotesCourseChanged />);

    expect(markup).toContain('Mets ton Plan à jour');
    expect(markup).not.toContain('<table');
    expect(markup).not.toContain('Imprimer le bracelet');
  });

  it('écrit l’en-tête du bracelet d’une course depuis le Plan', () => {
    const overview = {
      startAt: '2027-06-19T02:00:00.000Z',
      timezone: 'Europe/Paris',
      finishElapsedSeconds: 13 * 3600 + 42 * 60,
      points: [
        { distanceKm: 0, gainFromStartM: 0 },
        { distanceKm: 42.2, gainFromStartM: 2400 },
      ],
    } as unknown as PlanOverview;

    expect(racePaceNotesMeta(overview)).toBe(
      '42,2 km · 2\u202f400 m D+ · samedi 19 juin · départ 04:00 · Plan 13 h 42',
    );
    // Sans D+ mesuré, l'en-tête se tait plutôt que d'écrire zéro.
    const unmeasured = {
      ...overview,
      points: [{ distanceKm: 42.2, gainFromStartM: null }],
    } as unknown as PlanOverview;
    expect(racePaceNotesMeta(unmeasured)).toBe(
      '42,2 km · samedi 19 juin · départ 04:00 · Plan 13 h 42',
    );
  });
});
