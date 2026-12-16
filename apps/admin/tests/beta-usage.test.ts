import { describe, expect, it } from 'vitest';

import { auditActionLabel } from '@/lib/audit-label';
import { share, stepLabel, stepsReached, weekLabel } from '@/lib/beta-usage';

describe('mesure d’usage de la bêta (0163)', () => {
  it('nomme chaque étape en français', () => {
    expect(stepLabel('plan_generated')).toBe('Plan calculé');
    expect(stepLabel('post_race_review_written')).toBe('Bilan d’après-course écrit');
  });

  it('rend une part entière, et zéro sans testeur', () => {
    expect(share(2, 3)).toBe(67);
    expect(share(0, 0)).toBe(0);
  });

  it('dit la semaine en cours, et date les autres', () => {
    expect(weekLabel('2026-12-14', true)).toBe('Cette semaine');
    expect(weekLabel('2026-12-07', false)).toBe('Sem. du 7 déc.');
  });

  it('compte les étapes franchies sur neuf', () => {
    expect(stepsReached(1, 9)).toBe('1 étape sur 9');
    expect(stepsReached(4, 9)).toBe('4 étapes sur 9');
  });

  it('dit les lectures nominatives dans le journal', () => {
    expect(auditActionLabel('beta_usage.testers_read')).toBe(
      'a consulté la liste des testeurs bêta',
    );
    expect(auditActionLabel('user.beta_usage_read')).toBe(
      'a consulté le parcours bêta d’un utilisateur',
    );
  });
});
