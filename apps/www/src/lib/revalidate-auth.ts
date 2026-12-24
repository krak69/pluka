import { createHash, timingSafeEqual } from 'node:crypto';

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

/**
 * L'administration présente `Bearer <GUIDES_REVALIDATE_SECRET>`. Comparaison
 * à temps constant ; un secret absent ou de moins de 32 caractères refuse tout.
 */
export function revalidateAuthorized(header: string | null, secret: string | undefined): boolean {
  if (secret === undefined || secret.length < 32 || header === null) return false;
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length) : '';
  return timingSafeEqual(digest(token), digest(secret));
}
