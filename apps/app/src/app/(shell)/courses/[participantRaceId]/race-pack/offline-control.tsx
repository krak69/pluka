'use client';

import { useCallback, useEffect, useState } from 'react';

import { Icon } from '@/components/icon';
import { askOfflineWorker, offlineSupported, pageAssets } from '@/lib/offline-cache';

type State =
  | { readonly kind: 'loading' }
  | { readonly kind: 'unsupported' }
  | { readonly kind: 'absent' }
  | { readonly kind: 'saved'; readonly at: Date }
  | { readonly kind: 'working' };

/**
 * « Garder hors ligne sur cet appareil » — 00_PRODUCT_SPEC §40 ; 06 §156 ;
 * AC-OFF-01, 02 (décisions du 2026-12-07).
 *
 * La copie n'est faite qu'à la demande. Une fois gardée, elle dit toujours sa
 * date ; hors ligne, un bandeau rappelle qu'elle ne s'est pas mise à jour.
 */
export function RacePackOffline({
  pathname,
  title,
  timezone,
}: {
  readonly pathname: string;
  readonly title: string;
  readonly timezone: string;
}) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [online, setOnline] = useState(true);
  const [message, setMessage] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!offlineSupported()) {
      setState({ kind: 'unsupported' });
      return;
    }
    const reply = await askOfflineWorker({ type: 'info', pathname }).catch(() => null);
    // Pas encore de service worker actif : rien n'est gardé, et la copie reste possible.
    const at = reply?.savedAt ?? null;
    setState(at === null ? { kind: 'absent' } : { kind: 'saved', at: new Date(at) });
  }, [pathname]);

  useEffect(() => {
    void refresh();
    setOnline(navigator.onLine);
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, [refresh]);

  const save = async () => {
    setState({ kind: 'working' });
    setMessage(null);
    const reply = await askOfflineWorker({
      type: 'save',
      pathname,
      title,
      assets: pageAssets(),
    }).catch(() => null);
    if (reply?.result === 'not_available') {
      setMessage('Ce Race Pack ne peut plus être gardé : recharge la page.');
    } else if (reply?.result !== 'saved') {
      setMessage('La copie n’a pas pu être faite. Réessaie avec du réseau.');
    }
    await refresh();
  };

  const remove = async () => {
    setState({ kind: 'working' });
    setMessage(null);
    await askOfflineWorker({ type: 'remove', pathname }).catch(() => null);
    await refresh();
  };

  if (state.kind === 'unsupported') return null;

  const savedLabel =
    state.kind === 'saved'
      ? new Intl.DateTimeFormat('fr-FR', {
          day: 'numeric',
          month: 'long',
          hour: '2-digit',
          minute: '2-digit',
          timeZone: timezone,
        }).format(state.at)
      : null;

  return (
    <div className="rk-offline">
      {!online && savedLabel !== null ? (
        <p className="rk-offline-banner" role="status">
          <Icon name="WifiSlash" size={18} />
          Hors ligne : voici la copie gardée le {savedLabel}. Elle ne s’est pas mise à jour depuis.
        </p>
      ) : null}
      {state.kind === 'saved' && savedLabel !== null ? (
        <p className="rk-offline-state">Gardé sur cet appareil · copie du {savedLabel}</p>
      ) : null}
      {online ? (
        <div className="rk-offline-actions">
          {state.kind === 'saved' ? (
            <>
              <button type="button" className="pk-btn pk-button-secondary" onClick={save}>
                Mettre à jour la copie
              </button>
              <button type="button" className="pk-btn pk-button-secondary" onClick={remove}>
                Retirer de cet appareil
              </button>
            </>
          ) : (
            <button
              type="button"
              className="pk-btn pk-button-secondary"
              onClick={save}
              disabled={state.kind !== 'absent'}
            >
              <Icon name="DownloadSimple" size={18} />
              Garder hors ligne sur cet appareil
            </button>
          )}
        </div>
      ) : null}
      {message === null ? null : (
        <p className="rk-offline-state" role="alert">
          {message}
        </p>
      )}
    </div>
  );
}
