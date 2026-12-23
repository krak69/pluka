import type { PostRaceView } from '@pluka/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { PostRaceReview } from '@/app/(shell)/courses/[participantRaceId]/apres-course/post-race-review';
import { formatChrono, gapLabel, parseChrono, startDayLabel } from '@/lib/post-race';

/**
 * Le bilan après-course — 00_PRODUCT_SPEC §23 ; 04_ENTITLEMENTS §47 ;
 * AC-POST-01, AC-POST-02 ; décisions du 2026-12-04.
 */
vi.mock('@/app/(shell)/courses/[participantRaceId]/apres-course/actions', () => ({
  savePostRaceAction: async () => undefined,
  sendPlukaFeedbackAction: async () => undefined,
}));

const REVIEW = {
  id: 'review-1',
  participantRaceId: 'pr-1',
  resultStatus: 'finisher',
  actualDurationSeconds: 12 * 3600 + 41 * 60 + 8,
  overallFeeling: 'good',
  planAccuracy: 'optimistic',
  nutritionFeedback: null,
  assistanceFeedback: null,
  equipmentFeedback: null,
  repeatSameText: null,
  changeText: 'Partir moins vite',
  privateNote: 'Genou gauche',
  helpedMost: ['nutrition', 'plan'],
  plukaFeedback: null,
  updatedAt: '2026-06-20T19:00:00.000Z',
} as const;

function view(patch: Partial<PostRaceView> = {}): PostRaceView {
  return {
    participantRaceId: 'pr-1',
    raceName: 'Les 9 clochers',
    startDatetime: '2026-06-20T04:00:00Z',
    timezone: 'Europe/Paris',
    status: 'open',
    startDay: '2026-06-20',
    targetDurationSeconds: 12 * 3600 + 30 * 60,
    canEditAdvanced: true,
    ask: { nutrition: true, assistance: false },
    review: null,
    ...patch,
  };
}

function render(
  patch: Partial<PostRaceView>,
  editing = false,
  saved = false,
  pluka?: { readonly mode?: string; readonly error?: string },
): string {
  return renderToStaticMarkup(
    <PostRaceReview
      view={view(patch)}
      editing={editing}
      saved={saved}
      error={pluka?.error}
      pluka={pluka?.mode}
    />,
  );
}

describe('le chrono et l’écart', () => {
  it('se saisit en h:mm:ss ou h:mm, au-delà de 24 h pour un ultra', () => {
    expect(parseChrono('12:41:08')).toBe(45668);
    expect(parseChrono(' 5:12 ')).toBe(18720);
    expect(parseChrono('26h05')).toBe(93900);
    expect(parseChrono('')).toBeNull();
    expect(parseChrono('12:75')).toBe('invalid');
    expect(parseChrono('vite')).toBe('invalid');
    expect(formatChrono(93908)).toBe('26:05:08');
  });

  it('l’écart est une comparaison, pas un verdict', () => {
    expect(gapLabel(45668, 45000)).toBe('+11 min');
    expect(gapLabel(41100, 45000)).toBe('−1 h 05');
    expect(gapLabel(45020, 45000)).toBe('Pile à l’objectif');
  });

  it('le jour du départ, en toutes lettres', () => {
    expect(startDayLabel('2026-06-20')).toBe('samedi 20 juin');
  });
});

describe('l’écran du bilan', () => {
  it('avant le départ, il dit quand il s’ouvrira, sans formulaire', () => {
    const markup = render({ status: 'too_early' });
    expect(markup).toContain('Ton bilan s’ouvrira le samedi 20 juin');
    expect(markup).not.toContain('<form');
  });

  it('le questionnaire complet : résultat requis, temps, questions de la course', () => {
    const markup = render({});
    expect(markup.match(/name="resultStatus"/g)).toHaveLength(4);
    expect(markup).toContain('required=""');
    expect(markup).toContain('name="chrono"');
    expect(markup).toContain('Ton objectif était 12 h 30');
    expect(markup).toContain('name="advanced" value="1"');
    expect(markup).toContain('name="nutritionFeedback"');
    expect(markup).not.toContain('name="assistanceFeedback"');
    expect(markup).toContain('name="privateNote"');
    expect(markup).toContain('Ton bilan reste privé');
  });

  it('sans Race Pass ni Pass Saison : statut et temps, le reste verrouillé', () => {
    const markup = render({ canEditAdvanced: false });
    expect(markup).toContain('name="resultStatus"');
    expect(markup).toContain('name="chrono"');
    expect(markup).not.toContain('name="advanced"');
    expect(markup).not.toContain('name="privateNote"');
    expect(markup).toContain('le bilan complet fait partie du Race Pass');
    expect(markup).toContain('href="/offre?course=pr-1"');
  });

  it('enregistré, il se relit : résultat, objectif, écart, réponses', () => {
    const markup = render({ review: REVIEW }, false, true);
    expect(markup).toContain('Bilan enregistré');
    expect(markup).toContain('Finisher · 12:41:08');
    expect(markup).toContain('+11 min');
    expect(markup).toContain('Un peu optimiste');
    expect(markup).toContain('Partir moins vite');
    expect(markup).toContain('Genou gauche');
    expect(markup).toContain('href="/courses/pr-1/apres-course?modifier=1#bilan"');
    expect(markup).toContain('Le plus utile');
    expect(markup).toContain('Plan de course · Nutrition');
    expect(markup).not.toContain('name="resultStatus"');
  });

  it('un abandon n’a pas d’écart à l’objectif', () => {
    const markup = render({ review: { ...REVIEW, resultStatus: 'dnf' } });
    expect(markup).toContain('Abandon · 12:41:08');
    expect(markup).not.toContain('Écart');
  });

  it('à modifier, les réponses déjà données sont reprises', () => {
    const markup = render({ review: REVIEW }, true);
    expect(markup).toContain('Modifier mon bilan');
    expect(markup).toContain('checked="" value="finisher"');
    expect(markup).toContain('value="12:41:08"');
    expect(markup).toContain('Genou gauche');
  });

  it('un accès terminé garde ses réponses en lecture (04 §54)', () => {
    const markup = render({ review: REVIEW, canEditAdvanced: false });
    expect(markup).toContain('Genou gauche');
    expect(markup).toContain('Débloquer avec le Race Pass');
  });
});

describe('« le plus aidé » et « Et PLUKA ? » (0130)', () => {
  it('« le plus aidé » est posé à tous, Free compris, réponses reprises', () => {
    const markup = render({ review: REVIEW, canEditAdvanced: false }, true);
    expect(markup).toContain('Qu’est-ce qui t’a le plus aidé ?');
    expect(markup).toContain('name="helpedAsked" value="1"');
    expect(markup.match(/name="helpedMost"/g)).toHaveLength(6);
    expect(markup).toContain('checked="" value="nutrition"');
    expect(markup).not.toContain('checked="" value="community"');
  });

  it('après le bilan, une carte à part, jamais publiée ni lue par l’organisation', () => {
    const markup = render({ review: REVIEW });
    expect(markup).toContain('Et PLUKA');
    expect(markup.match(/name="plukaHelp"/g)).toHaveLength(3);
    expect(markup.match(/name="plukaAreas"/g)).toHaveLength(7);
    expect(markup).toContain('name="plukaText"');
    expect(markup).toContain('ni lu par l’organisation');
    expect(markup).toContain('Envoyer à l’équipe PLUKA');
  });

  it('envoyé : merci, la réponse, et de quoi la corriger', () => {
    const sent = {
      ...REVIEW,
      plukaFeedback: {
        help: 'a_little',
        areas: ['mobile'],
        text: 'Plus lisible',
        sentAt: '2026-06-21T08:00:00Z',
      },
    } as const;
    const markup = render({ review: sent }, false, false, { mode: 'envoye' });
    expect(markup).toContain('Merci — ton retour est arrivé chez PLUKA.');
    expect(markup).toContain('Oui un peu');
    expect(markup).toContain('Usage mobile');
    expect(markup).not.toContain('name="plukaHelp"');
    expect(markup).toContain('href="/courses/pr-1/apres-course?pluka=modifier#pluka"');

    const again = render({ review: sent }, false, false, { mode: 'modifier', error: 'pluka' });
    expect(again).toContain('checked="" value="a_little"');
    expect(again).toContain('Choisis au moins une réponse');
  });
});
