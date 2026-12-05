'use server';

import { DomainError, revokeOrganizerBriefShare, shareOrganizerBrief } from '@pluka/domain';
import { revalidatePath } from 'next/cache';

import { publicEnv } from '@/lib/env';
import { organizerBriefContext } from '@/lib/organizer-brief';
import { requireSession } from '@/lib/session';

/**
 * Le lien de partage du Brief — 03_PRIVACY_RLS §76 ; migration 0131 ;
 * décisions du 2026-12-05. Owner et admin seulement : le domaine et la base
 * le revérifient. Le lien en clair ne revient qu'ici, une fois.
 */

export interface BriefShareState {
  readonly error?: string;
  /** Le lien en clair, montré une seule fois après sa création. */
  readonly link?: string;
  readonly revoked?: boolean;
}

function field(form: FormData, name: string): string {
  return String(form.get(name) ?? '');
}

function messageOf(error: unknown): string {
  if (error instanceof DomainError) {
    if (error.code === 'forbidden') {
      return 'Seuls le propriétaire et les administrateurs partagent le Brief.';
    }
    if (error.code === 'invalid_state') {
      return 'La course est passée : le Brief ne se partage plus.';
    }
    if (error.code === 'not_found') return 'Cette édition n’est plus disponible.';
  }
  throw error;
}

export async function shareBriefAction(
  _previous: BriefShareState,
  form: FormData,
): Promise<BriefShareState> {
  const organizationId = field(form, 'organizationId');
  const session = await requireSession(`/org/${organizationId}/brief`);
  try {
    const { token } = await shareOrganizerBrief(organizerBriefContext(session), {
      organizationId,
      editionId: field(form, 'editionId'),
    });
    revalidatePath(`/org/${organizationId}/brief`);
    return { link: new URL(`/b/${token}`, publicEnv().NEXT_PUBLIC_APP_URL).toString() };
  } catch (error) {
    return { error: messageOf(error) };
  }
}

export async function revokeBriefAction(
  _previous: BriefShareState,
  form: FormData,
): Promise<BriefShareState> {
  const organizationId = field(form, 'organizationId');
  const session = await requireSession(`/org/${organizationId}/brief`);
  try {
    await revokeOrganizerBriefShare(organizerBriefContext(session), {
      organizationId,
      editionId: field(form, 'editionId'),
    });
    revalidatePath(`/org/${organizationId}/brief`);
    return { revoked: true };
  } catch (error) {
    return { error: messageOf(error) };
  }
}
