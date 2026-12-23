import type { OutingFeedbackView } from '@pluka/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { OutingFeedback } from '@/app/(shell)/sorties/[outingId]/outing-feedback';
import { adjustmentRow, feedbackOpensOn, feedbackSummary } from '@/lib/outing-feedback';

/**
 * Le retour d'une sortie test — 00_PRODUCT_SPEC §19.5 ; prototype
 * `sortieReview` ; AC-OUT-08 : proposer, ne jamais appliquer sans le coureur.
 */
vi.mock('@/app/(shell)/sorties/[outingId]/feedback-actions', () => ({
  saveOutingFeedbackAction: async () => undefined,
  applyOutingFeedbackAction: async () => undefined,
}));

const OUTING = 'outing-1';
const FEEDBACK = {
  outingId: OUTING,
  strategyEase: 'hard',
  ateEnough: 'not_enough',
  drankEnough: null,
  digestion: 'good',
  notes: 'Un gel de plus',
  raceChangesAppliedAt: null,
  updatedAt: '2026-09-10T09:00:00.000Z',
} as const;

function view(patch: Partial<OutingFeedbackView> = {}): OutingFeedbackView {
  return {
    status: 'open',
    opensOn: null,
    race: { participantRaceId: 'pr-1', name: 'Les 9 clochers' },
    canRecord: true,
    feedback: null,
    adjustments: [],
    applyBlocked: null,
    ...patch,
  };
}

function render(patch: Partial<OutingFeedbackView>, step?: string, error?: string): string {
  return renderToStaticMarkup(
    <OutingFeedback outingId={OUTING} view={view(patch)} step={step} error={error} />,
  );
}

describe('le vocabulaire du retour', () => {
  it('résume les réponses données, sans celles laissées vides', () => {
    expect(feedbackSummary(FEEDBACK)).toBe(
      'Stratégie : difficile à suivre · Mangé : pas assez · Digestion : bonne',
    );
  });

  it('dit d’où vient chaque ajustement', () => {
    expect(
      adjustmentRow({
        kind: 'carbs',
        source: 'outing',
        direction: null,
        current: 75,
        proposed: 85,
      }),
    ).toEqual({
      key: 'carbs',
      label: 'Glucides par heure',
      detail: '85 g sur ta sortie, 75 g sur ta course.',
      value: 85,
      unit: 'g',
    });
    expect(
      adjustmentRow({
        kind: 'hydration',
        source: 'feedback',
        direction: 'more',
        current: 550,
        proposed: 550,
      }).detail,
    ).toBe(
      'Tu as répondu « pas assez » : 550 ml aujourd’hui sur ta course. À toi de choisir la nouvelle cible.',
    );
    expect(
      adjustmentRow({ kind: 'products', source: 'outing', added: ['Compote'], removed: ['Barre'] }),
    ).toMatchObject({
      label: 'Reprendre les produits de ta sortie',
      detail: 'Ajoutés sur ta sortie : Compote · retirés : Barre',
      value: null,
    });
  });

  it('le jour d’ouverture, en toutes lettres', () => {
    expect(feedbackOpensOn('2026-09-12')).toBe('samedi 12 septembre');
  });
});

describe('le bloc du retour sur la vue d’ensemble', () => {
  it('rien sur une sortie libre, avant son jour, ou sans droit ni retour', () => {
    expect(render({ status: 'not_linked', race: null })).toBe('');
    expect(render({ status: 'too_early', opensOn: '2026-09-12' })).toBe('');
    expect(render({ canRecord: false })).toBe('');
  });

  it('le jour venu, un bandeau invite au retour', () => {
    const markup = render({});
    expect(markup).toContain('Comment ça s’est passé');
    expect(markup).toContain('ajuster ta stratégie Les 9 clochers');
    expect(markup).toContain(`href="/sorties/${OUTING}?retour=1#retour"`);
  });

  it('le questionnaire : quatre questions, une note, les réponses déjà données cochées', () => {
    const markup = render({ feedback: FEEDBACK }, '1');
    expect(markup.match(/<fieldset/g)).toHaveLength(4);
    expect(markup).toContain('name="notes"');
    expect(markup).toContain(`checked="" value="hard"`);
    expect(markup).toContain('Un gel de plus');
    expect(markup).toContain('Rien ne sera modifié sans ton accord');
  });

  it('les ajustements proposés : à confirmer, ou à laisser', () => {
    const markup = render({
      feedback: FEEDBACK,
      adjustments: [
        { kind: 'carbs', source: 'feedback', direction: 'more', current: 75, proposed: 75 },
      ],
    });
    expect(markup).toContain('Ajustements proposés pour Les 9 clochers');
    expect(markup).toContain('name="apply-carbs"');
    expect(markup).toContain('name="value-carbs"');
    expect(markup).toContain('value="75"');
    expect(markup).toContain('Appliquer à Les 9 clochers');
    expect(markup).toContain('Garder ma stratégie telle quelle');
    expect(markup).toContain('Rien n’est appliqué sans ta confirmation');
  });

  it('rien à changer, pas de stratégie sur la course, ou pas le droit de la régler', () => {
    expect(render({ feedback: FEEDBACK })).toContain('Ta stratégie a bien tenu');
    expect(render({ feedback: FEEDBACK, applyBlocked: 'no_strategy' })).toContain(
      'pas de stratégie Nutrition active',
    );
    const locked = render({ feedback: FEEDBACK, applyBlocked: 'not_entitled' });
    expect(locked).toContain('Race Pass et du Pass Saison');
    expect(locked).not.toContain('Appliquer à');
  });

  it('appliqués : le dit, et mène à la stratégie de la course', () => {
    const markup = render(
      { feedback: { ...FEEDBACK, raceChangesAppliedAt: '2026-09-10T10:00:00.000Z' } },
      'applique',
    );
    expect(markup).toContain('Stratégie Les 9 clochers mise à jour');
    expect(markup).toContain('href="/courses/pr-1/plan#nutrition"');
    expect(markup).not.toContain('Modifier mon retour');
  });

  it('une erreur d’envoi est annoncée', () => {
    expect(render({ feedback: FEEDBACK }, '1', 'vide')).toContain('role="alert"');
  });
});
