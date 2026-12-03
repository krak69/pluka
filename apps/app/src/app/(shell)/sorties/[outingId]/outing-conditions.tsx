import type { OutingConditionsView } from '@pluka/domain';
import Link from 'next/link';

import { ConditionsRefresh } from '@/app/(shell)/courses/[participantRaceId]/plan/conditions/conditions-refresh';
import { requestOutingConditionsRefreshAction } from '@/app/(shell)/sorties/[outingId]/conditions-actions';
import { Icon } from '@/components/icon';
import { outingConditionsBlock, type OutingConditionsScope } from '@/lib/conditions-format';

/**
 * Le bloc « Conditions » de la Vue d'ensemble d'une sortie — prototype,
 * `sortie.wx` et `sortie.wxDetail` ; 00_PRODUCT_SPEC §19.4 ; WEATHER_CONDITIONS
 * §7, §9, §12, §53, §103.
 *
 * En tête, ce que la sortie réserve : horaires, température mini → maxi, pluie,
 * rafales. « Voir sur le parcours » déplie chaque point, et ceux que PLUKA pose
 * sur la trace environ toutes les heures. Sans droit, sans jour, heure ou durée,
 * ou hors de J-14, une phrase dit pourquoi — jamais une tendance. Tout arrive
 * mis en forme du serveur ; rien ne se calcule ici.
 */
export function OutingConditions({
  outingId,
  view,
  scope,
}: {
  readonly outingId: string;
  readonly view: OutingConditionsView;
  readonly scope: OutingConditionsScope;
}) {
  const block = outingConditionsBlock(view, scope);

  return (
    <section className="so-card so-block so-wx" aria-labelledby="so-wx-title">
      <h2 id="so-wx-title" className="pk-label so-wx-title">
        Conditions
      </h2>

      {block.kind === 'unavailable' ? (
        <div className="so-wx-message">
          <p className="so-card-sub">{block.message}</p>
          {block.action === null ? null : (
            <Link href={block.action.href} className="pk-btn pk-button-secondary so-wx-action">
              {block.action.label}
            </Link>
          )}
        </div>
      ) : null}

      {block.kind === 'waiting' ? <p className="so-card-sub">{block.message}</p> : null}

      {block.kind === 'forecast' ? (
        <>
          <p className="pk-data so-wx-when">
            {block.when}
            {block.horizon === '' ? null : (
              <span className="so-wx-horizon"> · {block.horizon}</span>
            )}
          </p>
          <div className="so-wx-figures">
            {block.range === null ? null : <p className="pk-data so-wx-range">{block.range}</p>}
            {block.rain === null ? null : <p className="so-wx-fact">{block.rain}</p>}
            {block.gust === null ? null : <p className="so-wx-fact">{block.gust}</p>}
          </div>
          {block.notices.map((notice) => (
            <p key={notice} className="cd-notice">
              {notice}
            </p>
          ))}
          {block.nights.length === 0 ? null : (
            <ul className="so-wx-nights" aria-label="Nuit pendant la sortie">
              {block.nights.map((night) => (
                <li key={night}>
                  <Icon name="Moon" size={15} />
                  {night}
                </li>
              ))}
            </ul>
          )}

          <details className="so-wx-detail">
            <summary className="pk-btn pk-button-secondary so-wx-open">
              <Icon name="Mountains" />
              Voir sur le parcours
            </summary>
            <ul className="so-wx-rows" aria-label="Conditions point par point">
              {block.rows.map((row) => (
                <li key={row.key} className="so-wx-row">
                  <span className="pk-data so-wx-eta">{row.eta}</span>
                  <span className="so-wx-place">
                    <span className="so-wx-name">{row.name}</span>
                    {row.meta === '' ? null : (
                      <span className="pk-data so-wx-meta">{row.meta}</span>
                    )}
                  </span>
                  <span className="so-wx-weather">
                    <span className="so-wx-temp">
                      {row.icon === null ? null : (
                        <span className="so-wx-icon" aria-hidden="true">
                          <Icon name={row.icon} size={16} />
                        </span>
                      )}
                      <span className="pk-data">{row.temperature}</span>
                    </span>
                    <span className="pk-data so-wx-meta">{row.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          </details>

          <p className="so-wx-source">
            Prévision externe interprétée selon l’horaire de ta sortie, mise à jour le{' '}
            {block.updated}.{' '}
            <a href={view.attribution.url} target="_blank" rel="noreferrer">
              {view.attribution.text}
            </a>{' '}
            ·{' '}
            <a href={view.attribution.licenceUrl} target="_blank" rel="noreferrer">
              {view.attribution.licence}
            </a>
          </p>
        </>
      ) : null}

      <ConditionsRefresh
        request={requestOutingConditionsRefreshAction.bind(null, outingId)}
        due={view.refreshDue}
        version={view.forecast?.fetchedAt ?? null}
      />
    </section>
  );
}
