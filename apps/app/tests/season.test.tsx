import type { SeasonRace, SeasonView } from '@pluka/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { SeasonYears } from '@/app/(shell)/saison/season-view';
import { memoryLine, raceMeta, startParts } from '@/lib/season';

/**
 * Ma saison — 00_PRODUCT_SPEC §11 ; 04_ENTITLEMENTS §50 ; décisions du
 * 2026-12-04. Nous sommes le 4 décembre 2026.
 */
vi.mock('@/app/(shell)/saison/actions', () => ({
  setPreparationReadyAction: async () => undefined,
}));
vi.mock('@/app/(shell)/bibliotheque/strategies/actions', () => ({
  keepStrategyAction: async () => undefined,
}));

const NOW = new Date('2026-12-04T10:00:00.000Z');

function race(patch: Partial<SeasonRace>): SeasonRace {
  return {
    participantRaceId: 'pr-1',
    name: 'Saintélyon',
    startDatetime: '2026-12-16T23:00:00Z',
    timezone: 'Europe/Paris',
    distanceKm: 80,
    elevationGainM: 2000,
    state: 'preparing',
    raceDayReached: false,
    hasPlan: true,
    targetDurationSeconds: 12 * 3600 + 30 * 60,
    result: null,
    memory: null,
    ...patch,
  };
}

/** Intl sépare les milliers d'une espace fine insécable. */
const plain = (text: string) => text.replace(/ /g, ' ');

function render(races: readonly SeasonRace[]): string {
  const view: SeasonView = {
    memoryOpen: true,
    years: [
      {
        year: 2026,
        races,
        counts: { total: races.length, closed: 1, preparing: 1, toPrepare: 0 },
      },
    ],
  };
  return renderToStaticMarkup(<SeasonYears view={view} now={NOW} />);
}

describe('ce que dit chaque course', () => {
  it('la date dans le fuseau de la course', () => {
    // 23 h UTC le 16 : déjà le 17 à Lyon.
    expect(startParts(race({}))).toEqual({ day: '17', month: 'déc.' });
  });

  it('à venir : l’échéance et l’objectif ; close : le résultat', () => {
    expect(plain(raceMeta(race({}), NOW))).toBe(
      '80 km · 2 000 m D+ · dans 13 jours · objectif 12 h 30',
    );
    expect(
      plain(
        raceMeta(
          race({ raceDayReached: true, result: { status: 'finisher', durationSeconds: 18720 } }),
          NOW,
        ),
      ),
    ).toBe('80 km · 2 000 m D+ · Finisher en 5:12:00');
    expect(plain(raceMeta(race({ result: { status: 'dns', durationSeconds: null } }), NOW))).toBe(
      '80 km · 2 000 m D+ · Non-partant',
    );
  });

  it('la mémoire : ce qu’il changerait, et ses cibles Nutrition', () => {
    expect(
      memoryLine({
        note: { kind: 'change', text: 'Manger plus après 8 h' },
        nutrition: { carbsGPerHour: 70, hydrationMlPerHour: 500, sodiumMgPerHour: 600 },
      }),
    ).toBe(
      'Tu changerais : « Manger plus après 8 h » · Stratégie Nutrition : 70 g/h, 500 ml/h, 600 mg de sodium/h',
    );
  });
});

describe('l’écran Ma saison', () => {
  it('sans course : trouver la première', () => {
    const markup = renderToStaticMarkup(
      <SeasonYears view={{ memoryOpen: false, years: [] }} now={NOW} />,
    );
    expect(markup).toContain('Ta saison commence par une course');
    expect(markup).toContain('href="/recherche"');
  });

  it('l’année, ses chiffres, puis ses courses', () => {
    const markup = render([race({})]);
    expect(markup).toContain('>2026</h2>');
    expect(markup).toContain('1 course · 1 terminée · 1 en préparation · 0 à préparer');
    expect(markup).toContain('En préparation');
  });

  it('en préparation : continuer, ou se déclarer prêt', () => {
    const markup = render([race({})]);
    expect(markup).toContain('href="/courses/pr-1/plan"');
    expect(markup).toContain('Continuer ma préparation');
    expect(markup).toContain('Ma préparation est prête');
    expect(markup).toContain('name="ready" value="1"');
  });

  it('prête : revenir sur la déclaration', () => {
    const markup = render([race({ state: 'ready' })]);
    expect(markup).toContain('Prête');
    expect(markup).toContain('Pas encore prête');
    expect(markup).toContain('name="ready" value="0"');
  });

  it('sans Plan : démarrer, sans déclaration possible', () => {
    const markup = render([race({ state: 'to_prepare', hasPlan: false })]);
    expect(markup).toContain('href="/courses/pr-1/objectif"');
    expect(markup).toContain('Démarrer la préparation');
    expect(markup).not.toContain('name="ready"');
  });

  it('le jour venu, sans bilan : le faire', () => {
    const markup = render([race({ raceDayReached: true })]);
    expect(markup).toContain('href="/courses/pr-1/apres-course"');
    expect(markup).toContain('Faire mon bilan');
    expect(markup).not.toContain('name="ready"');
  });

  it('close : voir le bilan, et ce qui en a été retenu', () => {
    const markup = render([
      race({
        state: 'finished',
        raceDayReached: true,
        result: { status: 'finisher', durationSeconds: 18720 },
        memory: { note: { kind: 'repeat', text: 'Bâtons indispensables' }, nutrition: null },
      }),
    ]);
    expect(markup).toContain('Terminée');
    expect(markup).toContain('Voir mon bilan');
    expect(markup).toContain('Tu referais : « Bâtons indispensables »');
  });

  it('une stratégie Nutrition retenue : la réutiliser (Pass Saison, 04 §49)', () => {
    const markup = render([
      race({
        state: 'finished',
        raceDayReached: true,
        result: { status: 'finisher', durationSeconds: 18720 },
        memory: {
          note: null,
          nutrition: { carbsGPerHour: 70, hydrationMlPerHour: 500, sodiumMgPerHour: 600 },
        },
      }),
    ]);
    expect(markup).toContain('Réutiliser cette stratégie');
    expect(markup).toContain('name="then" value="apply"');
    // Sans stratégie retenue, ou mémoire verrouillée : pas de réutilisation.
    expect(render([race({ state: 'dnf', raceDayReached: true, memory: 'locked' })])).not.toContain(
      'Réutiliser',
    );
  });

  it('sans Pass Saison : la mémoire verrouillée', () => {
    const markup = render([race({ state: 'dnf', raceDayReached: true, memory: 'locked' })]);
    expect(markup).toContain('fait partie du Pass Saison');
    expect(markup).toContain('href="/offre"');
  });
});
