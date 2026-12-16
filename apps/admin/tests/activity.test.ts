import type { AdminAuditEntryRecord } from '@pluka/db';
import { describe, expect, it } from 'vitest';

import { activityDays, familyLabel } from '@/lib/activity';

/**
 * L'activité récente de la Vue d'ensemble : par jour, heure de Paris ; les
 * gestes répétés regroupés ; un lien seulement vers une fiche qui existe.
 */

const NOW = new Date('2026-12-16T15:00:00Z');

let id = 0;
function entry(overrides: Partial<AdminAuditEntryRecord>): AdminAuditEntryRecord {
  id += 1;
  return {
    entryId: id,
    action: 'nutrition_product.approve',
    entityTable: 'nutrition_products',
    entityId: `p-${String(id)}`,
    afterData: null,
    actorEmail: 'clement@pluka.run',
    actorName: null,
    organizationName: null,
    requestId: null,
    createdAt: '2026-12-16T10:00:00Z',
    ...overrides,
  };
}

describe('activityDays', () => {
  it('range par jour de Paris : Aujourd’hui, Hier, puis la date', () => {
    const days = activityDays(
      [
        entry({ action: 'event.update', createdAt: '2026-12-16T09:00:00Z' }),
        entry({ action: 'user.read', createdAt: '2026-12-15T22:30:00Z' }), // 23:30 à Paris
        entry({ action: 'source.retry', createdAt: '2026-12-12T08:00:00Z' }),
      ],
      NOW,
      8,
    );

    expect(days.map((day) => day.label)).toEqual(['Aujourd’hui', 'Hier', 'Samedi 12 décembre']);
    expect(days[1]?.rows[0]?.time).toBe('23:30');
  });

  it('regroupe un geste répété d’affilée, et la ligne ne mène plus à un seul objet', () => {
    const days = activityDays(
      [
        entry({ entityId: 'a' }),
        entry({ entityId: 'b' }),
        entry({ entityId: 'c' }),
        entry({ action: 'nutrition_product.update', entityId: 'd' }),
      ],
      NOW,
      8,
    );

    expect(days[0]?.rows.map((row) => [row.count, row.href])).toEqual([
      [3, null],
      [1, '/produits/d'],
    ]);
  });

  it('ne regroupe pas deux auteurs, et s’arrête au nombre de lignes demandé', () => {
    const days = activityDays(
      [
        entry({ actorEmail: 'a@pluka.run' }),
        entry({ actorEmail: 'b@pluka.run' }),
        entry({ actorEmail: null }),
      ],
      NOW,
      2,
    );

    expect(days[0]?.rows.map((row) => row.actor)).toEqual(['a@pluka.run', 'b@pluka.run']);
  });

  it('un lien seulement vers une fiche de l’admin', () => {
    const [day] = activityDays(
      [entry({ action: 'fact.correct', entityTable: 'race_fact_versions', entityId: 'f' })],
      NOW,
      8,
    );

    expect(day?.rows[0]?.href).toBeNull();
  });
});

describe('familyLabel', () => {
  it('rend la famille du journal, ou rien', () => {
    expect(familyLabel('nutrition_product.approve')).toBe('Banque Nutrition');
    expect(familyLabel('entitlement.support_grant')).toBe('Accès et ventes');
    expect(familyLabel('inconnu.geste')).toBeNull();
  });
});
