import type { OutingDetail, OutingLinkOption, OutingSummary } from '@pluka/domain';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import { EditOutingForm } from '@/app/(shell)/sorties/[outingId]/edit-outing-form';
import { OutingProfile } from '@/app/(shell)/sorties/[outingId]/outing-profile';
import { AddPointForm } from '@/app/(shell)/sorties/[outingId]/plan/add-point-form';
import { NewOutingForm } from '@/app/(shell)/sorties/new-outing-form';
import {
  conditionsLabel,
  durationInputSeconds,
  durationParts,
  outingFigures,
  outingLockNote,
  outingMeta,
  startTimeValue,
} from '@/lib/outing-format';
import { outingProfilePaths, OUTING_PROFILE_HEIGHT } from '@/lib/outing-profile';

/**
 * Mes sorties — 00_PRODUCT_SPEC §19 ; 04_ENTITLEMENTS §27 à §32.
 *
 * Les formulaires postent les champs que les actions lisent ; le quota d'une
 * course est dit avant de dépenser une place ; une sortie libre n'est proposée
 * qu'avec le Pass Saison ; le profil a toujours une alternative textuelle.
 */
vi.mock('@/app/(shell)/sorties/actions', () => {
  const noop = async () => ({});
  return {
    createOutingAction: noop,
    previewOutingGpxAction: noop,
    updateOutingAction: noop,
    addOutingPointAction: noop,
    removeOutingPointAction: noop,
    deleteOutingAction: noop,
  };
});

const OUTING_ID = 'aaaaaaaa-0000-4000-8000-000000000001';
const RACE_ID = 'bbbbbbbb-0000-4000-8000-000000000001';

function fieldNames(markup: string): readonly string[] {
  return [
    ...new Set(
      [...markup.matchAll(/<(?:input|select|textarea)\b[^>]*\bname="([^"]+)"/g)].map(
        (match) => match[1] as string,
      ),
    ),
  ].sort();
}

function option(overrides: Partial<OutingLinkOption> = {}): OutingLinkOption {
  return {
    participantRaceId: RACE_ID,
    raceName: 'Grand Trail du Pilat',
    startsAt: '2027-06-12T04:00:00.000Z',
    quota: { max: 2, used: 1, remaining: 1 },
    allowed: true,
    ...overrides,
  };
}

function summary(overrides: Partial<OutingSummary> = {}): OutingSummary {
  return {
    id: OUTING_ID,
    name: 'Reco du col',
    status: 'planned',
    plannedDate: '2027-05-08',
    plannedStartAt: '2027-05-08T05:30:00.000Z',
    timezone: 'Europe/Paris',
    plannedDurationSeconds: 4 * 3600 + 40 * 60,
    distanceKm: 26.4,
    elevationGainM: 1150,
    elevationLossM: 1150,
    manualConditions: { hot: false, cold: true, night: false },
    linkedRace: null,
    ...overrides,
  };
}

describe('Préparer une sortie', () => {
  it('poste exactement les champs que lit l’action de création', () => {
    const markup = renderToStaticMarkup(
      <NewOutingForm outingId={OUTING_ID} canCreatePersonal linkOptions={[option()]} />,
    );

    expect(fieldNames(markup)).toEqual(
      [
        'cold',
        'gpx',
        'hot',
        'hours',
        'link',
        'minutes',
        'name',
        'night',
        'outingId',
        'plannedDate',
        'startTime',
      ].sort(),
    );
    expect(markup).toContain(`value="${OUTING_ID}"`);
  });

  it('dit la place incluse qu’elle utilisera, avant de la dépenser (Race Pass)', () => {
    const markup = renderToStaticMarkup(
      <NewOutingForm outingId={OUTING_ID} canCreatePersonal={false} linkOptions={[option()]} />,
    );

    // Une seule course possible : pas de choix à faire, le récapitulatif la nomme.
    expect(markup).not.toContain('type="radio"');
    expect(markup).not.toContain('Course préparée');
    expect(markup).toContain(`type="hidden" name="link" value="${RACE_ID}"`);
    expect(markup).toContain('<dt>Course</dt><dd>Grand Trail du Pilat</dd>');
    expect(markup).toContain('Elle compte parmi les 2 sorties incluses avec ta course');
    expect(markup).toContain('ce sera la dernière');
    expect(markup).toContain('Une sortie supprimée ne rend pas sa place');
  });

  it('compte ce qui restera après cette sortie', () => {
    const markup = renderToStaticMarkup(
      <NewOutingForm
        outingId={OUTING_ID}
        canCreatePersonal={false}
        linkOptions={[option({ quota: { max: 2, used: 0, remaining: 2 } })]}
      />,
    );

    expect(markup).toContain('il t’en restera 1 ensuite');
  });

  it('ne propose une sortie sans course qu’avec le Pass Saison', () => {
    const racePass = renderToStaticMarkup(
      <NewOutingForm outingId={OUTING_ID} canCreatePersonal={false} linkOptions={[option()]} />,
    );
    const plus = renderToStaticMarkup(
      <NewOutingForm
        outingId={OUTING_ID}
        canCreatePersonal
        linkOptions={[option({ quota: null })]}
      />,
    );

    expect(racePass).not.toContain('value="personal"');
    expect(plus).toMatch(/type="radio" name="link" value="personal"/);
    expect(plus).toContain('Sortie libre');
    expect(plus).not.toContain('sorties incluses');
  });

  it('sans course à lier, la sortie est libre sans rien demander', () => {
    const markup = renderToStaticMarkup(
      <NewOutingForm outingId={OUTING_ID} canCreatePersonal linkOptions={[]} />,
    );

    expect(markup).not.toContain('type="radio"');
    expect(markup).toContain('type="hidden" name="link" value="personal"');
    expect(markup).toContain('<dt>Course</dt><dd>Sortie libre</dd>');
    expect(markup).not.toContain('so-recap-cost');
  });

  it('récapitule ce qui manque encore, sans l’inventer', () => {
    const markup = renderToStaticMarkup(
      <NewOutingForm outingId={OUTING_ID} canCreatePersonal={false} linkOptions={[option()]} />,
    );

    expect(markup).toContain('<dt>Trace</dt><dd data-empty="true">À importer</dd>');
    expect(markup).toContain('<dt>Durée visée</dt><dd data-empty="true">À indiquer</dd>');
    expect(markup).toContain('<dt>Quand</dt><dd data-empty="true">Jour à définir</dd>');
    expect(markup).toContain('<dt>Conditions</dt><dd>Normal</dd>');
    // L'allure se déduit de la trace et de la durée : sans elles, rien à relire.
    expect(markup).not.toContain('<dt>Allure</dt>');
    expect(markup).not.toContain('pace-readout');
  });

  it('importe la trace par une zone accessible au clavier, et dit que le fichier n’est pas gardé', () => {
    const markup = renderToStaticMarkup(
      <NewOutingForm outingId={OUTING_ID} canCreatePersonal linkOptions={[]} />,
    );

    expect(markup).toMatch(/<input[^>]*id="so-gpx"[^>]*tabindex="0"/);
    expect(markup).toContain('<label for="so-gpx" class="so-drop"');
    expect(markup).toContain('Importer un fichier GPX');
    expect(markup).toContain('le fichier n’est pas conservé');
  });

  it('n’accepte une heure de départ qu’après le jour', () => {
    const markup = renderToStaticMarkup(
      <NewOutingForm outingId={OUTING_ID} canCreatePersonal linkOptions={[]} />,
    );

    expect(markup).toMatch(/<input id="so-new-start"[^>]*disabled=""/);
    expect(markup).toContain('Choisis d’abord un jour.');
    // « Normal » est coché tant qu'aucune condition n'est choisie, et n'est pas envoyé.
    expect(markup).toMatch(/<input type="checkbox" checked=""\/><span>Normal<\/span>/);
  });
});

describe('Modifier une sortie', () => {
  const defaults = {
    plannedDate: '2027-05-08',
    startTime: '07:30',
    hours: '4',
    minutes: '40',
    hot: false,
    cold: true,
    night: false,
  };

  it('relit la durée visée en allure, vitesse et allure à l’effort', () => {
    const markup = renderToStaticMarkup(
      <EditOutingForm
        outingId={OUTING_ID}
        name="Reco du col"
        defaults={defaults}
        pacing={{ distanceKm: 26.4, elevationGainM: 1150 }}
      />,
    );

    expect(markup).toContain(
      '<dt>Allure moyenne</dt><dd>10:36 <span class="pace-readout-unit">/km</span>',
    );
    expect(markup).toContain(
      '<dt>Vitesse moyenne</dt><dd>5,7 <span class="pace-readout-unit">km/h</span>',
    );
    expect(markup).toContain(
      '<dt>Distance à l’effort</dt><dd>37,9 <span class="pace-readout-unit">km-effort</span>',
    );
    expect(markup).toContain(
      '<dt>Allure à l’effort</dt><dd>7:23 <span class="pace-readout-unit">/km-effort</span>',
    );
    expect(markup).toContain('Moyennes sur la durée visée, arrêts compris.');
    expect(markup).toContain('100 m de D+ comptent pour 1 km');
    // Une lecture, pas un champ : rien de plus n'est envoyé.
    expect(fieldNames(markup)).toEqual(
      [
        'cold',
        'hot',
        'hours',
        'minutes',
        'name',
        'night',
        'outingId',
        'plannedDate',
        'startTime',
      ].sort(),
    );
  });

  it('sans trace mesurée, ne lit aucune allure', () => {
    const markup = renderToStaticMarkup(
      <EditOutingForm
        outingId={OUTING_ID}
        name="Reco du col"
        defaults={defaults}
        pacing={{ distanceKm: null, elevationGainM: null }}
      />,
    );

    expect(markup).not.toContain('pace-readout');
    expect(markup).toContain('L’allure et la vitesse suivront l’import de la trace.');
  });
});

describe('Ajouter un point', () => {
  it('poste le type, le nom et le kilomètre, borné à la trace', () => {
    const markup = renderToStaticMarkup(<AddPointForm outingId={OUTING_ID} distanceKm={26.4} />);

    expect(fieldNames(markup)).toEqual(['distanceKm', 'name', 'outingId', 'pointType']);
    expect(markup).toContain('max="26.4"');
    for (const value of ['water', 'aid', 'other']) expect(markup).toContain(`value="${value}"`);
  });
});

describe('profil d’une sortie', () => {
  const detail: OutingDetail = {
    outing: summary(),
    canEdit: true,
    notIncluded: false,
    profile: [
      { distanceKm: 0, elevationMeters: 420 },
      { distanceKm: 13.2, elevationMeters: 1432 },
      { distanceKm: 26.4, elevationMeters: 420 },
    ],
    points: [
      {
        id: 'p0',
        name: 'Départ',
        pointType: 'start',
        distanceKm: 0,
        altitudeM: 420,
        plannedElapsedSeconds: 0,
        plannedArrivalAt: '2027-05-08T05:30:00.000Z',
      },
      {
        id: 'p1',
        name: 'Fontaine',
        pointType: 'water',
        distanceKm: 9,
        altitudeM: 980,
        plannedElapsedSeconds: 5400,
        plannedArrivalAt: '2027-05-08T07:00:00.000Z',
      },
      {
        id: 'p2',
        name: 'Arrivée',
        pointType: 'finish',
        distanceKm: 26.4,
        altitudeM: 420,
        plannedElapsedSeconds: 16800,
        plannedArrivalAt: '2027-05-08T10:10:00.000Z',
      },
    ],
  };

  it('a une alternative textuelle : distance et altitudes', () => {
    const markup = renderToStaticMarkup(<OutingProfile detail={detail} />);

    expect(markup).toContain('role="img"');
    expect(markup).toContain(
      'aria-label="Profil de la sortie : 26,4 km, de 420 à 1432 m d’altitude."',
    );
    // Seul le point d'eau est marqué : départ et arrivée sont les bords du profil.
    expect(markup.match(/<line/g)).toHaveLength(1);
  });

  it('dit que le profil manque plutôt que de tracer du vide', () => {
    const markup = renderToStaticMarkup(<OutingProfile detail={{ ...detail, profile: [] }} />);

    expect(markup).toContain('pas disponible');
    expect(markup).not.toContain('<svg');
  });

  it('trace un profil plat au milieu, sans le faire monter', () => {
    const paths = outingProfilePaths([
      { distanceKm: 0, elevationMeters: 300 },
      { distanceKm: 5, elevationMeters: 300 },
    ]);

    expect(paths?.yAt(300)).toBe(OUTING_PROFILE_HEIGHT / 2);
    expect(outingProfilePaths([{ distanceKm: 0, elevationMeters: 300 }])).toBeNull();
  });
});

describe('vocabulaire d’une sortie', () => {
  it('résume distance, dénivelé, jour, départ dans le fuseau, durée visée', () => {
    expect(outingMeta(summary())).toBe(
      '26,4 km · 1 150 m D+ · samedi 8 mai · départ 07:30 · durée visée 4 h 40',
    );
  });

  it('dit ce qui manque au lieu de l’inventer', () => {
    const meta = outingMeta(
      summary({ plannedStartAt: null, plannedDate: null, plannedDurationSeconds: null }),
    );
    expect(meta).toBe('26,4 km · 1 150 m D+');
    expect(outingMeta(summary({ plannedStartAt: null }))).toContain('heure de départ à définir');
  });

  it('préremplit la modification dans le fuseau de la sortie', () => {
    expect(startTimeValue(summary())).toBe('07:30');
    expect(durationParts(4 * 3600 + 40 * 60)).toEqual({ hours: '4', minutes: '40' });
    expect(durationParts(null)).toEqual({ hours: '', minutes: '' });
    expect(conditionsLabel({ hot: true, cold: false, night: true })).toBe('Chaud · Nuit');
    expect(conditionsLabel({ hot: false, cold: false, night: false })).toBe('Normal');
  });

  it('relit la durée saisie sans la valider à la place du serveur', () => {
    expect(durationInputSeconds('4', '40')).toBe(16800);
    expect(durationInputSeconds('', '45')).toBe(2700);
    expect(durationInputSeconds('3', '')).toBe(10800);
    expect(durationInputSeconds('', '')).toBeNull();
    expect(durationInputSeconds('0', '0')).toBeNull();
    expect(durationInputSeconds('4', '75')).toBeNull();
    expect(durationInputSeconds('-1', '')).toBeNull();
    expect(durationInputSeconds('4,5', '')).toBeNull();
  });

  it('montre les chiffres de la trace, puis ce que la durée visée demande', () => {
    expect(
      outingFigures(summary()).map((figure) => `${figure.value} ${figure.unit}`.trim()),
    ).toEqual([
      '26,4 km',
      '1 150 m',
      '1 150 m',
      '4 h 40',
      '10:36 /km',
      '5,7 km/h',
      '37,9 km-effort',
      '7:23 /km-effort',
    ]);
    expect(outingFigures(summary({ plannedDurationSeconds: null })).map((f) => f.key)).toEqual([
      'Distance',
      'D+',
      'D−',
      'Durée visée',
    ]);
  });
});

describe('une sortie qui ne se modifie pas', () => {
  const linked = {
    outing: { linkedRace: { participantRaceId: RACE_ID, name: 'Les 9 clochers' } },
  };

  it('hors des deux sorties incluses : Pass Saison, une seule fois pour la modification et les Conditions (04 §36)', () => {
    expect(outingLockNote({ ...linked, notIncluded: true }, true)).toEqual({
      message:
        'Ta sortie reste lisible. Ton accès à Les 9 clochers couvre deux sorties rattachées, et celle-ci n’en fait pas partie : le Pass Saison permet de modifier toutes tes sorties et d’en voir les conditions.',
      action: { label: 'Découvrir le Pass Saison', href: '/offre' },
    });
  });

  it('sans droit sur sa course : le Race Pass de cette course, ou le Pass Saison', () => {
    expect(outingLockNote({ ...linked, notIncluded: false }, true)).toEqual({
      message:
        'Ta sortie reste lisible. La modifier et voir ses conditions prévues font partie du Race Pass et du Pass Saison.',
      action: { label: 'Découvrir Race Pass', href: `/offre?course=${RACE_ID}` },
    });
  });

  it('une sortie libre : Pass Saison ; sans Conditions sur l’écran, le message ne les nomme pas', () => {
    expect(outingLockNote({ outing: { linkedRace: null }, notIncluded: false }, true)).toEqual({
      message:
        'Ta sortie reste lisible. La modifier et voir ses conditions prévues font partie du Pass Saison.',
      action: { label: 'Découvrir le Pass Saison', href: '/offre' },
    });
    expect(
      outingLockNote({ outing: { linkedRace: null }, notIncluded: false }, false).message,
    ).toBe('Ta sortie reste lisible. La modifier fait partie du Pass Saison.');
    expect(outingLockNote({ ...linked, notIncluded: true }, false).message).toBe(
      'Ta sortie reste lisible. Ton accès à Les 9 clochers couvre deux sorties rattachées, et celle-ci n’en fait pas partie : le Pass Saison permet de modifier toutes tes sorties.',
    );
  });
});
