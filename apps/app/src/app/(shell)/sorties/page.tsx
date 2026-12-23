import { Badge, TerrainBand } from '@pluka/ui';
import { listMyOutings, type OutingLinkOption, type OutingSummary } from '@pluka/domain';
import Link from 'next/link';
import { randomUUID } from 'node:crypto';

import { NewOutingForm } from '@/app/(shell)/sorties/new-outing-form';
import { Icon } from '@/components/icon';
import {
  formatGain,
  formatKm,
  OUTING_STATUS_LABELS,
  outingCount,
  outingDay,
  outingDuration,
  outingShortWhen,
} from '@/lib/outing-format';
import { outingContext, readRaceOutingTest } from '@/lib/outings';
import { requireSession } from '@/lib/session';
import { strategyTargetsLine, strategyTestHref } from '@/lib/strategy-test';

/**
 * Mes sorties — 00_PRODUCT_SPEC §19 ; 04_ENTITLEMENTS §27 à §32 ;
 * 05_ROUTES_FLOWS §5.1 ; prototype, écran `sorties`.
 *
 * La bande de terrain pose la scène ; les sorties sont des cartes ; à côté, ce
 * qu'il reste de sorties incluses avec la course, et comment ça marche. Le
 * formulaire de création est l'état `?nouvelle` (le `sortieNew` du prototype :
 * un formulaire, pas une route).
 *
 * Lire ses sorties est gratuit ; en préparer une demande le droit de sa course
 * (Race Pass, Pass Édition : deux sorties liées) ou le Pass Saison.
 */
export const metadata = { title: 'Mes sorties' };

/** Aujourd'hui, en jour civil : une sortie de ce jour est encore « à venir ». */
function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

function bandFooter(outings: readonly OutingSummary[]): string {
  const day = today();
  const next = outings
    .filter((outing) => outing.plannedDate !== null && outing.plannedDate >= day)
    .sort((a, b) => (a.plannedDate ?? '').localeCompare(b.plannedDate ?? ''))[0];
  const parts = [outingCount(outings.length)];
  if (next?.plannedDate != null) parts.push(`prochaine : ${outingDay(next.plannedDate)}`);
  return parts.join(' · ');
}

function QuotaCard({ option }: { readonly option: OutingLinkOption }) {
  const quota = option.quota;
  if (quota === null) return null;
  const titleId = `so-quota-${option.participantRaceId}`;

  return (
    <section className="so-card so-side" aria-labelledby={titleId}>
      <p className="pk-label">Sorties incluses</p>
      <h2 id={titleId} className="so-side-title">
        {option.raceName}
      </h2>
      <div
        className="so-slots"
        role="img"
        aria-label={`${String(quota.used)} sortie${quota.used > 1 ? 's' : ''} utilisée${quota.used > 1 ? 's' : ''} sur ${String(quota.max)}`}
      >
        {[...Array(quota.max).keys()].map((index) => (
          <span
            key={index}
            className="so-slot"
            data-used={index < quota.used ? 'true' : undefined}
          />
        ))}
      </div>
      <p className="so-side-text">
        {quota.remaining > 0
          ? `Il t’en reste ${String(quota.remaining)} sur ${String(quota.max)}, à préparer avant la course.`
          : `Tu as utilisé les ${String(quota.max)} sorties incluses avec ta course.`}
      </p>
      <p className="so-side-note">Une sortie supprimée ne rend pas sa place.</p>
      {option.allowed ? null : (
        <Link href="/offre" className="pk-btn pk-button-secondary so-side-button">
          Découvrir le Pass Saison
        </Link>
      )}
    </section>
  );
}

function OutingCard({ outing }: { readonly outing: OutingSummary }) {
  return (
    <Link href={`/sorties/${outing.id}`} className="so-card so-outing">
      <span className="so-outing-top">
        <span className="so-outing-when">{outingShortWhen(outing)}</span>
        <Badge tone="neutral">{OUTING_STATUS_LABELS[outing.status]}</Badge>
      </span>
      <span className="so-outing-name">{outing.name}</span>
      <span className="so-outing-facts">
        <span className="so-outing-fact">
          <span className="so-outing-key">Distance</span>
          <span className="so-outing-value">
            {outing.distanceKm === null ? '—' : formatKm(outing.distanceKm)}
          </span>
        </span>
        <span className="so-outing-fact">
          <span className="so-outing-key">D+</span>
          <span className="so-outing-value">
            {outing.elevationGainM === null ? '—' : formatGain(outing.elevationGainM)}
          </span>
        </span>
        <span className="so-outing-fact">
          <span className="so-outing-key">Durée visée</span>
          <span className="so-outing-value">{outingDuration(outing)}</span>
        </span>
      </span>
      <span className="so-outing-foot">
        <span className="so-outing-link">
          {outing.linkedRace === null ? (
            'Sortie libre'
          ) : (
            <>
              <Icon name="LinkSimple" size={16} />
              {outing.linkedRace.name}
            </>
          )}
        </span>
        <Icon name="ArrowRight" />
      </span>
    </Link>
  );
}

const STEPS = [
  'Importe la trace GPX de ta sortie.',
  'Indique la durée que tu vises : PLUKA la répartit sur le relief.',
  'Pose tes points d’eau et lis tes heures de passage.',
] as const;

export default async function OutingsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly nouvelle?: string; readonly course?: string }>;
}) {
  const { nouvelle, course } = await searchParams;
  const session = await requireSession(
    nouvelle === undefined
      ? '/sorties'
      : course === undefined
        ? '/sorties?nouvelle'
        : strategyTestHref(course),
  );
  const mine = await listMyOutings(outingContext(session));
  const { access } = mine;

  if (nouvelle !== undefined && access.canCreate) {
    const linkOptions = access.linkOptions.filter((option) => option.allowed);
    // 00 §19.5 « Tester ma stratégie » : la sortie arrive déjà liée à sa course.
    const tested = linkOptions.find((option) => option.participantRaceId === course);
    const test =
      tested === undefined ? null : await readRaceOutingTest(session, tested.participantRaceId);

    return (
      <div className="so-page">
        <Link href="/sorties" className="so-back">
          <Icon name="ArrowLeft" />
          Mes sorties
        </Link>
        <TerrainBand
          tone="dark"
          topo
          eyebrow={
            tested === undefined ? 'Mes sorties · nouvelle sortie' : 'Mes sorties · sortie test'
          }
          title={tested === undefined ? 'Préparer une sortie' : 'Tester ma stratégie'}
          body={
            <p className="so-band-text">
              {tested === undefined
                ? 'Une sortie personnelle n’est pas une course : pas de barrières, pas de règlement. Juste ton parcours, ta durée et les conditions que tu attends.'
                : 'Une sortie longue liée à ta course : ta stratégie Nutrition et ton matériel, mis à l’épreuve avant le jour J.'}
            </p>
          }
        />
        {tested === undefined ? null : (
          <section className="st-note" aria-labelledby="st-note-title">
            <Icon name="Flask" size={20} />
            <div>
              <h2 id="st-note-title" className="st-note-title">
                Test de ta stratégie {tested.raceName}
              </h2>
              {test?.targets == null ? null : (
                <p className="st-note-line">{strategyTargetsLine(test.targets)}</p>
              )}
              <p className="st-note-sub">
                {test?.targets == null
                  ? 'Ta sortie sera rattachée à ta préparation de cette course.'
                  : 'Ta sortie reprend ces cibles, à sa propre durée.'}{' '}
                Ta course n’est pas modifiée.
              </p>
            </div>
          </section>
        )}
        <NewOutingForm
          outingId={randomUUID()}
          canCreatePersonal={access.canCreatePersonal}
          linkOptions={linkOptions}
          {...(tested === undefined
            ? {}
            : {
                initialLink: tested.participantRaceId,
                initialName: `Test stratégie ${tested.raceName}`,
              })}
        />
      </div>
    );
  }

  const counted = access.linkOptions.filter((option) => option.quota !== null);
  // Un seul renvoi vers le Pass Saison par écran : celui du quota épuisé, sinon la carte
  // Pass Saison, sinon celui de l'état vide (Free).
  const exhausted = counted.some((option) => !option.allowed);
  const showUpsell =
    !access.canCreatePersonal && !exhausted && (access.canCreate || mine.outings.length > 0);

  return (
    <div className="so-page">
      <TerrainBand
        tone="dark"
        topo
        eyebrow="Mon espace"
        title="Mes sorties"
        body={
          <p className="so-band-text">
            Sorties longues, recos, week-ends trail&nbsp;: prépare-les comme une course, et teste ta
            préparation avant le jour J.
          </p>
        }
        footer={bandFooter(mine.outings)}
        primaryAction={
          access.canCreate ? (
            <Link href="/sorties?nouvelle" className="pk-btn pk-button-primary so-cta">
              <Icon name="Plus" size={18} />
              Préparer une sortie
            </Link>
          ) : undefined
        }
      />

      <div className="so-layout">
        <div className="so-main">
          {mine.outings.length === 0 ? (
            <section className="so-card so-empty" aria-labelledby="so-empty-title">
              <span className="so-empty-icon">
                <Icon name="Mountains" size={28} />
              </span>
              {access.canCreate ? (
                <>
                  <h2 id="so-empty-title" className="so-card-title">
                    Ta première sortie
                  </h2>
                  <p className="so-card-sub">
                    Importe la trace d’une sortie longue ou d’une reco&nbsp;: PLUKA en tire le
                    profil, la distance, le dénivelé et tes heures de passage selon la durée que tu
                    vises.
                  </p>
                  <Link href="/sorties?nouvelle" className="pk-btn pk-button-secondary">
                    <Icon name="UploadSimple" size={18} />
                    Importer une trace GPX
                  </Link>
                </>
              ) : (
                <>
                  <h2 id="so-empty-title" className="so-card-title">
                    Tes sorties, préparées comme une course
                  </h2>
                  <p className="so-card-sub">
                    Elles sont incluses avec le Race Pass ou un Pass Édition — deux sorties liées à
                    ta course — et illimitées avec le Pass Saison.
                  </p>
                  <Link href="/offre" className="pk-btn pk-button-secondary">
                    Voir les offres
                  </Link>
                </>
              )}
            </section>
          ) : (
            <ul className="so-outings" aria-label="Mes sorties">
              {mine.outings.map((outing) => (
                <li key={outing.id}>
                  <OutingCard outing={outing} />
                </li>
              ))}
            </ul>
          )}
        </div>

        <aside className="so-aside" aria-label="Repères">
          {counted.map((option) => (
            <QuotaCard key={option.participantRaceId} option={option} />
          ))}

          <section className="so-card so-side" aria-labelledby="so-how-title">
            <h2 id="so-how-title" className="so-side-title">
              Comment ça marche
            </h2>
            <ol className="so-how">
              {STEPS.map((step, index) => (
                <li key={step}>
                  <span className="so-how-num" aria-hidden="true">
                    {String(index + 1)}
                  </span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
          </section>

          {showUpsell ? (
            <section className="so-card so-side" aria-labelledby="so-plus-title">
              <p className="pk-label">Pass Saison</p>
              <h2 id="so-plus-title" className="so-side-title">
                Des sorties sans course associée
              </h2>
              <p className="so-side-text">
                Le Pass Saison rend tes sorties illimitées, liées ou non à une course, toute
                l’année.
              </p>
              <Link href="/offre" className="pk-link">
                Découvrir le Pass Saison
              </Link>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
