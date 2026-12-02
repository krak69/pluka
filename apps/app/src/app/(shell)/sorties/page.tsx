import { Badge } from '@pluka/ui';
import { listMyOutings, type OutingLinkOption } from '@pluka/domain';
import Link from 'next/link';
import { randomUUID } from 'node:crypto';

import { NewOutingForm } from '@/app/(shell)/sorties/new-outing-form';
import { Icon } from '@/components/icon';
import { OUTING_STATUS_LABELS, outingMeta } from '@/lib/outing-format';
import { outingContext } from '@/lib/outings';
import { requireSession } from '@/lib/session';

/**
 * Mes sorties — 00_PRODUCT_SPEC §19 ; 04_ENTITLEMENTS §27 à §30 ;
 * 05_ROUTES_FLOWS §5.1 ; prototype, écran `sorties`.
 *
 * La liste des sorties du coureur, ce qu'il lui reste de sorties incluses avec
 * sa course, et le formulaire de création (`?nouvelle`, l'état `sortieNew` du
 * prototype : un formulaire, pas une route).
 *
 * Lire ses sorties est gratuit ; en préparer une demande le droit de sa course
 * (Race Pass, accès offert : deux sorties liées) ou PLUKA+.
 */
export const metadata = { title: 'Mes sorties' };

function quotaText(option: OutingLinkOption): string {
  const quota = option.quota;
  if (quota === null) return '';
  return quota.remaining > 0
    ? `Ta course inclut ${String(quota.max)} sorties de préparation liées à ${option.raceName}. Il t’en reste ${String(quota.remaining)}.`
    : `Tu as utilisé les ${String(quota.max)} sorties incluses avec ${option.raceName}.`;
}

export default async function OutingsPage({
  searchParams,
}: {
  readonly searchParams: Promise<{ readonly nouvelle?: string }>;
}) {
  const { nouvelle } = await searchParams;
  const session = await requireSession(nouvelle === undefined ? '/sorties' : '/sorties?nouvelle');
  const mine = await listMyOutings(outingContext(session));
  const { access } = mine;

  if (nouvelle !== undefined && access.canCreate) {
    return (
      <div className="ap-page so-page">
        <Link href="/sorties" className="so-back">
          <Icon name="ArrowLeft" />
          Mes sorties
        </Link>
        <header className="so-intro">
          <h1 className="so-title">Préparer une sortie</h1>
          <p className="so-sub">
            Une sortie personnelle n’est pas une course&nbsp;: pas de barrières, pas de règlement.
            Juste ton parcours, ta durée et les conditions que tu attends.
          </p>
        </header>
        <NewOutingForm
          outingId={randomUUID()}
          canCreatePersonal={access.canCreatePersonal}
          linkOptions={access.linkOptions.filter((option) => option.allowed)}
        />
      </div>
    );
  }

  const counted = access.linkOptions.filter((option) => option.quota !== null);
  // Un seul renvoi vers PLUKA+ par écran : celui du quota épuisé, sinon celui du bas,
  // sinon celui de l'état vide (Free).
  const exhausted = counted.some((option) => !option.allowed);
  const showUpsell =
    !access.canCreatePersonal && !exhausted && (access.canCreate || mine.outings.length > 0);

  return (
    <div className="ap-page so-page">
      <header className="so-intro so-intro-row">
        <div className="so-intro-text">
          <h1 className="so-title">Mes sorties</h1>
          <p className="so-sub">
            Prépare tes sorties longues, tes recos et tes week-ends trail comme tu prépares une
            course — et teste ta préparation avant le jour J.
          </p>
        </div>
        {access.canCreate ? (
          <Link href="/sorties?nouvelle" className="pk-btn pk-button-primary so-cta">
            <Icon name="Plus" />
            Préparer une sortie
          </Link>
        ) : null}
      </header>

      {counted.map((option) => (
        <section
          key={option.participantRaceId}
          className="so-quota"
          aria-label={`Sorties incluses avec ${option.raceName}`}
        >
          <div className="so-quota-head">
            <span className="so-quota-title">Sorties de préparation</span>
            <Badge tone={option.allowed ? 'glacier' : 'neutral'}>
              {String(option.quota?.used ?? 0)} / {String(option.quota?.max ?? 0)}{' '}
              {(option.quota?.used ?? 0) > 1 ? 'utilisées' : 'utilisée'}
            </Badge>
          </div>
          <p className="so-quota-text">{quotaText(option)}</p>
          {option.allowed ? null : (
            <Link href="/offre" className="pk-btn pk-button-secondary so-quota-cta">
              Découvrir PLUKA+
            </Link>
          )}
        </section>
      ))}

      {mine.outings.length === 0 ? (
        <div className="so-empty">
          <Icon name="Mountains" />
          {access.canCreate ? (
            <>
              <p className="so-empty-title">Prépare tes grosses sorties comme tes courses.</p>
              <p className="so-empty-text">
                Importe une trace GPX&nbsp;: PLUKA en tire le profil, la distance, le dénivelé et
                tes heures de passage selon la durée que tu vises.
              </p>
            </>
          ) : (
            <>
              <p className="so-empty-title">
                Tes sorties de préparation, préparées comme une course.
              </p>
              <p className="so-empty-text">
                Elles sont incluses avec le Race Pass ou l’accès offert par l’organisation — deux
                sorties liées à ta course — et illimitées avec PLUKA+.
              </p>
              <Link href="/offre" className="pk-btn pk-button-secondary">
                Voir les offres
              </Link>
            </>
          )}
        </div>
      ) : (
        <ul className="so-list" aria-label="Mes sorties">
          {mine.outings.map((outing) => (
            <li key={outing.id}>
              <Link href={`/sorties/${outing.id}`} className="so-row">
                <span className="so-row-main">
                  <span className="so-row-head">
                    <span className="so-row-name">{outing.name}</span>
                    <Badge tone="neutral">{OUTING_STATUS_LABELS[outing.status]}</Badge>
                  </span>
                  <span className="so-row-meta">{outingMeta(outing)}</span>
                  {outing.linkedRace === null ? null : (
                    <span className="so-row-link">
                      <Icon name="LinkSimple" />
                      Liée à {outing.linkedRace.name}
                    </span>
                  )}
                </span>
                <Icon name="ArrowRight" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {showUpsell ? (
        <aside className="so-upsell">
          <p className="so-upsell-title">
            Envie de préparer aussi des sorties sans course associée&nbsp;?
          </p>
          <p className="so-upsell-text">
            PLUKA+ rend tes sorties personnelles illimitées, liées ou non à une course, toute
            l’année.
          </p>
          <Link href="/offre" className="pk-link">
            Découvrir PLUKA+
          </Link>
        </aside>
      ) : null}
    </div>
  );
}
