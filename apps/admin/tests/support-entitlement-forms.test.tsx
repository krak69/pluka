import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@/app/support-entitlement-actions', () => ({
  grantSupportEntitlementAction: vi.fn(),
  setSupportEntitlementEndAction: vi.fn(),
  revokeSupportEntitlementAction: vi.fn(),
}));

import {
  GrantSupportForm,
  SupportRevokeForm,
} from '@/app/utilisateurs/[userId]/support-entitlement-forms';

/**
 * Droits support — migration 0161. La garde, la portée et les doublons sont
 * prouvés par pgTAP 130, la saisie par les tests du domaine. Ici : ce que le
 * formulaire propose selon ce qui couvre déjà le compte.
 */

const USER = '11111111-1111-4111-8111-111111111111';

/** La balise de champ qui porte `marker`, quel que soit l'ordre des attributs. */
function tag(markup: string, marker: string): string {
  const found = [...markup.matchAll(/<(?:input|textarea|button)\b[^>]*>/g)].find((match) =>
    match[0].includes(marker),
  );
  return found?.[0] ?? '';
}

describe('GrantSupportForm', () => {
  it('propose seulement les courses sans droit en cours', () => {
    const markup = renderToStaticMarkup(
      <GrantSupportForm
        userId={USER}
        plusOpen={false}
        defaultEndsOn="2027-01-31"
        races={[
          { participantRaceId: 'race-open', label: 'Trail A 2027 · 42 km', covered: false },
          { participantRaceId: 'race-covered', label: 'Trail B 2027 · 20 km', covered: true },
        ]}
      />,
    );

    expect(markup).toContain('value="race-open"');
    expect(markup).not.toContain('value="race-covered"');
    expect(tag(markup, 'name="reason"')).toContain('required');
    expect(markup).toContain('value="2027-01-31"');
  });

  it('sans course libre, Pass Saison est le choix ; Pass Saison en cours, rien à accorder', () => {
    const plusOnly = renderToStaticMarkup(
      <GrantSupportForm userId={USER} plusOpen={false} defaultEndsOn="2027-01-31" races={[]} />,
    );
    expect(tag(plusOnly, 'value="race_pass"')).toContain('disabled');
    expect(tag(plusOnly, 'value="plus"')).toContain('checked');
    expect(plusOnly).not.toContain('name="participantRaceId"');

    const nothing = renderToStaticMarkup(
      <GrantSupportForm userId={USER} plusOpen defaultEndsOn="2027-01-31" races={[]} />,
    );
    expect(nothing).toContain('Ce compte a déjà un Pass Saison en cours.');
    expect(tag(nothing, 'type="submit"')).toContain('disabled');
  });
});

describe('SupportRevokeForm', () => {
  it('demande une raison et se confirme en deux temps', () => {
    const markup = renderToStaticMarkup(<SupportRevokeForm userId={USER} entitlementId="ent-1" />);

    expect(tag(markup, 'name="reason"')).toContain('required');
    expect(markup).not.toContain('type="submit"');
    expect(markup).toContain('Révoquer');
  });
});
