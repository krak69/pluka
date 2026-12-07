import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  addressFingerprint,
  INVALID_LIMIT,
  INVALID_WINDOW_MS,
  OPEN_LIMIT,
  OPEN_WINDOW_MS,
  recordUnknownToken,
  tokenAddressBlocked,
  tokenRouteOpen,
} from '@/lib/token-guard';

/**
 * Liens privés — AGENTS §64 ; 03_PRIVACY_RLS §80 ; AC-SEC-06. La mémoire du
 * limiteur est celle du module : chaque test prend ses propres adresses.
 */

const T0 = Date.parse('2026-12-07T12:00:00Z');

afterEach(() => {
  vi.restoreAllMocks();
});

describe('tokenRouteOpen', () => {
  it('laisse ouvrir un lien jusqu’à la limite, puis le refuse jusqu’à la fin de la fenêtre', () => {
    const address = '203.0.113.1';
    for (let i = 0; i < OPEN_LIMIT; i += 1) {
      expect(tokenRouteOpen('assistant', address, T0 + i)).toBe(true);
    }
    expect(tokenRouteOpen('assistant', address, T0 + OPEN_LIMIT)).toBe(false);
    expect(tokenRouteOpen('assistant', address, T0 + OPEN_WINDOW_MS + OPEN_LIMIT)).toBe(true);
  });

  it('compte chaque route et chaque adresse à part', () => {
    const address = '203.0.113.2';
    for (let i = 0; i < OPEN_LIMIT; i += 1) tokenRouteOpen('brief', address, T0);

    expect(tokenRouteOpen('brief', address, T0)).toBe(false);
    expect(tokenRouteOpen('invitation', address, T0)).toBe(true);
    expect(tokenRouteOpen('brief', '203.0.113.3', T0)).toBe(true);
  });
});

describe('recordUnknownToken', () => {
  it('bloque l’adresse sur tous les liens privés après trop de jetons inconnus', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const address = '198.51.100.1';
    for (let i = 0; i < INVALID_LIMIT - 1; i += 1)
      recordUnknownToken('invitation', address, T0 + i);

    expect(tokenAddressBlocked(address, T0 + INVALID_LIMIT)).toBe(false);
    recordUnknownToken('assistant', address, T0 + INVALID_LIMIT);

    expect(tokenAddressBlocked(address, T0 + INVALID_LIMIT)).toBe(true);
    for (const route of ['assistant', 'brief', 'invitation', 'team-invitation'] as const) {
      expect(tokenRouteOpen(route, address, T0 + INVALID_LIMIT)).toBe(false);
    }
    expect(tokenRouteOpen('brief', '198.51.100.2', T0 + INVALID_LIMIT)).toBe(true);
  });

  it('lève le blocage quand la fenêtre se vide', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const address = '198.51.100.3';
    for (let i = 0; i < INVALID_LIMIT; i += 1) recordUnknownToken('brief', address, T0);

    expect(tokenRouteOpen('brief', address, T0 + INVALID_WINDOW_MS - 1)).toBe(false);
    expect(tokenRouteOpen('brief', address, T0 + INVALID_WINDOW_MS)).toBe(true);
  });

  it('journalise le blocage une seule fois, sans le jeton ni l’adresse', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const address = '198.51.100.4';
    for (let i = 0; i < INVALID_LIMIT + 5; i += 1)
      recordUnknownToken('team-invitation', address, T0);

    expect(warn).toHaveBeenCalledTimes(1);
    const logged = JSON.stringify(warn.mock.calls[0]);
    expect(logged).toContain('token_route_blocked');
    expect(logged).toContain(addressFingerprint(address));
    expect(logged).not.toContain(address);
  });
});
