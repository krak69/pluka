import { createHash } from 'node:crypto';

import { headers } from 'next/headers';

import { recentHits, underRateLimit } from '@/lib/rate-limit';

/**
 * Garde des liens privés — AGENTS §64 ; 03_PRIVACY_RLS §80 ; AC-SEC-06.
 *
 * Quatre routes à jeton : Assistance (`/a`), Brief partagé (`/b`), invitation
 * d'un participant et invitation d'équipe. Deux limites, par adresse :
 *
 * - les ouvertures d'un même lien : large pour un accompagnant ou une équipe ;
 * - les jetons inconnus, toutes routes confondues : passé le seuil, l'adresse
 *   est bloquée un temps sur tous les liens privés, et le blocage est journalisé.
 *
 * Seul un jeton inconnu compte comme tentative : un lien expiré, révoqué ou
 * déjà utilisé suppose d'avoir eu le vrai jeton. Le journal ne porte ni le
 * jeton ni l'adresse, seulement une empreinte courte de l'adresse (AGENTS §62).
 *
 * La mémoire est celle de l'instance (`rate-limit.ts`) : une limite partagée
 * entre instances reste à poser avant la production.
 */

export type TokenRoute = 'assistant' | 'brief' | 'invitation' | 'team-invitation';

/** 60 ouvertures par lien et par tranche de 5 minutes. */
export const OPEN_LIMIT = 60;
export const OPEN_WINDOW_MS = 5 * 60 * 1000;

/** 10 jetons inconnus en 15 minutes : blocage jusqu'à ce que la fenêtre se vide. */
export const INVALID_LIMIT = 10;
export const INVALID_WINDOW_MS = 15 * 60 * 1000;

function invalidKey(address: string): string {
  return `token-invalid:${address}`;
}

/** Une empreinte courte, pour relier des lignes de journal sans garder l'adresse. */
export function addressFingerprint(address: string): string {
  return createHash('sha256').update(address).digest('hex').slice(0, 12);
}

/** L'adresse du client, telle que le proxy de la plateforme la transmet. */
export async function clientAddress(): Promise<string> {
  const list = await headers();
  const forwarded = list.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || list.get('x-real-ip')?.trim() || 'inconnue';
}

/** Vrai si l'adresse a trop essayé de jetons inconnus, sans rien compter. */
export function tokenAddressBlocked(address: string, now = Date.now()): boolean {
  return recentHits(invalidKey(address), INVALID_WINDOW_MS, now) >= INVALID_LIMIT;
}

/**
 * Vrai si la route peut s'ouvrir pour cette adresse : ni bloquée, ni au-delà
 * des ouvertures permises. Une ouverture refusée ne compte pas.
 */
export function tokenRouteOpen(route: TokenRoute, address: string, now = Date.now()): boolean {
  if (tokenAddressBlocked(address, now)) return false;
  return underRateLimit(`token-open:${route}:${address}`, OPEN_LIMIT, OPEN_WINDOW_MS, now);
}

/** Note un jeton inconnu ; journalise la tentative qui fait basculer l'adresse au blocage. */
export function recordUnknownToken(route: TokenRoute, address: string, now = Date.now()): void {
  // Une fois bloquée, l'adresse n'ajoute plus rien : le journal ne se répète pas.
  const counted = underRateLimit(invalidKey(address), INVALID_LIMIT, INVALID_WINDOW_MS, now);
  if (counted && recentHits(invalidKey(address), INVALID_WINDOW_MS, now) === INVALID_LIMIT) {
    console.warn('liens privés : adresse bloquée après des jetons inconnus', {
      event: 'token_route_blocked',
      route,
      address: addressFingerprint(address),
      attempts: INVALID_LIMIT,
      windowMinutes: INVALID_WINDOW_MS / 60_000,
    });
  }
}

/** Ouverture d'une route à jeton depuis une page ou une action serveur. */
export async function openTokenRoute(
  route: TokenRoute,
): Promise<{ readonly open: boolean; readonly address: string }> {
  const address = await clientAddress();
  return { open: tokenRouteOpen(route, address), address };
}
